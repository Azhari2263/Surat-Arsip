import { PegawaiItem } from '../types';

const STORAGE_KEY_PEGAWAI = 'bps_kalbar_data_pegawai_v1';

export function normalizeTimKerja(val: string | undefined | null): string {
  return String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function isAllPegawaiUnitKerja(val: string | undefined | null): boolean {
  return normalizeTimKerja(val) === 'konseptor';
}

export function extractTimKerjaCore(val: string | undefined | null): string {
  return normalizeTimKerja(val)
    .replace(/^tim kerja statistik\s+/, '')
    .replace(/^tim kerja\s+/, '')
    .replace(/^tim\s+/, '')
    .replace(/^statistik\s+/, '')
    .trim();
}

const CANONICAL_TIM_ALIASES: Array<[string[], string]> = [
  [['sumber daya manusia, hukum dan organisasi', 'sumber daya manusia', 'sdm dan hukum', 'sdm dan keuangan', 'tim sdm', 'sdm'], 'Sumber Daya Manusia, Hukum dan Organisasi'],
  [['keuangan dan barang milik negara', 'tim keuangan', 'keuangan', 'bmn', 'barang milik negara'], 'Keuangan dan Barang Milik Negara'],
  [['perencanaan dan kerja sama', 'tim perencanaan', 'perencanaan', 'kerja sama'], 'Perencanaan dan Kerja Sama'],
  [['neraca dan analisis statistik', 'tim neraca', 'neraca wilayah', 'neraca'], 'Neraca dan Analisis Statistik'],
  [['statistik distribusi dan jasa', 'statistik distribusi', 'tim distribusi', 'distribusi'], 'Statistik Distribusi dan Jasa'],
  [['statistik sosial', 'tim sosial', 'sosial'], 'Statistik Sosial'],
  [['statistik produksi', 'tim produksi', 'produksi'], 'Statistik Produksi'],
  [['diseminasi dan pemberdayaan statistik', 'diseminasi', 'pemberdayaan statistik'], 'Diseminasi dan Pemberdayaan Statistik'],
  [['evaluasi penyelenggaraan dan penjaminan kualitas statistik', 'penjaminan kualitas', 'evaluasi penyelenggaraan', 'evaluasi'], 'Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik'],
  [['pengolahan data dan teknologi informasi', 'teknologi informasi', 'pengolahan data', 'ipds dan tim umum', 'tim ipds', 'ipds'], 'Pengolahan Data dan Teknologi Informasi'],
  [['umum dan hubungan masyarakat', 'tim umum & humas', 'tim umum dan humas', 'umum & humas', 'hubungan masyarakat', 'tim umum', 'humas', 'umum'], 'Umum dan Hubungan Masyarakat'],
];

export function resolveCanonicalTimKerja(val: string | undefined | null): string {
  const raw = String(val || '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  const lower = raw.toLowerCase();
  const core = extractTimKerjaCore(lower);
  for (const [aliases, canonical] of CANONICAL_TIM_ALIASES) {
    if (aliases.includes(lower) || aliases.includes(core)) {
      return canonical;
    }
  }
  for (const [aliases, canonical] of CANONICAL_TIM_ALIASES) {
    if (aliases.some((a) => a.length >= 3 && (lower.includes(a) || core.includes(a)))) {
      return canonical;
    }
  }
  return raw;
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
  if (ca && cb && ca === cb) return true;
  const canonicalA = resolveCanonicalTimKerja(a).toLowerCase();
  const canonicalB = resolveCanonicalTimKerja(b).toLowerCase();
  return Boolean(canonicalA && canonicalB && canonicalA === canonicalB);
}

export function getPegawaiByTimKerja(
  pegawaiList: PegawaiItem[] | undefined | null,
  timKerja: string | undefined | null
): PegawaiItem[] {
  if (!Array.isArray(pegawaiList) || !timKerja || !String(timKerja).trim()) {
    return [];
  }
  const allowAll = isAllPegawaiUnitKerja(timKerja);
  const seen = new Set<string>();
  const filtered: PegawaiItem[] = [];
  for (const item of pegawaiList) {
    const nama = String(item?.nama || '').trim();
    const itemTim = String(item?.timKerja || '').trim();
    if (!nama || !itemTim) continue;
    if (!allowAll && !isSameTimKerja(itemTim, timKerja)) continue;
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
