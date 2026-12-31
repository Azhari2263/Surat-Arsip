export interface KlasifikasiItem {
  kode: string;
  nama: string;
  kategori: string;
}

export const DAFTAR_KLASIFIKASI_BPS: KlasifikasiItem[] = [
  { kode: 'PR.100', nama: 'Perencanaan Program dan Anggaran', kategori: 'Perencanaan' },
  { kode: 'PR.200', nama: 'Evaluasi & Laporan Kinerja (LAKIP/SAKIP)', kategori: 'Perencanaan' },
  { kode: 'KU.010', nama: 'Pengelolaan Keuangan & Perbendaharaan', kategori: 'Keuangan' },
  { kode: 'KU.020', nama: 'Akuntansi & Verifikasi Dokumen Keuangan', kategori: 'Keuangan' },
  { kode: 'KP.010', nama: 'Formasi, Rekrutmen & Administrasi SDM', kategori: 'Kepegawaian' },
  { kode: 'KP.020', nama: 'Mutasi, Promosi, Cuti & Disiplin Pegawai', kategori: 'Kepegawaian' },
  { kode: 'KP.030', nama: 'Pengembangan Kompetensi & Pelatihan', kategori: 'Kepegawaian' },
  { kode: 'HM.100', nama: 'Hubungan Masyarakat, Publikasi & Pers', kategori: 'Humas' },
  { kode: 'HM.200', nama: 'Kerjasama Antar Lembaga / MoU', kategori: 'Humas' },
  { kode: 'TU.010', nama: 'Tata Persuratan, Ekspedisi & Kearsipan', kategori: 'Tata Usaha' },
  { kode: 'TU.020', nama: 'Pengelolaan BMN, Rumah Tangga & Sarpras', kategori: 'Tata Usaha' },
  { kode: 'VS.100', nama: 'Statistik Sosial (Susenas, Sakernas, Podes)', kategori: 'Statistik Sosial' },
  { kode: 'VS.200', nama: 'Statistik Produksi (Pertanian, Industri, PEK)', kategori: 'Statistik Produksi' },
  { kode: 'VS.300', nama: 'Statistik Distribusi & Jasa (Inflasi, Ekspor)', kategori: 'Statistik Distribusi' },
  { kode: 'VS.400', nama: 'Neraca Wilayah & Analisis Statistik (PDRB)', kategori: 'Neraca' },
  { kode: 'TI.100', nama: 'Pengelolaan TI, Jaringan & Keamanan Siber', kategori: 'IPDS' },
  { kode: 'TI.200', nama: 'Diseminasi, Website & Pelayanan Terpadu', kategori: 'IPDS' },
  { kode: 'HK.010', nama: 'Penyusunan Peraturan, Keputusan & Advokasi', kategori: 'Hukum' },
];

export const DAFTAR_TIM_KERJA = [
  'Umum dan Hubungan Masyarakat',
  'Statistik Sosial',
  'Statistik Produksi',
  'Statistik Distribusi dan Jasa',
  'Neraca dan Analisis Statistik',
  'Diseminasi dan Pemberdayaan Statistik',
  'Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik',
  'Pengolahan Data dan Teknologi Informasi',
  'Perencanaan dan Kerja Sama',
  'Keuangan dan Barang Milik Negara',
  'Sumber Daya Manusia, Hukum dan Organisasi',
] as const;

export const TIM_KERJA_OPTIONS: string[] = [...DAFTAR_TIM_KERJA];

export const BULAN_LIST = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export const DEFAULT_DRIVE_FOLDER_ID = '1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S';

export const DEFAULT_PEMETAAN_VERIFIKATOR: Record<string, { nama: string; role: any; deskripsi: string }> = {
  'Sumber Daya Manusia, Hukum dan Organisasi': { nama: 'M. Yun Imran, S.E.', role: 'VERIFIKATOR_YUN', deskripsi: 'Verifikator Sumber Daya Manusia, Hukum dan Organisasi serta Keuangan dan Barang Milik Negara' },
  'Keuangan dan Barang Milik Negara': { nama: 'M. Yun Imran, S.E.', role: 'VERIFIKATOR_YUN', deskripsi: 'Verifikator Sumber Daya Manusia, Hukum dan Organisasi serta Keuangan dan Barang Milik Negara' },
  'Perencanaan dan Kerja Sama': { nama: 'Amanda Putri, A.Md.', role: 'VERIFIKATOR_AMANDA', deskripsi: 'Verifikator Perencanaan dan Kerja Sama serta Neraca dan Analisis Statistik' },
  'Neraca dan Analisis Statistik': { nama: 'Amanda Putri, A.Md.', role: 'VERIFIKATOR_AMANDA', deskripsi: 'Verifikator Perencanaan dan Kerja Sama serta Neraca dan Analisis Statistik' },
  'Statistik Distribusi dan Jasa': { nama: 'Rania Naila Husna, A.Md.A.B', role: 'VERIFIKATOR_RANIA', deskripsi: 'Verifikator Statistik Distribusi dan Jasa serta Statistik Sosial' },
  'Statistik Sosial': { nama: 'Rania Naila Husna, A.Md.A.B', role: 'VERIFIKATOR_RANIA', deskripsi: 'Verifikator Statistik Distribusi dan Jasa serta Statistik Sosial' },
  'Statistik Produksi': { nama: 'Alfiana Ayuni, A.Md.', role: 'VERIFIKATOR_VIVI', deskripsi: 'Verifikator Statistik Produksi' },
  'Umum dan Hubungan Masyarakat': { nama: 'Agustinus Supriadi, S.M.', role: 'VERIFIKATOR_AGUS', deskripsi: 'Verifikator Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, serta Pengolahan Data dan Teknologi Informasi' },
  'Diseminasi dan Pemberdayaan Statistik': { nama: 'Agustinus Supriadi, S.M.', role: 'VERIFIKATOR_AGUS', deskripsi: 'Verifikator Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, serta Pengolahan Data dan Teknologi Informasi' },
  'Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik': { nama: 'Agustinus Supriadi, S.M.', role: 'VERIFIKATOR_AGUS', deskripsi: 'Verifikator Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, serta Pengolahan Data dan Teknologi Informasi' },
  'Pengolahan Data dan Teknologi Informasi': { nama: 'Agustinus Supriadi, S.M.', role: 'VERIFIKATOR_AGUS', deskripsi: 'Verifikator Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, serta Pengolahan Data dan Teknologi Informasi' },
};

export const DEFAULT_CONFIG = {
  spreadsheetId: '1OPINK5xwi2oFGlZW3GvZi_RuKg18weiDJj53IPDSkXw',
  appsScriptUrl: 'https://script.google.com/macros/s/AKfycbwqkoaf5CgOLS8bnGJHwCacg7nR92XyA68pcqbvOPouMghd9HA7j62Hezojh-wPS0_h/exec',
  sheetName: 'Keluar26',
  nomorBaruMulaiDari: 367,
  kodeUnit: '6100',
  whatsappAdmin: '6281253817688',
  enableMondayRule: true,
  googleDriveFolderId: DEFAULT_DRIVE_FOLDER_ID,
  daftarTimKerja: [...DAFTAR_TIM_KERJA],
  pemetaanVerifikator: DEFAULT_PEMETAAN_VERIFIKATOR,
  syncIntervalSeconds: 10,
  lastConfigUpdate: new Date().toISOString(),
  updatedBy: 'Sistem Inisial',
};
