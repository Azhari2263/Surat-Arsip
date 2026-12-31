import { AppConfig, SubmitResult, SubmitSuratPayload, SuratKeluar } from '../types';
import { BULAN_LIST, DEFAULT_CONFIG } from '../data/bpsClassifications';
import { INITIAL_SURAT_LIST } from '../data/initialData';

const STORAGE_KEY_SURAT = 'bps_kalbar_surat_keluar_v1';
const STORAGE_KEY_CONFIG = 'bps_kalbar_app_config_v1';

const LEGACY_SPREADSHEET_ID = '1Pf0RmsY1zaJYds2kN969J01gmhMybkehcAyjwHo4byg';

export function isValidSuratRow(item: Partial<SuratKeluar> | null | undefined): item is SuratKeluar {
  if (!item) return false;
  const num = Number(item.nomorUrut);
  if (item.nomorUrut === null || item.nomorUrut === undefined || isNaN(num) || num <= 0) {
    return false;
  }
  const statusUpper = String(item.status || '').trim().toUpperCase();
  if (statusUpper === 'STATUS' || String(item.kodeSurat || '').trim().toUpperCase() === 'KODE SURAT') {
    return false;
  }
  return true;
}

export function getStoredConfig(): AppConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CONFIG);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) || {};
    const cleaned: Record<string, any> = {};
    Object.keys(parsed).forEach((k) => {
      if (parsed[k] !== undefined && parsed[k] !== null && parsed[k] !== '') {
        cleaned[k] = parsed[k];
      }
    });
    if (cleaned.spreadsheetId === LEGACY_SPREADSHEET_ID) {
      cleaned.spreadsheetId = DEFAULT_CONFIG.spreadsheetId;
    }
    return { ...DEFAULT_CONFIG, ...cleaned };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveStoredConfig(config: AppConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
  } catch {
    // Abaikan jika penyimpanan lokal penuh agar tidak memicu crash UI
  }
}

export function getStoredSuratList(): SuratKeluar[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SURAT);
    if (!raw) {
      return INITIAL_SURAT_LIST;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return INITIAL_SURAT_LIST;
    }
    return parsed.filter(isValidSuratRow);
  } catch {
    return INITIAL_SURAT_LIST;
  }
}

export function saveStoredSuratList(list: SuratKeluar[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_SURAT, JSON.stringify(list));
  } catch {
    // Fallback saat kuota penuh (QuotaExceededError): simpan metadata tanpa dataUrl lampiran besar
    try {
      const compactList = list.map((item) => {
        if (item.fileAttachment?.dataUrl && item.fileAttachment.dataUrl.length > 4000) {
          const { dataUrl: _omit, ...restAttachment } = item.fileAttachment;
          return { ...item, fileAttachment: restAttachment };
        }
        return item;
      });
      localStorage.setItem(STORAGE_KEY_SURAT, JSON.stringify(compactList));
    } catch {
      // Tetap lanjutkan tanpa menghentikan alur state memori/sinkronisasi remote
    }
  }
}

/**
 * Mengembalikan tanggal lokal dalam format YYYY-MM-DD (menghindari pergeseran hari UTC toISOString()).
 */
export function localDateInputValue(dateObj: Date = new Date()): string {
  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getNamaBulan(dateObj: Date): string {
  return BULAN_LIST[dateObj.getMonth()];
}

export function formatTanggalDMY(dateObj: Date): string {
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const yyyy = dateObj.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function formatWaktuFull(dateObj: Date): string {
  const tgl = formatTanggalDMY(dateObj);
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const ii = String(dateObj.getMinutes()).padStart(2, '0');
  const ss = String(dateObj.getSeconds()).padStart(2, '0');
  return `${tgl} ${hh}:${ii}:${ss}`;
}

const BULAN_INDONESIA = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

interface ParsedDateParts {
  day: number;
  month: number; // 1..12
  year: number;
  hours: number;
  minutes: number;
  seconds: number;
  hasExplicitTime: boolean;
}

function parseFlexibleDate(dateInput?: string | Date | null): ParsedDateParts | null {
  if (!dateInput) return null;

  if (typeof dateInput === 'string') {
    const trimmed = dateInput.trim();
    if (!trimmed) return null;

    // 1) dd/MM/yyyy atau dd-MM-yyyy (opsional HH:mm[:ss] dan WIB/WITA/WIT)
    const dmyMatch = trimmed.match(
      /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[,\s]+(\d{1,2})[:\.](\d{1,2})(?:[:\.](\d{1,2}))?(?:\s*(?:WIB|WITA|WIT))?)?$/i
    );
    if (dmyMatch) {
      const day = parseInt(dmyMatch[1], 10);
      const month = parseInt(dmyMatch[2], 10);
      const year = parseInt(dmyMatch[3], 10);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return {
          day,
          month,
          year,
          hours: dmyMatch[4] !== undefined ? parseInt(dmyMatch[4], 10) : 0,
          minutes: dmyMatch[5] !== undefined ? parseInt(dmyMatch[5], 10) : 0,
          seconds: dmyMatch[6] !== undefined ? parseInt(dmyMatch[6], 10) : 0,
          hasExplicitTime: dmyMatch[4] !== undefined,
        };
      }
    }

    // 2) yyyy-MM-dd atau yyyy/MM/dd tanpa offset zona waktu (tanggal/waktu lokal murni)
    const ymdLocalMatch = trimmed.match(
      /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[\sT](\d{1,2})[:\.](\d{1,2})(?:[:\.](\d{1,2}))?(?:\s*(?:WIB|WITA|WIT))?)?$/i
    );
    if (ymdLocalMatch) {
      const year = parseInt(ymdLocalMatch[1], 10);
      const month = parseInt(ymdLocalMatch[2], 10);
      const day = parseInt(ymdLocalMatch[3], 10);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return {
          day,
          month,
          year,
          hours: ymdLocalMatch[4] !== undefined ? parseInt(ymdLocalMatch[4], 10) : 0,
          minutes: ymdLocalMatch[5] !== undefined ? parseInt(ymdLocalMatch[5], 10) : 0,
          seconds: ymdLocalMatch[6] !== undefined ? parseInt(ymdLocalMatch[6], 10) : 0,
          hasExplicitTime: ymdLocalMatch[4] !== undefined,
        };
      }
    }

    // 3) Format bulan Indonesia, misal "9 Desember 2026" atau "9 Desember 2026, 08:30 WIB"
    const indoMatch = trimmed.match(
      /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:[,\s]+(\d{1,2})[:\.](\d{1,2})(?:[:\.](\d{1,2}))?(?:\s*(?:WIB|WITA|WIT))?)?$/i
    );
    if (indoMatch) {
      const day = parseInt(indoMatch[1], 10);
      const monthName = indoMatch[2].toLowerCase();
      const monthIdx = BULAN_INDONESIA.findIndex((b) => b.toLowerCase() === monthName);
      const year = parseInt(indoMatch[3], 10);
      if (monthIdx >= 0 && day >= 1 && day <= 31) {
        return {
          day,
          month: monthIdx + 1,
          year,
          hours: indoMatch[4] !== undefined ? parseInt(indoMatch[4], 10) : 0,
          minutes: indoMatch[5] !== undefined ? parseInt(indoMatch[5], 10) : 0,
          seconds: indoMatch[6] !== undefined ? parseInt(indoMatch[6], 10) : 0,
          hasExplicitTime: indoMatch[4] !== undefined,
        };
      }
    }

    // Cegah string non-tanggal bebas di-parse V8 menjadi tanggal sembarang
    if (!/^\d|^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/i.test(trimmed)) {
      return null;
    }
  }

  // 4) Date object atau ISO/RFC string dengan timezone (misal 2026-12-08T17:30:00.000Z atau GAS Date.toString)
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return null;
  const hh = d.getHours();
  const mm = d.getMinutes();
  const ss = d.getSeconds();
  return {
    day: d.getDate(),
    month: d.getMonth() + 1,
    year: d.getFullYear(),
    hours: hh,
    minutes: mm,
    seconds: ss,
    hasExplicitTime: hh !== 0 || mm !== 0 || ss !== 0,
  };
}

/**
 * Menormalkan berbagai format tanggal dari Spreadsheet/GAS/ISO menjadi dd/MM/yyyy kanonik.
 */
export function normalizeToDMY(dateInput?: string | Date | null): string {
  if (!dateInput) return '';
  const trimmed = typeof dateInput === 'string' ? dateInput.trim() : '';
  if (typeof dateInput === 'string' && !trimmed) return '';

  const p = parseFlexibleDate(dateInput);
  if (!p) return trimmed;
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`;
}

/**
 * Menormalkan berbagai format tanggal-waktu menjadi "dd/MM/yyyy HH:mm:ss" (atau "dd/MM/yyyy" jika tanpa jam).
 */
export function normalizeToDMYHMS(dateInput?: string | Date | null): string {
  if (!dateInput) return '';
  const trimmed = typeof dateInput === 'string' ? dateInput.trim() : '';
  if (typeof dateInput === 'string' && !trimmed) return '';

  const p = parseFlexibleDate(dateInput);
  if (!p) return trimmed;
  const datePart = `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}`;
  if (!p.hasExplicitTime) return datePart;
  return `${datePart} ${String(p.hours).padStart(2, '0')}:${String(p.minutes).padStart(2, '0')}:${String(p.seconds).padStart(2, '0')}`;
}

export function formatTanggalIndo(dateInput?: string | Date | null): string {
  if (!dateInput) return '-';
  if (typeof dateInput === 'string' && !dateInput.trim()) return '-';

  const p = parseFlexibleDate(dateInput);
  if (!p) {
    return String(dateInput);
  }
  return `${p.day} ${BULAN_INDONESIA[p.month - 1]} ${p.year}`;
}

export function formatTanggalWaktuIndo(dateInput?: string | Date | null): string {
  if (!dateInput) return '-';
  if (typeof dateInput === 'string' && !dateInput.trim()) return '-';

  const p = parseFlexibleDate(dateInput);
  if (!p) {
    return String(dateInput);
  }

  const month = BULAN_INDONESIA[p.month - 1];
  const hours = String(p.hours).padStart(2, '0');
  const minutes = String(p.minutes).padStart(2, '0');

  if (p.hasExplicitTime || p.hours !== 0 || p.minutes !== 0) {
    return `${p.day} ${month} ${p.year}, ${hours}:${minutes} WIB`;
  }
  return `${p.day} ${month} ${p.year}`;
}

/**
 * Mengekstrak tahun 4 digit dari objek SuratKeluar:
 * 1) Akhiran /YYYY pada nomorSuratLengkap
 * 2) tanggalSurat
 * 3) waktuInput
 */
export function extractYearFromSurat(
  item: Partial<Pick<SuratKeluar, 'nomorSuratLengkap' | 'tanggalSurat' | 'waktuInput'>> | null | undefined
): number | null {
  if (!item) return null;

  const nomorStr = String(item.nomorSuratLengkap || '').trim();
  const nomorYearMatch = nomorStr.match(/\/(20\d{2})$/);
  if (nomorYearMatch) {
    return parseInt(nomorYearMatch[1], 10);
  }

  for (const field of [item.tanggalSurat, item.waktuInput]) {
    const normalized = normalizeToDMY(field);
    const dmy = normalized.match(/^\d{2}\/\d{2}\/(20\d{2})$/);
    if (dmy) {
      return parseInt(dmy[1], 10);
    }
  }

  return null;
}

/**
 * Menentukan nomor awal penomoran surat keluar per tahun:
 * - Tahun 2026 dan sebelumnya: mempertahankan nomorBaruMulaiDari (default 367)
 * - Tahun 2027 dan seterusnya: dimulai kembali dari nomor 1
 */
export function getStartNomorForYear(year: number, config?: AppConfig): number {
  if (year >= 2027) {
    return 1;
  }
  const parsedStart = Number(config?.nomorBaruMulaiDari);
  return Number.isFinite(parsedStart) && parsedStart > 0 ? Math.floor(parsedStart) : 367;
}

function parseTanggalInputParts(rawTanggal?: string): { day: number; month: number; year: number } | null {
  const rawTgl = String(rawTanggal || '').trim();
  if (!rawTgl) return null;

  const ymd = rawTgl.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  const dmy = rawTgl.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  let parsedDay: number | null = null;
  let parsedMonth: number | null = null;
  let parsedYear: number | null = null;

  if (ymd) {
    parsedYear = parseInt(ymd[1], 10);
    parsedMonth = parseInt(ymd[2], 10);
    parsedDay = parseInt(ymd[3], 10);
  } else if (dmy) {
    parsedDay = parseInt(dmy[1], 10);
    parsedMonth = parseInt(dmy[2], 10);
    parsedYear = parseInt(dmy[3], 10);
  }

  if (!parsedYear || !parsedMonth || !parsedDay) return null;
  const probe = new Date(parsedYear, parsedMonth - 1, parsedDay);
  if (
    probe.getFullYear() !== parsedYear ||
    probe.getMonth() !== parsedMonth - 1 ||
    probe.getDate() !== parsedDay
  ) {
    return null;
  }

  return { day: parsedDay, month: parsedMonth, year: parsedYear };
}

export function isDuplicate(
  nomorUrut: number,
  list: SuratKeluar[],
  targetYear?: number
): boolean {
  return list.some((item) => {
    if (Number(item.nomorUrut) !== Number(nomorUrut)) return false;
    if (targetYear !== undefined) {
      const itemYear = extractYearFromSurat(item);
      if (itemYear !== null && itemYear !== targetYear) return false;
      if (itemYear === null && targetYear >= 2027) return false;
    }
    return true;
  });
}

export function getNextNomorBaru(
  list: SuratKeluar[],
  config: AppConfig,
  targetYear: number = new Date().getFullYear()
): number {
  const startFrom = getStartNomorForYear(targetYear, config);
  const numbers = list
    .filter((item) => {
      const itemYear = extractYearFromSurat(item);
      if (itemYear !== null) return itemYear === targetYear;
      // Data legacy tanpa tahun dianggap milik periode sebelum 2027
      return targetYear < 2027;
    })
    .map((item) => Number(item.nomorUrut))
    .filter((n) => !isNaN(n) && n >= startFrom);

  if (numbers.length === 0) return startFrom;
  return Math.max(...numbers) + 1;
}

export function isHariSenin(dateObj: Date = new Date()): boolean {
  return dateObj.getDay() === 1; // 1 = Senin
}

export function isOrangPertamaHariIni(list: SuratKeluar[], targetDate: Date = new Date()): boolean {
  const todayStr = formatTanggalDMY(targetDate);

  for (const item of list) {
    if (!item.waktuInput) continue;
    const itemDatePart = normalizeToDMY(item.waktuInput);
    if (itemDatePart === todayStr && item.status === 'LENGKAP') {
      return false; // Ada surat terisi lain hari ini
    }
  }
  return true;
}

export function processSubmitSurat(
  payload: SubmitSuratPayload,
  config: AppConfig,
  currentList: SuratKeluar[],
  simulateMonday: boolean = false
): { updatedList: SuratKeluar[]; result: SubmitResult } {
  try {
    const listCopy = [...currentList];
    const now = new Date();
    const waktuSekarang = formatWaktuFull(now);
    const namaBulanSekarang = getNamaBulan(now);
    const tglFormattedHariIni = formatTanggalDMY(now);

    const parsedInputDate = parseTanggalInputParts(payload.tanggalSurat);
    if (payload.tanggalSurat && payload.tanggalSurat.trim() && !payload.isKosongMode && !parsedInputDate) {
      return {
        updatedList: currentList,
        result: {
          success: false,
          error: `Tanggal surat tidak valid (${payload.tanggalSurat.trim()}).`,
        },
      };
    }

    let targetTahun = parsedInputDate ? parsedInputDate.year : now.getFullYear();

    const timKerjaFinal =
      payload.timKerja === 'Lainnya'
        ? payload.timKerjaLainnya?.trim() || 'Lainnya'
        : payload.timKerja;

    let nomorUrutFinal: number;
    let targetIndex = -1;
    let wasMondayPlaceholderCreated = false;
    let mondayPlaceholderNomor: number | undefined;

    // 1. MODE ISI NOMOR KOSONG (cocokkan nomor urut + tahun agar tidak bentrok antarperiode)
    if (payload.isKosongMode && payload.nomorUrutKosong) {
      nomorUrutFinal = Number(payload.nomorUrutKosong);
      targetIndex = listCopy.findIndex((item) => {
        if (Number(item.nomorUrut) !== nomorUrutFinal) return false;
        const itemYear = extractYearFromSurat(item);
        return item.status === 'KOSONG' && (parsedInputDate ? itemYear === parsedInputDate.year : true);
      });
      if (targetIndex === -1) {
        targetIndex = listCopy.findIndex(
          (item) =>
            Number(item.nomorUrut) === nomorUrutFinal &&
            (parsedInputDate ? extractYearFromSurat(item) === parsedInputDate.year : true)
        );
      }
      if (targetIndex === -1) {
        targetIndex = listCopy.findIndex((item) => Number(item.nomorUrut) === nomorUrutFinal);
      }

      if (targetIndex === -1) {
        return {
          updatedList: currentList,
          result: {
            success: false,
            error: `Nomor kosong urut ${nomorUrutFinal} tidak ditemukan dalam arsip.`,
          },
        };
      }

      if (listCopy[targetIndex].status !== 'KOSONG') {
        return {
          updatedList: currentList,
          result: {
            success: false,
            error: `Nomor urut ${nomorUrutFinal} sudah terisi (${listCopy[targetIndex].status}) dan tidak dapat diklaim ulang.`,
          },
        };
      }

      const slotYear = extractYearFromSurat(listCopy[targetIndex]);
      if (slotYear !== null) {
        targetTahun = slotYear;
      }
    } else {
      // 2. MODE BARU (Pengajuan Normal / Senin Berkah — terpisah per tahun)
      nomorUrutFinal = getNextNomorBaru(listCopy, config, targetTahun);

      // Cek Aturan: Hari Senin & Orang Pertama Hari Ini (atau Simulasi Aktif)
      const isMonday = simulateMonday || isHariSenin(now);
      const isFirstToday = isOrangPertamaHariIni(listCopy, now);

      if (config.enableMondayRule && isMonday && isFirstToday) {
        // Buat Placeholder Nomor Kosong (menggunakan nomorUrut saat ini pada tahun aktif)
        if (!isDuplicate(nomorUrutFinal, listCopy, targetTahun)) {
          const rawKodeUnit = (config?.kodeUnit || '6100').trim() || '6100';
          const safeKodeUnit = rawKodeUnit === '6100' ? '61000' : rawKodeUnit;
          const nomorSuratKosong = `-${nomorUrutFinal}/${safeKodeUnit}//${targetTahun}`;
          const emptyPlaceholder: SuratKeluar = {
            id: `surat-${targetTahun}-${nomorUrutFinal}-kosong-${Date.now()}`,
            nomorSuratLengkap: nomorSuratKosong,
            kodeSurat: 'B',
            nomorUrut: nomorUrutFinal,
            kodeKlasifikasi: '',
            perihal: '',
            tujuan: '',
            tanggalSurat: parsedInputDate
              ? formatTanggalDMY(new Date(parsedInputDate.year, parsedInputDate.month - 1, parsedInputDate.day))
              : tglFormattedHariIni,
            bulan: parsedInputDate
              ? getNamaBulan(new Date(parsedInputDate.year, parsedInputDate.month - 1, parsedInputDate.day))
              : namaBulanSekarang,
            namaPegawai: '',
            timKerja: '',
            waktuInput: waktuSekarang,
            status: 'KOSONG',
          };
          listCopy.push(emptyPlaceholder);
          wasMondayPlaceholderCreated = true;
          mondayPlaceholderNomor = nomorUrutFinal;
        }

        // Naikkan nomor urut untuk pemohon pertama
        nomorUrutFinal = nomorUrutFinal + 1;
      }

      // Proteksi anti duplikasi ganda dalam tahun yang sama
      while (isDuplicate(nomorUrutFinal, listCopy, targetTahun)) {
        nomorUrutFinal++;
      }
    }

    // Tanggal surat
    let tanggalSuratFinal: string;
    let bulanFinal: string;

    if (payload.isKosongMode && targetIndex !== -1 && listCopy[targetIndex].tanggalSurat) {
      tanggalSuratFinal = listCopy[targetIndex].tanggalSurat;
      bulanFinal = listCopy[targetIndex].bulan || namaBulanSekarang;
    } else if (parsedInputDate) {
      const probe = new Date(parsedInputDate.year, parsedInputDate.month - 1, parsedInputDate.day);
      tanggalSuratFinal = formatTanggalDMY(probe);
      bulanFinal = getNamaBulan(probe);
    } else {
      tanggalSuratFinal = tglFormattedHariIni;
      bulanFinal = namaBulanSekarang;
    }

    const rawKodeUnit = (config?.kodeUnit || '6100').trim() || '6100';
    const safeKodeUnit = rawKodeUnit === '6100' ? '61000' : rawKodeUnit;
    const nomorSuratLengkap = `${payload.kodeSurat}-${nomorUrutFinal}/${safeKodeUnit}/${payload.kodeKlasifikasi}/${targetTahun}`;

    const newSurat: SuratKeluar = {
      id: targetIndex !== -1 ? listCopy[targetIndex].id : `surat-${targetTahun}-${nomorUrutFinal}-${Date.now()}`,
      nomorSuratLengkap,
      kodeSurat: payload.kodeSurat,
      nomorUrut: nomorUrutFinal,
      kodeKlasifikasi: payload.kodeKlasifikasi,
      perihal: payload.perihal,
      tujuan: payload.tujuan,
      tanggalSurat: tanggalSuratFinal,
      bulan: bulanFinal,
      namaPegawai: payload.namaPegawai,
      timKerja: timKerjaFinal,
      waktuInput: waktuSekarang,
      status: 'LENGKAP',
      fileAttachment: payload.fileAttachment,
    };

    if (targetIndex !== -1) {
      listCopy[targetIndex] = newSurat;
    } else {
      listCopy.push(newSurat);
    }

    // Urutkan list berdasarkan tahun ascending lalu nomorUrut ascending
    listCopy.sort((a, b) => {
      const ya = extractYearFromSurat(a) ?? 0;
      const yb = extractYearFromSurat(b) ?? 0;
      if (ya !== yb) return ya - yb;
      return a.nomorUrut - b.nomorUrut;
    });

    saveStoredSuratList(listCopy);

    return {
      updatedList: listCopy,
      result: {
        success: true,
        data: newSurat,
        wasMondayPlaceholderCreated,
        mondayPlaceholderNomor,
      },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      updatedList: currentList,
      result: {
        success: false,
        error: message,
      },
    };
  }
}

export function computeStats(
  list: SuratKeluar[],
  config: AppConfig,
  targetYear: number = new Date().getFullYear()
): {
  total: number;
  terisi: number;
  kosong: number;
  terakhir: number;
} {
  const terisi = list.filter(item => item.status === 'LENGKAP').length;
  const kosong = list.filter(item => item.status === 'KOSONG').length;
  const total = list.length;
  const currentYearItems = list.filter((item) => extractYearFromSurat(item) === targetYear);
  const yearNumbers = currentYearItems.map((i) => Number(i.nomorUrut)).filter((n) => !isNaN(n));
  const terakhir =
    yearNumbers.length > 0
      ? Math.max(...yearNumbers)
      : getStartNomorForYear(targetYear, config) - 1 > 0
      ? getStartNomorForYear(targetYear, config) - 1
      : 0;

  return {
    total,
    terisi,
    kosong,
    terakhir,
  };
}

export function updateSuratItem(
  updatedSurat: SuratKeluar,
  currentList: SuratKeluar[]
): SuratKeluar[] {
  const targetYear = extractYearFromSurat(updatedSurat);
  const listCopy = currentList.map((item) => {
    if (item.id === updatedSurat.id) return updatedSurat;
    if (
      item.nomorUrut === updatedSurat.nomorUrut &&
      targetYear !== null &&
      extractYearFromSurat(item) === targetYear
    ) {
      return updatedSurat;
    }
    return item;
  });
  listCopy.sort((a, b) => {
    const ya = extractYearFromSurat(a) ?? 0;
    const yb = extractYearFromSurat(b) ?? 0;
    if (ya !== yb) return ya - yb;
    return a.nomorUrut - b.nomorUrut;
  });
  saveStoredSuratList(listCopy);
  return listCopy;
}

export function deleteSuratItem(
  nomorUrutOrId: number | string,
  currentList: SuratKeluar[],
  targetYear?: number
): SuratKeluar[] {
  const listCopy = currentList.filter((item) => {
    if (typeof nomorUrutOrId === 'string') {
      return item.id !== nomorUrutOrId;
    }
    if (Number(item.nomorUrut) !== Number(nomorUrutOrId)) return true;
    if (targetYear !== undefined) {
      return extractYearFromSurat(item) !== targetYear;
    }
    return false;
  });
  saveStoredSuratList(listCopy);
  return listCopy;
}
