import { PegawaiItem } from '../types';

const STORAGE_KEY_PEGAWAI = 'bps_kalbar_data_pegawai_v1';

export function normalizeTimKerja(val: string | undefined | null): string {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function extractTimKerjaCore(val: string | undefined | null): string {
  return normalizeTimKerja(val)
    .replace(/^tim kerja statistik\s+/, '')
    .replace(/^tim kerja\s+/, '')
    .replace(/^tim\s+/, '')
    .replace(/^statistik\s+/, '')
    .trim();
}

export function isSameTimKerja(
  a: string | undefined | null,
  b: string | undefined | null
): boolean {
  const na = normalizeTimKerja(a);
  const nb = normalizeTimKerja(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ca = extractTimKerjaCore(na);
  const cb = extractTimKerjaCore(nb);
  return Boolean(ca && cb && ca === cb);
}

export function getPegawaiByTimKerja(
  pegawaiList: PegawaiItem[] | undefined | null,
  timKerja: string | undefined | null
): PegawaiItem[] {
  if (!Array.isArray(pegawaiList) || !timKerja || !String(timKerja).trim()) {
    return [];
  }
  const seen = new Set<string>();
  const filtered: PegawaiItem[] = [];
  for (const item of pegawaiList) {
    const nama = String(item?.nama || '').trim();
    const itemTim = String(item?.timKerja || '').trim();
    if (!nama || !itemTim) continue;
    if (!isSameTimKerja(itemTim, timKerja)) continue;
    const key = nama.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    filtered.push({ nama, timKerja: itemTim });
  }
  return filtered.sort((x, y) => x.nama.localeCompare(y.nama, 'id'));
}

export function isPegawaiInTimKerja(
  pegawaiList: PegawaiItem[] | undefined | null,
  nama: string | undefined | null,
  timKerja: string | undefined | null
): boolean {
  const target = String(nama || '').trim().toLowerCase();
  if (!target) return false;
  return getPegawaiByTimKerja(pegawaiList, timKerja).some(
    (p) => p.nama.trim().toLowerCase() === target
  );
}

export function canManageRegisterRole(role: string | undefined | null): boolean {
  const upper = String(role || '').trim().toUpperCase();
  return upper === 'ADMIN' || upper.startsWith('VERIFIKATOR_');
}

export function getStoredPegawaiList(): PegawaiItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PEGAWAI);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        nama: String(item?.nama || '').trim(),
        timKerja: String(item?.timKerja || '').trim(),
      }))
      .filter((item) => Boolean(item.nama && item.timKerja));
  } catch {
    return [];
  }
}

export function saveStoredPegawaiList(list: PegawaiItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_PEGAWAI, JSON.stringify(list));
  } catch {
    // Abaikan jika localStorage penuh
  }
}

export function clearStoredPegawaiList(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_PEGAWAI);
  } catch {
    // Abaikan
  }
}
