import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseWebApiKey = (() => {
  if (process.env.FIREBASE_WEB_API_KEY?.trim()) {
    return process.env.FIREBASE_WEB_API_KEY.trim();
  }
  try {
    const raw = fs.readFileSync(
      path.resolve(__dirname, 'firebase-applet-config.json'),
      'utf8'
    );
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return String(parsed.apiKey ?? '').trim();
  } catch {
    return '';
  }
})();

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const scanHitsByUid = new Map<string, number[]>();

function isScanRateLimited(uid: string): boolean {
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
  authHeader: string | undefined
): Promise<
  | { ok: true; uid: string }
  | { ok: false; status: number; error: string }
> {
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error:
        'Debes iniciar sesión con tu cuenta verificada para usar el escaneo con IA.',
    };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) {
    return {
      ok: false,
      status: 401,
      error: 'Sesión inválida. Recarga la app e intenta nuevamente.',
    };
  }
  if (!firebaseWebApiKey) {
    return {
      ok: false,
      status: 500,
      error: 'Configuración de autenticación incompleta en el servidor.',
    };
  }

  const lookupResp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
      firebaseWebApiKey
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

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});
app.use(express.json({ limit: '6mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/receipts/scan', async (req: Request, res: Response) => {
  try {
    const authResult = await verifyFirebaseUser(req.headers.authorization);
    if (!authResult.ok) {
      res.status(authResult.status).json({ error: authResult.error });
      return;
    }
    if (isScanRateLimited(authResult.uid)) {
      res.status(429).json({
        error:
          'Demasiados escaneos seguidos. Espera un minuto antes de intentar de nuevo.',
      });
      return;
    }

    const body = req.body as {
      imageDataUrl?: unknown;
      expenseCategories?: unknown;
      incomeCategories?: unknown;
      defaultCurrency?: unknown;
    };

    if (typeof body?.imageDataUrl !== 'string') {
      res.status(400).json({ error: 'Se requiere la imagen del recibo.' });
      return;
    }

    const match = body.imageDataUrl.match(
      /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/
    );
    if (!match) {
      res.status(400).json({ error: 'Formato de imagen no válido (usa JPG, PNG o WebP).' });
      return;
    }

    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const base64Data = match[2];
    if (base64Data.length > 5_500_000) {
      res.status(400).json({ error: 'La imagen es demasiado grande para analizarla.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Foto adjunta. La lectura automática no está habilitada en este servidor; completa los datos manualmente.',
      });
      return;
    }

    const { GoogleGenAI, ThinkingLevel, Type } = await import('@google/genai');
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const expenseCats = Array.isArray(body.expenseCategories)
      ? body.expenseCategories.map((c) => String(c).trim()).filter(Boolean).slice(0, 40)
      : ['Alimentación', 'Transporte', 'Vivienda y Servicios', 'Salud y Seguros', 'Ocio y Educación', 'Otros Gastos'];

    const incomeCats = Array.isArray(body.incomeCategories)
      ? body.incomeCategories.map((c) => String(c).trim()).filter(Boolean).slice(0, 40)
      : ['Salario y Honorarios', 'Otros Ingresos'];

    const defaultCurrency = body.defaultCurrency === 'NIO' ? 'NIO' : 'USD';

    const promptText = [
      'Analiza este recibo, factura, ticket o comprobante de transferencia bancaria y extrae los datos financieros.',
      `Moneda por defecto si no es explícita: ${defaultCurrency}.`,
      `Si detectas "C$", "NIO" o "Córdobas" usa currency="NIO". Si detectas "$", "US$" o "USD" usa currency="USD".`,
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
              description: 'Nombre del comercio o concepto breve (máx 80 caracteres).',
            },
            amount: {
              type: Type.NUMBER,
              description: 'Monto total numérico positivo del recibo.',
            },
            date: {
              type: Type.STRING,
              description: 'Fecha en formato YYYY-MM-DD si aparece en el recibo; si no, cadena vacía.',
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
              description: 'Detalle breve opcional (número de referencia o artículos clave).',
            },
          },
          required: ['description', 'amount', 'type', 'currency', 'category'],
        },
      },
    });

    const rawText = String(response.text ?? '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    if (!rawText) {
      res.status(502).json({
        error: 'El modelo no devolvió datos legibles del recibo. Intenta con otra foto.',
      });
      return;
    }
    const parsed = JSON.parse(rawText) as {
      description?: string;
      amount?: number;
      date?: string;
      type?: string;
      currency?: string;
      category?: string;
      notes?: string;
    };

    const cleanType = parsed.type === 'income' ? 'income' : 'expense';
    const validPool = cleanType === 'income' ? incomeCats : expenseCats;
    const matchedCategory =
      validPool.find(
        (c) => c.toLowerCase() === String(parsed.category ?? '').trim().toLowerCase()
      ) ?? validPool[0] ?? 'Otros Gastos';

    const cleanAmount = Number(parsed.amount);
    const cleanDate =
      typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
        ? parsed.date.trim()
        : undefined;

    res.json({
      description: String(parsed.description ?? '').trim().slice(0, 140),
      amount:
        Number.isFinite(cleanAmount) && cleanAmount > 0
          ? Math.round((cleanAmount + Number.EPSILON) * 100) / 100
          : null,
      date: cleanDate,
      type: cleanType,
      currency: parsed.currency === 'NIO' ? 'NIO' : parsed.currency === 'USD' ? 'USD' : defaultCurrency,
      category: matchedCategory,
      notes: String(parsed.notes ?? '').trim().slice(0, 250),
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Error al analizar el recibo.';
    const status =
      message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
        ? 403
        : message.includes('RESOURCE_EXHAUSTED')
        ? 429
        : 500;
    res.status(status).json({
      error:
        status === 403
          ? 'La lectura automática no está disponible por permisos del servicio. Completa los datos manualmente.'
          : status === 429
          ? 'Límite temporal de escaneos alcanzado. Intenta de nuevo en unos segundos.'
          : 'No se pudo leer el recibo automáticamente. Puedes completar los datos manualmente.',
    });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const distDir = path.resolve(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distDir, 'index.html'));
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && hasBuiltDist);

  if (!isProduction) {
    app.get(['/sw.js', '/dev-sw.js'], (_req: Request, res: Response) => {
      res
        .status(200)
        .setHeader('Content-Type', 'application/javascript; charset=utf-8')
        .setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
        .send(
          [
            "self.addEventListener('install', () => { self.skipWaiting(); });",
            "self.addEventListener('activate', (event) => {",
            '  event.waitUntil((async () => {',
            '    const keys = await caches.keys();',
            '    await Promise.all(keys.map((k) => caches.delete(k)));',
            '    await self.registration.unregister();',
            "    const clients = await self.clients.matchAll({ type: 'window' });",
            '    for (const client of clients) {',
            '      if (client.url && "navigate" in client) {',
            '        client.navigate(client.url);',
            '      }',
            '    }',
            '  })());',
            '});',
          ].join('\n')
        );
    });

    let viteMiddleware: express.RequestHandler | null = null;
    let viteInitError: unknown = null;

    const vitePromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
        return vite;
      })
      .catch((err) => {
        viteInitError = err;
        console.error('Failed to initialize Vite dev middleware:', err);
        return null;
      });

    app.use(async (req, res, next) => {
      if (!viteMiddleware && !viteInitError) {
        await vitePromise;
      }
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
        return;
      }
      if (viteInitError) {
        res.status(500).send('Error al iniciar el servidor de desarrollo.');
        return;
      }
      next();
    });
  } else {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'sw.js' ||
            base === 'sw-notifications.js' ||
            base === 'manifest.webmanifest' ||
            base === 'index.html'
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kaudal server running on port ${PORT}`);
  });
}

void startServer();
