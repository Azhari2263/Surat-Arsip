import {
  KlasifikasiReferensiItem,
  PedomanHukum,
  ReferensiPedomanData,
  StandarTataNaskahData,
  TemplateNaskah,
} from '../types';
import {
  DAFTAR_PEDOMAN_HUKUM,
  DAFTAR_TEMPLATE_NASKAH,
  STANDAR_TATA_NASKAH,
} from '../data/pedomanData';
import { DAFTAR_KLASIFIKASI_BPS } from '../data/bpsClassifications';

const STORAGE_KEY_REFERENSI = 'bps_kalbar_referensi_pedoman_v1';

export const DEFAULT_STANDAR_FORMAT: StandarTataNaskahData = {
  judul: 'Standar Format Pengetikan & Anatomi Naskah Dinas BPS',
  dasarPeraturan:
    'Sesuai Peraturan Kepala Badan Pusat Statistik Nomor 11 Tahun 2021 tentang Tata Naskah Dinas',
  kertas: STANDAR_TATA_NASKAH.kertas,
  kertasDeskripsi:
    'Wajib menggunakan kertas putih HVS A4 untuk seluruh naskah dinas biasa, nota dinas, dan surat keputusan.',
  margin: {
    kiri: STANDAR_TATA_NASKAH.margin.kiri,
    kanan: STANDAR_TATA_NASKAH.margin.kanan,
    atas: STANDAR_TATA_NASKAH.margin.atas,
    bawah: STANDAR_TATA_NASKAH.margin.bawah,
    deskripsi: 'Margin kiri 3 cm untuk keperluan penyerbukan atau penjilidan arsip.',
  },
  font: {
    pilihan: STANDAR_TATA_NASKAH.font.pilihan,
    spasi: STANDAR_TATA_NASKAH.font.spasi,
    deskripsi: 'Judul naskah menggunakan huruf kapital bold center.',
  },
  nomorUnitBps: STANDAR_TATA_NASKAH.nomorUnitBps,
  kodeSifatSurat: STANDAR_TATA_NASKAH.kodeSifatSurat.map((s) => ({ ...s })),
  anatomi: [
    {
      id: 'anatomi-kepala',
      judul: 'A. Bagian Kepala (Heading)',
      isi: 'Memuat Kop Naskah Dinas (Lambang Negara untuk SK / Logo BPS untuk surat dinas), Nama Jabatan atau Unit Satker, Alamat lengkap satker, Nomor Surat, Sifat (B/K/R), Lampiran, Perihal, serta Alamat Tujuan yang terhormat.',
      warna: 'blue',
    },
    {
      id: 'anatomi-tubuh',
      judul: 'B. Bagian Batang Tubuh (Body)',
      isi: 'Terdiri atas kalimat pembuka yang menerangkan dasar/latar belakang surat, isi surat yang memuat materi pokok secara sistematis dengan butir-butir bernomor, dan kalimat penutup kedinasan.',
      warna: 'emerald',
    },
    {
      id: 'anatomi-kaki',
      judul: 'C. Bagian Kaki (Closing)',
      isi: 'Memuat Nama Jabatan penandatangan, tanda tangan basah atau QR-Code Tanda Tangan Elektronik (TTE) tersertifikasi Balai Sertifikasi Elektronik (BSrE), Nama Lengkap Pejabat, NIP, cap dinas (jika manual), serta tembusan jika surat perlu diketahui pihak lain.',
      warna: 'amber',
    },
  ],
};

export function getDefaultReferensiData(): ReferensiPedomanData {
  return {
    templates: DAFTAR_TEMPLATE_NASKAH.map((t) => ({
      ...t,
      struktur: [...(t.struktur || [])],
    })),
    hukumList: DAFTAR_PEDOMAN_HUKUM.map((h) => ({ ...h })),
    standarFormat: {
      ...DEFAULT_STANDAR_FORMAT,
      margin: { ...DEFAULT_STANDAR_FORMAT.margin },
      font: { ...DEFAULT_STANDAR_FORMAT.font },
      kodeSifatSurat: DEFAULT_STANDAR_FORMAT.kodeSifatSurat.map((s) => ({ ...s })),
      anatomi: DEFAULT_STANDAR_FORMAT.anatomi.map((a) => ({ ...a })),
    },
    klasifikasiList: DAFTAR_KLASIFIKASI_BPS.map((k, idx) => ({
      id: `klas-${idx + 1}-${k.kode}`,
      kode: k.kode,
      nama: k.nama,
      kategori: k.kategori,
    })),
  };
}

export function normalizeReferensiData(
  partial?: Partial<ReferensiPedomanData> | null
): ReferensiPedomanData {
  const defaults = getDefaultReferensiData();
  if (!partial || typeof partial !== 'object') {
    return defaults;
  }

  const templates: TemplateNaskah[] = Array.isArray(partial.templates)
    ? partial.templates.map((t, idx) => ({
        id: String(t.id || `tpl-${idx + 1}`),
        jenis: String(t.jenis || 'Surat Dinas Biasa'),
        judul: String(t.judul || 'Template Naskah'),
        deskripsi: String(t.deskripsi || ''),
        format: String(t.format || 'DOCX'),
        ukuran: String(t.ukuran || '-'),
        diperbarui: String(t.diperbarui || new Date().getFullYear()),
        struktur: Array.isArray(t.struktur) ? t.struktur.map((s) => String(s)) : [],
        keterangan: String(t.keterangan || ''),
        namaFile: t.namaFile ? String(t.namaFile) : undefined,
        mimeType: t.mimeType ? String(t.mimeType) : undefined,
        driveFileId: t.driveFileId ? String(t.driveFileId) : undefined,
        driveUrl: t.driveUrl ? String(t.driveUrl) : undefined,
        downloadUrl: t.downloadUrl ? String(t.downloadUrl) : undefined,
        driveFolderPath: t.driveFolderPath ? String(t.driveFolderPath) : undefined,
        createdAt: t.createdAt ? String(t.createdAt) : undefined,
        updatedAt: t.updatedAt ? String(t.updatedAt) : undefined,
      }))
    : defaults.templates;

  const hukumList: PedomanHukum[] = Array.isArray(partial.hukumList)
    ? partial.hukumList.map((h, idx) => ({
        id: String(h.id || `pedoman-${idx + 1}`),
        judul: String(h.judul || 'Peraturan Naskah Dinas'),
        nomor: String(h.nomor || '-'),
        tahun: String(h.tahun || ''),
        kategori: String(h.kategori || 'Peraturan BPS'),
        deskripsi: String(h.deskripsi || ''),
        linkDownload: h.linkDownload ? String(h.linkDownload) : undefined,
        namaFile: h.namaFile ? String(h.namaFile) : undefined,
        ukuran: h.ukuran ? String(h.ukuran) : undefined,
        mimeType: h.mimeType ? String(h.mimeType) : undefined,
        driveFileId: h.driveFileId ? String(h.driveFileId) : undefined,
        driveUrl: h.driveUrl ? String(h.driveUrl) : undefined,
        downloadUrl: h.downloadUrl ? String(h.downloadUrl) : undefined,
        driveFolderPath: h.driveFolderPath ? String(h.driveFolderPath) : undefined,
        diperbarui: h.diperbarui ? String(h.diperbarui) : undefined,
        createdAt: h.createdAt ? String(h.createdAt) : undefined,
        updatedAt: h.updatedAt ? String(h.updatedAt) : undefined,
      }))
    : defaults.hukumList;

  const rawFormat = partial.standarFormat;
  const standarFormat: StandarTataNaskahData =
    rawFormat && typeof rawFormat === 'object'
      ? {
          judul: String(rawFormat.judul || defaults.standarFormat.judul),
          dasarPeraturan: String(rawFormat.dasarPeraturan || defaults.standarFormat.dasarPeraturan),
          kertas: String(rawFormat.kertas || defaults.standarFormat.kertas),
          kertasDeskripsi: String(rawFormat.kertasDeskripsi || defaults.standarFormat.kertasDeskripsi),
          margin: {
            kiri: String(rawFormat.margin?.kiri || defaults.standarFormat.margin.kiri),
            kanan: String(rawFormat.margin?.kanan || defaults.standarFormat.margin.kanan),
            atas: String(rawFormat.margin?.atas || defaults.standarFormat.margin.atas),
            bawah: String(rawFormat.margin?.bawah || defaults.standarFormat.margin.bawah),
            deskripsi: String(rawFormat.margin?.deskripsi || defaults.standarFormat.margin.deskripsi),
          },
          font: {
            pilihan: String(rawFormat.font?.pilihan || defaults.standarFormat.font.pilihan),
            spasi: String(rawFormat.font?.spasi || defaults.standarFormat.font.spasi),
            deskripsi: String(rawFormat.font?.deskripsi || defaults.standarFormat.font.deskripsi),
          },
          nomorUnitBps: String(rawFormat.nomorUnitBps || defaults.standarFormat.nomorUnitBps),
          kodeSifatSurat: Array.isArray(rawFormat.kodeSifatSurat)
            ? rawFormat.kodeSifatSurat.map((s) => ({
                kode: String(s.kode || ''),
                nama: String(s.nama || ''),
                deskripsi: String(s.deskripsi || ''),
              }))
            : defaults.standarFormat.kodeSifatSurat,
          anatomi: Array.isArray(rawFormat.anatomi)
            ? rawFormat.anatomi.map((a, idx) => ({
                id: String(a.id || `anatomi-${idx + 1}`),
                judul: String(a.judul || ''),
                isi: String(a.isi || ''),
                warna: a.warna || 'slate',
                createdAt: a.createdAt ? String(a.createdAt) : undefined,
                updatedAt: a.updatedAt ? String(a.updatedAt) : undefined,
              }))
            : defaults.standarFormat.anatomi,
        }
      : defaults.standarFormat;

  const klasifikasiList: KlasifikasiReferensiItem[] = Array.isArray(partial.klasifikasiList)
    ? partial.klasifikasiList.map((k, idx) => ({
        id: String(k.id || `klas-${idx + 1}-${k.kode}`),
        kode: String(k.kode || '').trim(),
        nama: String(k.nama || '').trim(),
        kategori: String(k.kategori || 'Umum').trim(),
        createdAt: k.createdAt ? String(k.createdAt) : undefined,
        updatedAt: k.updatedAt ? String(k.updatedAt) : undefined,
      }))
    : defaults.klasifikasiList;

  return {
    templates,
    hukumList,
    standarFormat,
    klasifikasiList,
    updatedAt: partial.updatedAt,
    updatedBy: partial.updatedBy,
  };
}

export function getStoredReferensiData(): ReferensiPedomanData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REFERENSI);
    if (!raw) return getDefaultReferensiData();
    const parsed = JSON.parse(raw);
    return normalizeReferensiData(parsed);
  } catch {
    return getDefaultReferensiData();
  }
}

export function saveStoredReferensiData(data: ReferensiPedomanData): void {
  try {
    localStorage.setItem(STORAGE_KEY_REFERENSI, JSON.stringify(data));
  } catch {
    // ignore storage quota errors silently
  }
}

export function sanitizeDriveTitleName(title: string): string {
  const cleaned = String(title || '')
    .replace(/[\/\\?%*:|"<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Dokumen_Referensi';
}

export function extractFileExtension(fileName?: string, fallbackExt = 'docx'): string {
  const raw = String(fileName || '').trim();
  const lastDot = raw.lastIndexOf('.');
  if (lastDot > 0 && lastDot < raw.length - 1) {
    const ext = raw
      .slice(lastDot + 1)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (ext) return ext;
  }
  return fallbackExt.replace(/^\./, '').toLowerCase() || 'docx';
}

/**
 * Menghasilkan nama file Google Drive yang persis mengikuti judul template/dokumen dari Admin
 * dengan tetap mempertahankan ekstensi file aslinya.
 */
export function buildReferensiDriveFileName(
  judul: string,
  originalFileName?: string,
  fallbackExt = 'docx'
): string {
  const safeTitle = sanitizeDriveTitleName(judul);
  const ext = extractFileExtension(originalFileName, fallbackExt);
  if (safeTitle.toLowerCase().endsWith(`.${ext}`)) {
    return safeTitle;
  }
  return `${safeTitle}.${ext}`;
}

export function formatReadableFileSize(bytes?: number): string {
  if (!bytes || isNaN(bytes) || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
