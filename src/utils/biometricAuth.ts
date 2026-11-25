const BIOMETRIC_CRED_PREFIX = 'kaudal-bio-cred-v1-';

export interface BiometricEnvironment {
  hasWebAuthn: boolean;
  isSecureContext: boolean;
  isEmbeddedIframe: boolean;
  isInAppWebView: boolean;
}

export function getBiometricEnvironment(): BiometricEnvironment {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      hasWebAuthn: false,
      isSecureContext: false,
      isEmbeddedIframe: false,
      isInAppWebView: false,
    };
  }

  let isEmbeddedIframe = false;
  try {
    isEmbeddedIframe = window.self !== window.top;
  } catch {
    isEmbeddedIframe = true;
  }

  const ua = navigator.userAgent || '';
  const isInAppWebView =
    /; wv\)/i.test(ua) ||
    /\b(FBAN|FBAV|Instagram|Line|MicroMessenger|WhatsApp)\b/i.test(ua);

  return {
    hasWebAuthn: Boolean(window.PublicKeyCredential && navigator.credentials),
    isSecureContext: Boolean(window.isSecureContext),
    isEmbeddedIframe,
    isInAppWebView,
  };
}

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64url: string): Uint8Array {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (base64.length % 4)) % 4;
  const padded = base64 + '='.repeat(padLen);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getRpEntity(): PublicKeyCredentialRpEntity {
  if (typeof window === 'undefined') return { name: 'Kaudal' };
  const hostname = window.location.hostname?.trim();
  const isIp = !hostname || /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) || hostname.includes(':');
  return isIp ? { name: 'Kaudal' } : { name: 'Kaudal', id: hostname };
}

export async function isBiometricSupported(): Promise<boolean> {
  const env = getBiometricEnvironment();
  if (!env.hasWebAuthn || !env.isSecureContext) {
    return false;
  }
  try {
    if (
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable ===
      'function'
    ) {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

export function getBiometricCredentialId(uid: string): string | null {
  try {
    const val = localStorage.getItem(`${BIOMETRIC_CRED_PREFIX}${uid}`);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function hasBiometricEnrolled(uid: string): boolean {
  return Boolean(getBiometricCredentialId(uid));
}

export function disableBiometric(uid: string): void {
  try {
    localStorage.removeItem(`${BIOMETRIC_CRED_PREFIX}${uid}`);
  } catch {
    // ignore storage errors
  }
}

function mapBiometricError(err: unknown): string {
  const env = getBiometricEnvironment();
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: string }).name ?? '');
    if (name === 'NotAllowedError') {
      if (env.isEmbeddedIframe) {
        return 'La vista embebida bloquea la biometría. Abre la URL pública directamente en Chrome o como PWA instalada.';
      }
      return 'Verificación cancelada, expirada, o el navegador/dispositivo no tiene huella o bloqueo de pantalla configurado.';
    }
    if (name === 'SecurityError') {
      return 'Este entorno bloquea WebAuthn. Ábrela directamente en Chrome (Android) o Safari (iPhone), o como PWA instalada.';
    }
    if (name === 'NotSupportedError' || name === 'ConstraintError') {
      return 'Tu navegador o dispositivo Android no admite este tipo de credencial biométrica. Verifica que tengas huella o bloqueo configurado en Ajustes.';
    }
    if (name === 'InvalidStateError') {
      return 'La credencial biométrica ya estaba registrada en este dispositivo.';
    }
    return `No se pudo completar la biometría (${name}). Usa tu PIN de 4 dígitos.`;
  }
  return 'No se pudo completar la verificación biométrica.';
}

async function createPlatformCredential(
  uid: string,
  userLabel: string,
  residentKey: ResidentKeyRequirement
): Promise<PublicKeyCredential | null> {
  const challenge = new Uint8Array(32);
  crypto.getRandomValues(challenge);
  const userIdBytes = new TextEncoder().encode(uid).slice(0, 64);

  return (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: getRpEntity(),
      user: {
        id: userIdBytes,
        name: userLabel || uid,
        displayName: userLabel || 'Usuario Kaudal',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
        { type: 'public-key', alg: -8 }, // EdDSA
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey,
        requireResidentKey: false,
      },
      timeout: 60000,
      attestation: 'none',
    },
  })) as PublicKeyCredential | null;
}

export async function enrollBiometric(
  uid: string,
  userLabel: string
): Promise<{ ok: boolean; error?: string }> {
  const env = getBiometricEnvironment();
  if (!env.isSecureContext) {
    return {
      ok: false,
      error: 'La biometría requiere conexión segura HTTPS.',
    };
  }
  if (env.isInAppWebView) {
    return {
      ok: false,
      error:
        'Estás en un navegador interno (WhatsApp, Gmail, etc.). Abre Kaudal directamente en Chrome o Safari.',
    };
  }
  if (!env.hasWebAuthn) {
    return {
      ok: false,
      error: 'Tu navegador no soporta autenticación biométrica WebAuthn.',
    };
  }

  const supported = await isBiometricSupported();
  if (!supported) {
    return {
      ok: false,
      error: env.isEmbeddedIframe
        ? 'No disponible dentro de vista previa embebida. Abre la URL pública en Chrome o como app instalada.'
        : 'No se detectó lector biométrico activo en este navegador. Verifica tener huella/bloqueo configurado en tu teléfono y abre en Chrome o Safari.',
    };
  }

  try {
    let credential: PublicKeyCredential | null = null;
    try {
      // Prefer non-discoverable local platform credential so Android uses native BiometricPrompt directly
      credential = await createPlatformCredential(uid, userLabel, 'discouraged');
    } catch (firstErr) {
      const errName =
        firstErr && typeof firstErr === 'object' && 'name' in firstErr
          ? String((firstErr as { name?: string }).name ?? '')
          : '';
      if (errName === 'ConstraintError' || errName === 'NotSupportedError') {
        credential = await createPlatformCredential(uid, userLabel, 'preferred');
      } else {
        throw firstErr;
      }
    }

    if (!credential || !credential.rawId) {
      return { ok: false, error: 'No se recibió credencial del dispositivo.' };
    }

    const encodedId = bufferToBase64Url(credential.rawId);
    localStorage.setItem(`${BIOMETRIC_CRED_PREFIX}${uid}`, encodedId);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapBiometricError(err) };
  }
}

export async function verifyBiometric(
  uid: string
): Promise<{ ok: boolean; error?: string }> {
  const credId = getBiometricCredentialId(uid);
  if (!credId) {
    return {
      ok: false,
      error: 'No hay huella o Face ID vinculado en este navegador/PWA.',
    };
  }

  const env = getBiometricEnvironment();
  if (!env.hasWebAuthn || !env.isSecureContext) {
    return {
      ok: false,
      error: 'Este entorno no permite verificación biométrica. Usa tu PIN de 4 dígitos.',
    };
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const rawId = base64UrlToUint8Array(credId);
    const rp = getRpEntity();

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        ...(rp.id ? { rpId: rp.id } : {}),
        allowCredentials: [
          {
            type: 'public-key',
            id: rawId as BufferSource,
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    });

    if (!assertion) {
      return { ok: false, error: 'No se pudo validar tu biometría.' };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mapBiometricError(err) };
  }
}
