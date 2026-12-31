import { TabKey, UserProfile, UserRole } from '../types';
import { hashPasswordSync } from './authSecurity';

const STORAGE_KEY_USERS = 'bps_kalbar_users_v2';

export function mapRoleToAllowedTabs(role: UserRole): TabKey[] {
  switch (role) {
    case 'ADMIN':
      return ['dashboard', 'pengajuan', 'verifikasi', 'arsip', 'pedoman', 'penomoran', 'pengguna'];
    case 'ARSIPARIS':
      return ['dashboard', 'verifikasi', 'arsip', 'pedoman', 'penomoran'];
    case 'KONSEPTOR':
      return ['dashboard', 'pengajuan', 'arsip', 'pedoman', 'penomoran'];
    case 'VERIFIKATOR_YUN':
    case 'VERIFIKATOR_AMANDA':
    case 'VERIFIKATOR_RANIA':
    case 'VERIFIKATOR_VIVI':
    case 'VERIFIKATOR_AGUS':
      return ['dashboard', 'verifikasi', 'arsip', 'pedoman'];
    case 'VIEWER':
      return ['dashboard', 'arsip', 'pedoman', 'penomoran'];
    default:
      return ['dashboard', 'arsip', 'pedoman'];
  }
}

export function getStoredUserList(): UserProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_USERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoredUserList(list: UserProfile[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_USERS, JSON.stringify(list));
  } catch {
    // ignore
  }
}

function sanitizeUserRoleFields(user: UserProfile): UserProfile {
  if (user.role === 'KONSEPTOR') {
    const { nip: _omittedNip, ...rest } = user;
    return rest;
  }
  return user;
}

export function addUserItem(
  newUser: UserProfile,
  currentList: UserProfile[]
): UserProfile[] {
  const sanitized = sanitizeUserRoleFields(newUser);
  const listCopy = [...currentList];
  const existsIndex = listCopy.findIndex(
    u => u.username.toLowerCase() === sanitized.username.toLowerCase() || u.id === sanitized.id
  );
  if (existsIndex >= 0) {
    listCopy[existsIndex] = sanitized;
  } else {
    listCopy.push(sanitized);
  }
  saveStoredUserList(listCopy);
  return listCopy;
}

export function updateUserItem(
  updatedUser: UserProfile,
  currentList: UserProfile[]
): UserProfile[] {
  const sanitized = sanitizeUserRoleFields(updatedUser);
  const listCopy = currentList.map(u =>
    u.id === sanitized.id || u.username.toLowerCase() === sanitized.username.toLowerCase()
      ? sanitizeUserRoleFields({ ...u, ...sanitized })
      : u
  );
  saveStoredUserList(listCopy);
  return listCopy;
}

export function deleteUserItem(
  userIdOrUsername: string,
  currentList: UserProfile[]
): UserProfile[] {
  const listCopy = currentList.filter(
    u => u.id !== userIdOrUsername && u.username.toLowerCase() !== userIdOrUsername.toLowerCase()
  );
  saveStoredUserList(listCopy);
  return listCopy;
}

/**
 * Template akun kedinasan standar resmi BPS Kalbar untuk keperluan inisialisasi awal ke sheet Google Spreadsheet
 */
export function getStandardInitialAccounts(): UserProfile[] {
  return [
    {
      id: 'usr-admin-tu',
      username: 'admin',
      password: hashPasswordSync('bpskalbar6100()', 'bps6100-admin'),
      nip: '197609211999031002',
      role: 'ADMIN',
      nama: 'Administrator Tata Usaha',
      jabatan: 'Koordinator Tata Usaha Kepala BPS',
      unitKerja: 'Pimpinan & TU Kepala',
      lingkupVerifikasi: 'Akses Penuh Pengelolaan & Konfigurasi',
      allowedTabs: mapRoleToAllowedTabs('ADMIN'),
      statusAktif: true,
    },
    {
      id: 'usr-arsiparis-1',
      username: 'arsiparis',
      password: hashPasswordSync('arsiparis61000', 'bps6100-arsiparis'),
      nip: '197905102003122001',
      role: 'ARSIPARIS',
      nama: 'Arsiparis Ahli BPS Kalbar',
      jabatan: 'Arsiparis Koordinator Tata Kearsipan',
      unitKerja: 'Tata Usaha / Kearsipan',
      lingkupVerifikasi: 'Seluruh Tata Kelola Naskah Dinas & Kearsipan',
      allowedTabs: mapRoleToAllowedTabs('ARSIPARIS'),
      statusAktif: true,
    },
    {
      id: 'usr-konseptor-1',
      username: 'konseptor',
      password: hashPasswordSync('konseptor61000', 'bps6100-konseptor'),
      role: 'KONSEPTOR',
      nama: 'Dwi Prasetyo, S.Tr.Stat',
      jabatan: 'Statistisi Ahli Pertama / Konseptor',
      unitKerja: 'Statistik Sosial',
      lingkupVerifikasi: 'Penyusunan Draf Naskah Dinas',
      allowedTabs: mapRoleToAllowedTabs('KONSEPTOR'),
      statusAktif: true,
    },
    {
      id: 'usr-verif-yun',
      username: 'yun',
      password: hashPasswordSync('yun61000', 'bps6100-yun'),
      nip: '198708122010012003',
      role: 'VERIFIKATOR_YUN',
      nama: 'M. Yun Imran, S.E.',
      jabatan: 'Verifikator SDM & Keuangan',
      unitKerja: 'Sumber Daya Manusia, Hukum dan Organisasi',
      lingkupVerifikasi: 'Sumber Daya Manusia, Hukum dan Organisasi serta Keuangan dan Barang Milik Negara',
      allowedTabs: mapRoleToAllowedTabs('VERIFIKATOR_YUN'),
      statusAktif: true,
    },
    {
      id: 'usr-verif-amanda',
      username: 'amanda',
      password: hashPasswordSync('amanda61000', 'bps6100-amanda'),
      nip: '199004222014022004',
      role: 'VERIFIKATOR_AMANDA',
      nama: 'Amanda Putri, A.Md.',
      jabatan: 'Verifikator Perencanaan & Neraca',
      unitKerja: 'Neraca dan Analisis Statistik',
      lingkupVerifikasi: 'Perencanaan dan Kerja Sama serta Neraca dan Analisis Statistik',
      allowedTabs: mapRoleToAllowedTabs('VERIFIKATOR_AMANDA'),
      statusAktif: true,
    },
    {
      id: 'usr-verif-rania',
      username: 'rania',
      password: hashPasswordSync('rania61000', 'bps6100-rania'),
      nip: '199211052015032001',
      role: 'VERIFIKATOR_RANIA',
      nama: 'Rania Naila Husna, A.Md.A.B',
      jabatan: 'Verifikator Distribusi & Sosial',
      unitKerja: 'Statistik Distribusi dan Jasa',
      lingkupVerifikasi: 'Statistik Distribusi dan Jasa serta Statistik Sosial',
      allowedTabs: mapRoleToAllowedTabs('VERIFIKATOR_RANIA'),
      statusAktif: true,
    },
    {
      id: 'usr-verif-vivi',
      username: 'vivi',
      password: hashPasswordSync('vivi61000', 'bps6100-vivi'),
      nip: '198906182012012005',
      role: 'VERIFIKATOR_VIVI',
      nama: 'Alfiana Ayuni, A.Md.',
      jabatan: 'Verifikator Produksi',
      unitKerja: 'Statistik Produksi',
      lingkupVerifikasi: 'Statistik Produksi',
      allowedTabs: mapRoleToAllowedTabs('VERIFIKATOR_VIVI'),
      statusAktif: true,
    },
    {
      id: 'usr-verif-agus',
      username: 'agus',
      password: hashPasswordSync('agus61000', 'bps6100-agus'),
      nip: '198602142009011004',
      role: 'VERIFIKATOR_AGUS',
      nama: 'Agustinus Supriadi, S.M.',
      jabatan: 'Verifikator IPDS & Umum/Humas',
      unitKerja: 'Pengolahan Data dan Teknologi Informasi',
      lingkupVerifikasi: 'Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, Pengolahan Data dan Teknologi Informasi',
      allowedTabs: mapRoleToAllowedTabs('VERIFIKATOR_AGUS'),
      statusAktif: true,
    },
    {
      id: 'usr-viewer-1',
      username: 'viewer',
      password: hashPasswordSync('viewer61000', 'bps6100-viewer'),
      nip: '199801012022011001',
      role: 'VIEWER',
      nama: 'Pengamat / Tamu Eksternal',
      jabatan: 'Auditor / Pengamat Monitoring',
      unitKerja: 'Pengawasan / Tamu',
      lingkupVerifikasi: 'Pemantauan Arsip & Register (Read-Only)',
      allowedTabs: mapRoleToAllowedTabs('VIEWER'),
      statusAktif: true,
    },
  ];
}
