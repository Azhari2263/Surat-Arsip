import { UserProfile } from '../types';

export const STORAGE_KEY_AUTH_USER = 'bps_kalbar_active_user_v1';
export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 menit tidak aktif
export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 jam durasi sesi maksimal

export interface StoredAuthSession {
  user: UserProfile;
  loginAt: number;
  lastActivityAt: number;
  expiresAt: number;
  maxExpiresAt: number;
}

const HASH_PREFIX = 'sha256';
const HASH_PATTERN = /^sha256\$[a-zA-Z0-9_-]{4,64}\$[0-9a-f]{64}$/;

/**
 * Implementasi SHA-256 murni TypeScript (RFC 6234 / FIPS 180-4)
 * agar berjalan konsisten baik di browser HTTPS, HTTP lokal, maupun runtime Node.js.
 */
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, shift: number): number {
  return (value >>> shift) | (value << (32 - shift));
}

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

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = H[0];
    let b = H[1];
    let c = H[2];
    let d = H[3];
    let e = H[4];
    let f = H[5];
    let g = H[6];
    let h = H[7];

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K256[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  let hex = '';
  for (let i = 0; i < H.length; i++) {
    hex += H[i].toString(16).padStart(8, '0');
  }
  return hex;
}

export function generateSalt(byteLength = 12): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isPasswordHashed(stored?: string): boolean {
  return HASH_PATTERN.test(String(stored || '').trim());
}

function timingSafeEqualString(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

/**
 * Menghasilkan hash salted SHA-256 format: sha256$<salt>$<hexDigest>
 */
export function hashPasswordSync(plainPassword: string, customSalt?: string): string {
  const cleanSalt = (customSalt || generateSalt()).replace(/[^a-zA-Z0-9_-]/g, '');
  const salt = cleanSalt.length >= 4 ? cleanSalt : generateSalt();
  const digest = sha256HexSync(`${salt}:${plainPassword}`);
  return `${HASH_PREFIX}$${salt}$${digest}`;
}

export async function hashPassword(plainPassword: string, customSalt?: string): Promise<string> {
  const cleanSalt = (customSalt || generateSalt()).replace(/[^a-zA-Z0-9_-]/g, '');
  const salt = cleanSalt.length >= 4 ? cleanSalt : generateSalt();

  if (
    typeof globalThis.crypto !== 'undefined' &&
    globalThis.crypto.subtle &&
    typeof globalThis.crypto.subtle.digest === 'function'
  ) {
    try {
      const encoded = new TextEncoder().encode(`${salt}:${plainPassword}`);
      const buf = await globalThis.crypto.subtle.digest('SHA-256', encoded);
      const hex = Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
      return `${HASH_PREFIX}$${salt}$${hex}`;
    } catch {
      // Fallback ke implementasi pure TypeScript
    }
  }

  return hashPasswordSync(plainPassword, salt);
}

/**
 * Verifikasi kata sandi dengan dukungan migrasi bertahap:
 * - Jika hash salted SHA-256 -> verifikasi hash, needsUpgrade = false
 * - Jika masih teks biasa legacy -> verifikasi teks biasa, needsUpgrade = true jika cocok
 */
export async function verifyPassword(
  plainPassword: string,
  storedPassword?: string
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  const stored = String(storedPassword || '');
  if (!stored || !plainPassword) {
    return { valid: false, needsUpgrade: false };
  }

  if (isPasswordHashed(stored)) {
    const parts = stored.trim().split('$');
    const salt = parts[1];
    const expectedDigest = parts[2];
    const candidate = await hashPassword(plainPassword, salt);
    const candidateDigest = candidate.split('$')[2] || '';
    return {
      valid: timingSafeEqualString(candidateDigest, expectedDigest),
      needsUpgrade: false,
    };
  }

  // Kompatibilitas akun legacy teks biasa (sebelum upgrade otomatis saat login sukses)
  const valid = timingSafeEqualString(plainPassword, stored);
  return {
    valid,
    needsUpgrade: valid,
  };
}

/**
 * Menghilangkan properti password agar data sesi aktif di localStorage / state tidak menyimpan kredensial.
 */
export function sanitizeUserForSession(user: UserProfile): UserProfile {
  const { password: _omitted, ...safeFields } = user;
  return {
    ...safeFields,
  };
}

export function createSessionPayload(
  user: UserProfile,
  now: number = Date.now(),
  idleTimeoutMs: number = SESSION_IDLE_TIMEOUT_MS,
  maxAgeMs: number = SESSION_MAX_AGE_MS,
  existingLoginAt?: number
): StoredAuthSession {
  const loginAt = typeof existingLoginAt === 'number' && existingLoginAt > 0 ? existingLoginAt : now;
  const maxExpiresAt = loginAt + maxAgeMs;
  const expiresAt = Math.min(now + idleTimeoutMs, maxExpiresAt);
  return {
    user: sanitizeUserForSession(user),
    loginAt,
    lastActivityAt: now,
    expiresAt,
    maxExpiresAt,
  };
}

export function saveAuthSession(
  user: UserProfile,
  now: number = Date.now(),
  idleTimeoutMs: number = SESSION_IDLE_TIMEOUT_MS,
  maxAgeMs: number = SESSION_MAX_AGE_MS,
  existingLoginAt?: number
): StoredAuthSession {
  const session = createSessionPayload(user, now, idleTimeoutMs, maxAgeMs, existingLoginAt);
  try {
    localStorage.setItem(STORAGE_KEY_AUTH_USER, JSON.stringify(session));
  } catch {
    // ignore storage quota/privacy mode errors
  }
  return session;
}

export function clearAuthSessionStorage(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_AUTH_USER);
  } catch {
    // ignore
  }
}

export function readValidSession(
  userList: UserProfile[],
  now: number = Date.now(),
  idleTimeoutMs: number = SESSION_IDLE_TIMEOUT_MS,
  maxAgeMs: number = SESSION_MAX_AGE_MS
): { user: UserProfile | null; session?: StoredAuthSession; expiredReason?: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AUTH_USER);
    if (!raw) return { user: null };

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      clearAuthSessionStorage();
      return { user: null };
    }

    // Deteksi format sesi baru vs format sesi lama (UserProfile langsung)
    const isSessionEnvelope = 'user' in parsed && 'expiresAt' in parsed;
    if (isSessionEnvelope) {
      const session = parsed as StoredAuthSession;
      if (now >= session.maxExpiresAt) {
        clearAuthSessionStorage();
        return {
          user: null,
          expiredReason: 'Batas waktu sesi maksimal (8 jam) telah berakhir. Silakan masuk kembali.',
        };
      }
      if (now >= session.expiresAt || now - session.lastActivityAt >= idleTimeoutMs) {
        clearAuthSessionStorage();
        return {
          user: null,
          expiredReason: 'Sesi Anda telah berakhir karena tidak ada aktivitas selama 30 menit. Silakan masuk kembali.',
        };
      }

      const candidateUser = session.user;
      if (!candidateUser) {
        clearAuthSessionStorage();
        return { user: null };
      }

      const matched = userList.find(
        (u) =>
          u.id === candidateUser.id ||
          u.username.toLowerCase() === String(candidateUser.username || '').toLowerCase()
      );
      if (!matched) {
        clearAuthSessionStorage();
        return { user: null, expiredReason: 'Akun sesi tidak lagi terdaftar. Silakan masuk kembali.' };
      }
      if (matched.statusAktif === false) {
        clearAuthSessionStorage();
        return { user: null, expiredReason: 'Akun Anda berstatus nonaktif. Hubungi Administrator Tata Usaha.' };
      }

      return {
        user: sanitizeUserForSession(matched),
        session,
      };
    }

    // Format lama (langsung UserProfile): migrasikan ke format sesi berbatas waktu jika akun masih aktif
    const legacyUser = parsed as UserProfile;
    const matched = userList.find(
      (u) =>
        u.id === legacyUser.id ||
        u.username.toLowerCase() === String(legacyUser.username || '').toLowerCase()
    );
    if (!matched || matched.statusAktif === false) {
      clearAuthSessionStorage();
      return { user: null };
    }
    const upgradedSession = saveAuthSession(matched, now, idleTimeoutMs, maxAgeMs);
    return { user: upgradedSession.user, session: upgradedSession };
  } catch {
    clearAuthSessionStorage();
    return { user: null };
  }
}

export function touchSessionActivity(
  now: number = Date.now(),
  idleTimeoutMs: number = SESSION_IDLE_TIMEOUT_MS
): { active: boolean; expiredReason?: string } {
  let raw: string | null = null;
  let parsed: unknown = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY_AUTH_USER);
    if (!raw) return { active: false };
    parsed = JSON.parse(raw);
  } catch {
    // JSON sesi rusak atau tidak terbaca -> bersihkan agar tidak dianggap aktif terus-menerus
    try {
      clearAuthSessionStorage();
    } catch {
      // ignore storage cleanup errors
    }
    return { active: false };
  }

  if (!parsed || typeof parsed !== 'object' || !('user' in parsed)) {
    return { active: false };
  }
  const session = parsed as StoredAuthSession;
  if (now >= session.maxExpiresAt) {
    clearAuthSessionStorage();
    return {
      active: false,
      expiredReason: 'Batas waktu sesi maksimal (8 jam) telah berakhir. Silakan masuk kembali.',
    };
  }
  if (now >= session.expiresAt || now - session.lastActivityAt >= idleTimeoutMs) {
    clearAuthSessionStorage();
    return {
      active: false,
      expiredReason: 'Sesi Anda telah berakhir karena tidak ada aktivitas selama 30 menit. Silakan masuk kembali.',
    };
  }

  const updated: StoredAuthSession = {
    ...session,
    lastActivityAt: now,
    expiresAt: Math.min(now + idleTimeoutMs, session.maxExpiresAt),
  };
  try {
    localStorage.setItem(STORAGE_KEY_AUTH_USER, JSON.stringify(updated));
  } catch {
    // Jika penyimpanan penuh (QuotaExceededError), tetap pertahankan sesi aktif yang masih valid di memori
  }
  return { active: true };
}
