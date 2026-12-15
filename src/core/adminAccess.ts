// src/core/adminAccess.ts

export const ADMIN_PASSCODE_SALT = 'vbot-flow-admin-v1:';
export const ADMIN_SESSION_STORAGE_KEY = 'vbot-flow-admin-session-v1';
export const SECRET_CLICK_THRESHOLD = 5;
export const SECRET_CLICK_WINDOW_MS = 2000;
export const ADMIN_MAX_FAILED_ATTEMPTS = 5;
export const ADMIN_LOCKOUT_DURATION_MS = 15_000;

const HEX_64_RE = /^[a-f0-9]{64}$/i;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

function getDefaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getConfiguredAdminPasscodeHash(): string {
  try {
    return typeof __ADMIN_PASSCODE_HASH__ === 'string' && HEX_64_RE.test(__ADMIN_PASSCODE_HASH__.trim())
      ? __ADMIN_PASSCODE_HASH__.trim().toLowerCase()
      : '';
  } catch {
    return '';
  }
}

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/**
 * Pure-JS FIPS 180-4 SHA-256 over UTF-8 bytes so passcode verification works
 * even on non-HTTPS origins where `crypto.subtle` is unavailable.
 */
export function sha256HexSync(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const h = new Uint32Array(SHA256_INIT);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return Array.from(h, (word) => word.toString(16).padStart(8, '0')).join('');
}

export async function hashAdminPasscode(passcode: string): Promise<string> {
  const payload = `${ADMIN_PASSCODE_SALT}${passcode.trim()}`;
  try {
    if (typeof globalThis.crypto?.subtle?.digest === 'function') {
      const bytes = new TextEncoder().encode(payload);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback to pure-JS SHA-256 below
  }
  return sha256HexSync(payload);
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyAdminPasscode(passcode: string, expectedHash: string): Promise<boolean> {
  const trimmedPasscode = passcode.trim();
  const normalizedExpected = expectedHash.trim().toLowerCase();
  if (!trimmedPasscode || !HEX_64_RE.test(normalizedExpected)) {
    return false;
  }
  const actualHash = await hashAdminPasscode(trimmedPasscode);
  return constantTimeEqual(actualHash, normalizedExpected);
}

export function computeHashFingerprint(expectedHash: string): string {
  return expectedHash.trim().toLowerCase().slice(0, 16);
}

export function loadAdminUnlocked(
  expectedHash: string,
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): boolean {
  if (!storage || !HEX_64_RE.test(expectedHash.trim())) return false;
  try {
    const raw = storage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { unlocked?: unknown; fp?: unknown };
    return (
      parsed.unlocked === true &&
      typeof parsed.fp === 'string' &&
      parsed.fp === computeHashFingerprint(expectedHash)
    );
  } catch {
    return false;
  }
}

export function saveAdminUnlocked(
  expectedHash: string,
  unlocked: boolean,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    if (unlocked && HEX_64_RE.test(expectedHash.trim())) {
      storage.setItem(
        ADMIN_SESSION_STORAGE_KEY,
        JSON.stringify({
          unlocked: true,
          fp: computeHashFingerprint(expectedHash),
          at: Date.now(),
        }),
      );
    } else {
      storage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    }
  } catch {
    // Bỏ qua lỗi trình duyệt chặn storage
  }
}

export interface SecretClickTracker {
  registerClick: () => boolean;
  reset: () => void;
  getCount: () => number;
}

export function createSecretClickTracker(options?: {
  threshold?: number;
  windowMs?: number;
  now?: () => number;
}): SecretClickTracker {
  const threshold = options?.threshold ?? SECRET_CLICK_THRESHOLD;
  const windowMs = options?.windowMs ?? SECRET_CLICK_WINDOW_MS;
  const now = options?.now ?? (() => Date.now());
  let timestamps: number[] = [];

  return {
    registerClick(): boolean {
      const current = now();
      const cutoff = current - windowMs;
      timestamps = timestamps.filter((t) => t >= cutoff);
      timestamps.push(current);
      if (timestamps.length >= threshold) {
        timestamps = [];
        return true;
      }
      return false;
    },
    reset(): void {
      timestamps = [];
    },
    getCount(): number {
      const cutoff = now() - windowMs;
      timestamps = timestamps.filter((t) => t >= cutoff);
      return timestamps.length;
    },
  };
}

export interface AttemptFailureResult {
  locked: boolean;
  remainingMs: number;
  attemptsLeft: number;
}

export interface AttemptGuard {
  getRemainingCooldownMs: () => number;
  recordFailure: () => AttemptFailureResult;
  reset: () => void;
}

export function createAttemptGuard(options?: {
  maxAttempts?: number;
  cooldownMs?: number;
  now?: () => number;
}): AttemptGuard {
  const maxAttempts = options?.maxAttempts ?? ADMIN_MAX_FAILED_ATTEMPTS;
  const cooldownMs = options?.cooldownMs ?? ADMIN_LOCKOUT_DURATION_MS;
  const now = options?.now ?? (() => Date.now());
  let failedAttempts = 0;
  let lockedUntil = 0;

  const getRemainingCooldownMs = (): number => {
    const remaining = lockedUntil - now();
    if (remaining <= 0) {
      if (lockedUntil !== 0) {
        lockedUntil = 0;
        failedAttempts = 0;
      }
      return 0;
    }
    return remaining;
  };

  return {
    getRemainingCooldownMs,
    recordFailure(): AttemptFailureResult {
      const activeCooldown = getRemainingCooldownMs();
      if (activeCooldown > 0) {
        return {
          locked: true,
          remainingMs: activeCooldown,
          attemptsLeft: 0,
        };
      }
      failedAttempts += 1;
      if (failedAttempts >= maxAttempts) {
        lockedUntil = now() + cooldownMs;
        return {
          locked: true,
          remainingMs: cooldownMs,
          attemptsLeft: 0,
        };
      }
      return {
        locked: false,
        remainingMs: 0,
        attemptsLeft: maxAttempts - failedAttempts,
      };
    },
    reset(): void {
      failedAttempts = 0;
      lockedUntil = 0;
    },
  };
}
