const PIN_SALT = 'forus_applock_v1_salt';

export function isValidPinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

function fallbackHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `fb_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export async function hashAppPin(uid: string, pin: string): Promise<string> {
  if (!isValidPinFormat(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const payload = `${PIN_SALT}:${uid}:${pin}`;
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const encoded = new TextEncoder().encode(payload);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const bytes = new Uint8Array(digest);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `sha256:${hex}`;
  }
  return fallbackHash(payload);
}

export async function verifyAppPin(
  uid: string,
  pin: string,
  storedHash?: string | null,
): Promise<boolean> {
  if (!storedHash || !isValidPinFormat(pin)) return false;
  const candidate = await hashAppPin(uid, pin);
  return candidate === storedHash;
}
