import { SecuritySettings } from '../types/finance';

const LAST_ACTIVITY_PREFIX = 'kaudal-pin-activity-v1-';
const LOCKED_PREFIX = 'kaudal-pin-locked-v1-';

function fallbackHash(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

export async function hashSecurityPin(pin: string, uid: string): Promise<string> {
  const normalized = pin.trim();
  const payload = `kaudal-pin-v1:${uid}:${normalized}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(payload);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below
  }
  return `fb-${fallbackHash(payload)}`;
}

export async function verifySecurityPin(
  pin: string,
  uid: string,
  storedHash?: string
): Promise<boolean> {
  if (!storedHash) return false;
  const candidate = await hashSecurityPin(pin, uid);
  if (candidate === storedHash) return true;
  // Support fallback verification if stored on older context
  if (storedHash.startsWith('fb-')) {
    return `fb-${fallbackHash(`kaudal-pin-v1:${uid}:${pin.trim()}`)}` === storedHash;
  }
  return false;
}

export function getLastActivityAt(uid: string): number | null {
  try {
    const raw = localStorage.getItem(`${LAST_ACTIVITY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function recordUserActivity(uid: string, timestamp: number = Date.now()): void {
  try {
    localStorage.setItem(`${LAST_ACTIVITY_PREFIX}${uid}`, String(timestamp));
  } catch {
    // ignore storage errors
  }
}

export function isPinLockedInStorage(uid: string): boolean {
  try {
    return localStorage.getItem(`${LOCKED_PREFIX}${uid}`) === 'true';
  } catch {
    return false;
  }
}

export function setPinLockedInStorage(uid: string, locked: boolean): void {
  try {
    if (locked) {
      localStorage.setItem(`${LOCKED_PREFIX}${uid}`, 'true');
    } else {
      localStorage.removeItem(`${LOCKED_PREFIX}${uid}`);
    }
  } catch {
    // ignore
  }
}

export function clearPinSessionStorage(uid: string): void {
  try {
    localStorage.removeItem(`${LAST_ACTIVITY_PREFIX}${uid}`);
    localStorage.removeItem(`${LOCKED_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

export function shouldLockByInactivity(
  uid: string,
  settings?: SecuritySettings,
  now: number = Date.now()
): boolean {
  if (!settings?.pinEnabled || !settings?.pinHash) return false;
  if (isPinLockedInStorage(uid)) return true;
  const lastActivity = getLastActivityAt(uid);
  if (lastActivity === null) return true;
  const timeoutMinutes = Math.min(120, Math.max(1, settings.inactivityMinutes || 15));
  return now - lastActivity >= timeoutMinutes * 60 * 1000;
}
