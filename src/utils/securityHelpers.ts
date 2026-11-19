/**
 * Utilitas Keamanan Aplikasi:
 * - HTML Escaping (pencegahan XSS / HTML Injection)
 * - CSV Formula Injection Neutralization (Excel / Calc / Sheets)
 * - Validasi & Sanitasi URL eksternal (blokir skema javascript:, data:, vbscript:)
 * - Sanitasi objek JSON hasil impor terhadap Prototype Pollution
 */

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(input: unknown): string {
  return String(input ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);
}

/**
 * Menetralkan potensi CSV / Spreadsheet Formula Injection (DDE / Excel)
 * sekaligus melakukan escaping tanda kutip ganda secara aman.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const trimmedLeading = raw.replace(/^[\t\n ]+/, '');
  const isFormulaTrigger =
    /^[=+\-@\t\r]/.test(raw) ||
    (trimmedLeading.length > 0 && /^[=+\-@]/.test(trimmedLeading));
  const safeVal = isFormulaTrigger ? `'${raw}` : raw;
  return `"${safeVal.replace(/"/g, '""')}"`;
}

/**
 * Memastikan URL eksternal hanya menggunakan skema http:// atau https://
 */
export function isSafeHttpUrl(rawUrl: string | undefined | null): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeExternalUrl(
  rawUrl: string | undefined | null,
  fallback = ''
): string {
  const trimmed = String(rawUrl || '').trim();
  if (isSafeHttpUrl(trimmed)) {
    return trimmed;
  }
  return fallback;
}

const DANGEROUS_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Menghapus kunci berbahaya (__proto__, constructor, prototype) secara rekursif
 * sebelum memproses data JSON impor dari pengguna.
 */
export function stripDangerousKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item)) as unknown as T;
  }
  if (input && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input as Record<string, unknown>)) {
      if (DANGEROUS_OBJECT_KEYS.has(key)) continue;
      clean[key] = stripDangerousKeys(val);
    }
    return clean as T;
  }
  return input;
}
