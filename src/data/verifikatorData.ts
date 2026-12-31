import { UserProfile, UserRole } from '../types';

export interface VerifikatorMappingItem {
  nama: string;
  role: UserRole;
  unitKerjaDitangani: string[];
  deskripsi: string;
}

export const VERIFIKATOR_MAPPING: VerifikatorMappingItem[] = [
  {
    nama: 'M. Yun Imran, S.E.',
    role: 'VERIFIKATOR_YUN',
    unitKerjaDitangani: ['Sumber Daya Manusia, Hukum dan Organisasi', 'Keuangan dan Barang Milik Negara'],
    deskripsi: 'Verifikator Sumber Daya Manusia, Hukum dan Organisasi serta Keuangan dan Barang Milik Negara',
  },
  {
    nama: 'Amanda Putri, A.Md.',
    role: 'VERIFIKATOR_AMANDA',
    unitKerjaDitangani: ['Perencanaan dan Kerja Sama', 'Neraca dan Analisis Statistik'],
    deskripsi: 'Verifikator Perencanaan dan Kerja Sama serta Neraca dan Analisis Statistik',
  },
  {
    nama: 'Rania Naila Husna, A.Md.A.B',
    role: 'VERIFIKATOR_RANIA',
    unitKerjaDitangani: ['Statistik Distribusi dan Jasa', 'Statistik Sosial'],
    deskripsi: 'Verifikator Statistik Distribusi dan Jasa serta Statistik Sosial',
  },
  {
    nama: 'Alfiana Ayuni, A.Md.',
    role: 'VERIFIKATOR_VIVI',
    unitKerjaDitangani: ['Statistik Produksi'],
    deskripsi: 'Verifikator Statistik Produksi',
  },
  {
    nama: 'Agustinus Supriadi, S.M.',
    role: 'VERIFIKATOR_AGUS',
    unitKerjaDitangani: [
      'Umum dan Hubungan Masyarakat',
      'Diseminasi dan Pemberdayaan Statistik',
      'Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik',
      'Pengolahan Data dan Teknologi Informasi',
    ],
    deskripsi: 'Verifikator Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, serta Pengolahan Data dan Teknologi Informasi',
  },
  {
    nama: 'Arsiparis Ahli BPS Kalbar',
    role: 'ARSIPARIS',
    unitKerjaDitangani: ['Semua Unit Kerja'],
    deskripsi: 'Verifikasi Aspek Kearsipan dan Tata Naskah Dinas Formal',
  },
];

// Seluruh akun pengguna murni bersumber dari database Google Spreadsheet (Sheet Pengguna).
// Tidak ada akun, username, atau password dummy / hardcode di kode aplikasi.
export const DAFTAR_PENGGUNA: UserProfile[] = [];

export function tentukanVerifikator(
  unitKerja: string,
  customMapping?: Record<string, { nama: string; role: UserRole; deskripsi?: string }>
): { nama: string; role: UserRole; deskripsi: string } {
  // Jika terdapat pemetaan kustom dari database Spreadsheet Pengaturan
  if (customMapping && customMapping[unitKerja]) {
    const item = customMapping[unitKerja];
    return {
      nama: item.nama,
      role: item.role,
      deskripsi: item.deskripsi || `Verifikator untuk ${unitKerja}`,
    };
  }

  const normalized = (unitKerja || '').toLowerCase();

  // M. Yun Imran, S.E.: Sumber Daya Manusia, Hukum dan Organisasi serta Keuangan dan Barang Milik Negara
  if (normalized.includes('sumber daya manusia') || normalized.includes('sdm') || normalized.includes('hukum') || normalized.includes('keuangan') || normalized.includes('barang milik negara') || normalized.includes('bmn')) {
    return { nama: 'M. Yun Imran, S.E.', role: 'VERIFIKATOR_YUN', deskripsi: 'Verifikator Sumber Daya Manusia, Hukum dan Organisasi serta Keuangan dan Barang Milik Negara' };
  }
  // Amanda Putri, A.Md.: Perencanaan dan Kerja Sama serta Neraca dan Analisis Statistik
  if (normalized.includes('neraca') || normalized.includes('rencana') || normalized.includes('perencanaan') || normalized.includes('kerja sama')) {
    return { nama: 'Amanda Putri, A.Md.', role: 'VERIFIKATOR_AMANDA', deskripsi: 'Verifikator Perencanaan dan Kerja Sama serta Neraca dan Analisis Statistik' };
  }
  // Rania Naila Husna, A.Md.A.B: Statistik Distribusi dan Jasa serta Statistik Sosial
  if (normalized.includes('distribusi') || normalized.includes('sosial')) {
    return { nama: 'Rania Naila Husna, A.Md.A.B', role: 'VERIFIKATOR_RANIA', deskripsi: 'Verifikator Statistik Distribusi dan Jasa serta Statistik Sosial' };
  }
  // Alfiana Ayuni, A.Md.: Statistik Produksi
  if (normalized.includes('produksi')) {
    return { nama: 'Alfiana Ayuni, A.Md.', role: 'VERIFIKATOR_VIVI', deskripsi: 'Verifikator Statistik Produksi' };
  }
  // Agustinus Supriadi, S.M.: Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, Pengolahan Data dan Teknologi Informasi
  if (
    normalized.includes('ipds') ||
    normalized.includes('umum') ||
    normalized.includes('humas') ||
    normalized.includes('hubungan masyarakat') ||
    normalized.includes('diseminasi') ||
    normalized.includes('pemberdayaan') ||
    normalized.includes('evaluasi') ||
    normalized.includes('penyelenggaraan') ||
    normalized.includes('penjaminan kualitas') ||
    normalized.includes('pengolahan data') ||
    normalized.includes('teknologi informasi') ||
    normalized.includes('sekretaris')
  ) {
    return { nama: 'Agustinus Supriadi, S.M.', role: 'VERIFIKATOR_AGUS', deskripsi: 'Verifikator Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, serta Pengolahan Data dan Teknologi Informasi' };
  }

  // Default ke Arsiparis untuk unit kerja lainnya
  return { nama: 'Arsiparis Ahli BPS Kalbar', role: 'ARSIPARIS', deskripsi: 'Verifikasi Aspek Kearsipan & Tata Naskah Dinas' };
}
