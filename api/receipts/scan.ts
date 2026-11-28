import type { IncomingMessage, ServerResponse } from 'node:http';
import process from 'node:process';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import firebaseConfig from '../../firebase-applet-config.json';

type VercelLikeRequest = IncomingMessage & {
  body?: unknown;
  method?: string;
  headers: IncomingMessage['headers'];
};

const MAX_BODY_BYTES = 6_500_000;
const MAX_BASE64_LENGTH = 5_500_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const scanHitsByUid = new Map<string, number[]>();

function isRateLimited(uid: string): boolean {
  const now = Date.now();
  const recent = (scanHitsByUid.get(uid) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  );
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    scanHitsByUid.set(uid, recent);
    return true;
  }
  recent.push(now);
  scanHitsByUid.set(uid, recent);
  if (scanHitsByUid.size > 500) {
    for (const [key, times] of scanHitsByUid.entries()) {
      if (times.every((ts) => now - ts >= RATE_LIMIT_WINDOW_MS)) {
        scanHitsByUid.delete(key);
      }
    }
  }
  return false;
}

async function verifyFirebaseUser(
  authHeader: string | string[] | undefined
): Promise<
  | { ok: true; uid: string }
  | { ok: false; status: number; error: string }
> {
  const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (typeof raw !== 'string' || !raw.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error:
        'Debes iniciar sesión con tu cuenta verificada para usar el escaneo con IA.',
    };
  }
  const idToken = raw.slice(7).trim();
  if (!idToken || idToken.length > 8192) {
    return {
      ok: false,
      status: 401,
      error: 'Sesión inválida. Recarga la app e intenta nuevamente.',
    };
  }
  const webApiKey = (
    process.env.FIREBASE_WEB_API_KEY ||
    firebaseConfig.apiKey ||
    ''
  ).trim();
  if (!webApiKey) {
    return {
      ok: false,
      status: 500,
      error: 'Configuración de autenticación incompleta en el servidor.',
    };
  }

  const lookupResp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
      webApiKey
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  if (!lookupResp.ok) {
    return {
      ok: false,
      status: 401,
      error: 'Tu sesión expiró o no es válida. Vuelve a iniciar sesión.',
    };
  }

  const data = (await lookupResp.json()) as {
    users?: Array<{
      localId?: string;
      emailVerified?: boolean;
      disabled?: boolean;
    }>;
  };
  const fbUser = data.users?.[0];
  if (!fbUser?.localId || fbUser.disabled || fbUser.emailVerified !== true) {
    return {
      ok: false,
      status: 403,
      error:
        'Se requiere una cuenta verificada y activa para usar el escaneo con IA.',
    };
  }
  return { ok: true, uid: fbUser.localId };
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function parseJsonBody(
  req: VercelLikeRequest
): Promise<Record<string, unknown>> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      if (!req.body.trim()) return {};
      const parsed = JSON.parse(req.body);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      throw new Error('INVALID_JSON');
    }
    if (typeof req.body === 'object' && !Array.isArray(req.body)) {
      return req.body as Record<string, unknown>;
    }
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};

  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    throw new Error('INVALID_JSON');
  } catch {
    throw new Error('INVALID_JSON');
  }
}

function parseModelJson(raw: string | undefined): Record<string, unknown> {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new Error('EMPTY_MODEL_RESPONSE');
  }
  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('INVALID_MODEL_RESPONSE');
  }
  return parsed as Record<string, unknown>;
}

export default async function handler(
  req: VercelLikeRequest,
  res: ServerResponse
): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Método no permitido. Usa POST.' });
    return;
  }

  try {
    const authResult = await verifyFirebaseUser(req.headers.authorization);
    if (!authResult.ok) {
      sendJson(res, authResult.status, { error: authResult.error });
      return;
    }
    if (isRateLimited(authResult.uid)) {
      sendJson(res, 429, {
        error:
          'Demasiados escaneos seguidos. Espera un minuto antes de intentar de nuevo.',
      });
      return;
    }

    const body = await parseJsonBody(req);

    if (typeof body.imageDataUrl !== 'string') {
      sendJson(res, 400, { error: 'Se requiere la imagen del recibo.' });
      return;
    }

    const match = body.imageDataUrl.match(
      /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/
    );
    if (!match) {
      sendJson(res, 400, {
        error: 'Formato de imagen no válido (usa JPG, PNG o WebP).',
      });
      return;
    }

    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const base64Data = match[2];
    if (base64Data.length > MAX_BASE64_LENGTH) {
      sendJson(res, 400, {
        error: 'La imagen es demasiado grande para analizarla.',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      sendJson(res, 503, {
        error:
          'Foto adjunta. La lectura automática no está habilitada en este servidor; completa los datos manualmente.',
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const expenseCats = Array.isArray(body.expenseCategories)
      ? body.expenseCategories
          .map((c) => String(c).trim())
          .filter(Boolean)
          .slice(0, 40)
      : [
          'Alimentación',
          'Transporte',
          'Vivienda y Servicios',
          'Salud y Seguros',
          'Ocio y Educación',
          'Otros Gastos',
        ];

    const incomeCats = Array.isArray(body.incomeCategories)
      ? body.incomeCategories
          .map((c) => String(c).trim())
          .filter(Boolean)
          .slice(0, 40)
      : ['Salario y Honorarios', 'Otros Ingresos'];

    const defaultCurrency = body.defaultCurrency === 'NIO' ? 'NIO' : 'USD';

    const promptText = [
      'Analiza este recibo, factura, ticket o comprobante de transferencia bancaria y extrae los datos financieros.',
      `Moneda por defecto si no es explícita: ${defaultCurrency}.`,
      'Si detectas "C$", "NIO" o "Córdobas" usa currency="NIO". Si detectas "$", "US$" o "USD" usa currency="USD".',
      `Categorías disponibles para gastos: ${expenseCats.join(', ')}.`,
      `Categorías disponibles para ingresos: ${incomeCats.join(', ')}.`,
      'Devuelve el nombre del comercio o concepto breve en description, el monto total pagado en amount, la fecha en YYYY-MM-DD (o cadena vacía si no es legible), y un resumen corto de referencia o artículos en notes.',
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          { text: promptText },
        ],
      },
      config: {
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.LOW,
        },
        systemInstruction:
          'Eres un extractor de recibos y comprobantes financieros para Nicaragua y Latinoamérica. Responde exclusivamente en JSON válido con los campos solicitados.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            description: {
              type: Type.STRING,
              description:
                'Nombre del comercio o concepto breve (máx 80 caracteres).',
            },
            amount: {
              type: Type.NUMBER,
              description: 'Monto total numérico positivo del recibo.',
            },
            date: {
              type: Type.STRING,
              description:
                'Fecha en formato YYYY-MM-DD si aparece en el recibo; si no, cadena vacía.',
            },
            type: {
              type: Type.STRING,
              description: 'expense o income',
            },
            currency: {
              type: Type.STRING,
              description: 'NIO o USD',
            },
            category: {
              type: Type.STRING,
              description: 'La categoría más adecuada de la lista proporcionada.',
            },
            notes: {
              type: Type.STRING,
              description:
                'Detalle breve opcional (número de referencia o artículos clave).',
            },
          },
          required: ['description', 'amount', 'type', 'currency', 'category'],
        },
      },
    });

    const parsed = parseModelJson(response.text);

    const cleanType = parsed.type === 'income' ? 'income' : 'expense';
    const validPool = cleanType === 'income' ? incomeCats : expenseCats;
    const matchedCategory =
      validPool.find(
        (c) =>
          c.toLowerCase() === String(parsed.category ?? '').trim().toLowerCase()
      ) ??
      validPool[0] ??
      'Otros Gastos';

    const cleanAmount = Number(parsed.amount);
    const cleanDate =
      typeof parsed.date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
        ? parsed.date.trim()
        : undefined;

    sendJson(res, 200, {
      description: String(parsed.description ?? '').trim().slice(0, 140),
      amount:
        Number.isFinite(cleanAmount) && cleanAmount > 0
          ? Math.round((cleanAmount + Number.EPSILON) * 100) / 100
          : null,
      date: cleanDate,
      type: cleanType,
      currency:
        parsed.currency === 'NIO'
          ? 'NIO'
          : parsed.currency === 'USD'
          ? 'USD'
          : defaultCurrency,
      category: matchedCategory,
      notes: String(parsed.notes ?? '').trim().slice(0, 250),
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Error al analizar el recibo.';
    if (message === 'PAYLOAD_TOO_LARGE') {
      sendJson(res, 413, {
        error: 'La imagen es demasiado grande para enviarla al servidor.',
      });
      return;
    }
    if (message === 'INVALID_JSON') {
      sendJson(res, 400, {
        error: 'Solicitud JSON inválida al escanear el recibo.',
      });
      return;
    }
    const status =
      message.includes('PERMISSION_DENIED') ||
      message.includes('API_KEY_INVALID')
        ? 403
        : message.includes('RESOURCE_EXHAUSTED')
        ? 429
        : 500;
    sendJson(res, status, {
      error:
        status === 403
          ? 'La lectura automática no está disponible por permisos del servicio. Completa los datos manualmente.'
          : status === 429
          ? 'Límite temporal de escaneos alcanzado. Intenta de nuevo en unos segundos.'
          : 'No se pudo leer el recibo automáticamente. Puedes completar los datos manualmente.',
    });
  }
}
