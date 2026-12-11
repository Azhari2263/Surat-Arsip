import {
  CatatanVerifikasi,
  DokumenFinal,
  LogAktivitasNaskah,
  NaskahDinas,
  StatusNaskah,
  UserProfile,
  UserRole,
  VersiDokumen,
} from '../types';
import { INITIAL_NASKAH_LIST } from '../data/initialNaskahData';
import { tentukanVerifikator } from '../data/verifikatorData';

const STORAGE_KEY_NASKAH = 'bps_kalbar_naskah_dinas_v1';

function generateUniqueId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function getStoredNaskahList(): NaskahDinas[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_NASKAH);
    if (!raw) {
      return INITIAL_NASKAH_LIST;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return INITIAL_NASKAH_LIST;
    }
    return parsed;
  } catch {
    return INITIAL_NASKAH_LIST;
  }
}

function compactNaskahForLocalStorage(list: NaskahDinas[]): NaskahDinas[] {
  const MAX_INLINE_LEN = 4000;
  return list.map((item) => {
    const nextDrafFile =
      item.drafFile?.dataUrl && item.drafFile.dataUrl.length > MAX_INLINE_LEN
        ? { ...item.drafFile, dataUrl: undefined }
        : item.drafFile;

    const nextVersions = Array.isArray(item.riwayatVersi)
      ? item.riwayatVersi.map((v) =>
          v.dataUrl && v.dataUrl.length > MAX_INLINE_LEN ? { ...v, dataUrl: undefined } : v
        )
      : item.riwayatVersi;

    const nextFinal =
      item.dokumenFinal?.dataUrl && item.dokumenFinal.dataUrl.length > MAX_INLINE_LEN
        ? { ...item.dokumenFinal, dataUrl: undefined }
        : item.dokumenFinal;

    const nextVerif = Array.isArray(item.riwayatVerifikasi)
      ? item.riwayatVerifikasi.map((rv) =>
          rv.fileCatatanRevisi?.dataUrl && rv.fileCatatanRevisi.dataUrl.length > MAX_INLINE_LEN
            ? {
                ...rv,
                fileCatatanRevisi: {
                  ...rv.fileCatatanRevisi,
                  dataUrl: undefined,
                },
              }
            : rv
        )
      : item.riwayatVerifikasi;

    return {
      ...item,
      drafFile: nextDrafFile,
      riwayatVersi: nextVersions,
      dokumenFinal: nextFinal,
      riwayatVerifikasi: nextVerif,
    };
  });
}

export function saveStoredNaskahList(list: NaskahDinas[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_NASKAH, JSON.stringify(list));
  } catch {
    // Fallback saat QuotaExceededError: simpan tanpa dataUrl base64 besar sambil menjaga state memori
    try {
      const compact = compactNaskahForLocalStorage(list);
      localStorage.setItem(STORAGE_KEY_NASKAH, JSON.stringify(compact));
    } catch {
      // Abaikan jika kapasitas penyimpanan browser benar-benar habis
    }
  }
}

/**
 * Menentukan apakah naskah berstatus aktif terarsip (mengecualikan naskah yang dibuka kembali / ditolak).
 */
export function isNaskahArchived(n: Pick<NaskahDinas, 'status' | 'dokumenFinal'>): boolean {
  if (n.status === 'SELESAI_ARSIP' || n.status === 'FINAL_DIARSIPKAN') {
    return true;
  }
  if (!n.dokumenFinal) {
    return false;
  }
  const nonArchivedStatuses: StatusNaskah[] = [
    'DRAFT',
    'DRAF_DIAJUKAN',
    'MENUNGGU_VERIFIKASI',
    'PERLU_PERBAIKAN',
    'DITOLAK',
    'TERVERIFIKASI',
    'MENUNGGU_PENOMORAN',
    'NOMOR_DITERBITKAN',
    'MENUNGGU_DOKUMEN_FINAL',
  ];
  return !nonArchivedStatuses.includes(n.status);
}

/**
 * Menentukan apakah nomor surat sudah terbit dan berada pada fase menuju/menunggu arsip final.
 */
export function isNaskahNumberIssued(
  n: Pick<NaskahDinas, 'status' | 'nomorSuratDipesan'>
): boolean {
  if (n.status === 'NOMOR_DITERBITKAN' || n.status === 'MENUNGGU_DOKUMEN_FINAL') {
    return true;
  }
  if (!n.nomorSuratDipesan) {
    return false;
  }
  const nonIssuedStatuses: StatusNaskah[] = [
    'DRAFT',
    'DRAF_DIAJUKAN',
    'MENUNGGU_VERIFIKASI',
    'PERLU_PERBAIKAN',
    'DITOLAK',
    'SELESAI_ARSIP',
    'FINAL_DIARSIPKAN',
  ];
  return !nonIssuedStatuses.includes(n.status);
}

export function generateNextNomorRegistrasi(list: NaskahDinas[], minNextNomor?: string): string {
  const year = new Date().getFullYear();
  const pattern = new RegExp(`^ND-${year}-(\\d+)$`);
  let maxSeq = 0;
  for (const item of list) {
    const match = String(item.nomorRegistrasi || '').trim().match(pattern);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }
  if (minNextNomor) {
    const minMatch = String(minNextNomor).trim().match(pattern);
    if (minMatch) {
      const minSeq = parseInt(minMatch[1], 10);
      if (!isNaN(minSeq) && minSeq - 1 > maxSeq) {
        maxSeq = minSeq - 1;
      }
    }
  }
  const seq = String(maxSeq + 1).padStart(3, '0');
  return `ND-${year}-${seq}`;
}

export function addNaskahDinas(
  item: Omit<NaskahDinas, 'id' | 'nomorRegistrasi' | 'status' | 'riwayatVersi' | 'riwayatVerifikasi' | 'waktuUpdate'> & {
    initialStatus?: 'DRAFT' | 'MENUNGGU_VERIFIKASI';
  },
  currentList: NaskahDinas[],
  options?: { minNextNomor?: string }
): { updatedList: NaskahDinas[]; newNaskah: NaskahDinas } {
  const now = new Date();
  const waktuStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;
  
  const nomorRegistrasi = generateNextNomorRegistrasi(currentList, options?.minNextNomor);
  const id = generateUniqueId('nd');
  const statusAwal: StatusNaskah = item.initialStatus || 'MENUNGGU_VERIFIKASI';

  const versiPertama: VersiDokumen = {
    versi: 1,
    waktuUnggah: waktuStr,
    namaFile: item.drafFile.name,
    ukuranFile: item.drafFile.size,
    dataUrl: item.drafFile.dataUrl,
    diunggahOleh: item.namaKonseptor,
  };

  const initialLog: LogAktivitasNaskah = {
    id: generateUniqueId('act'),
    waktu: waktuStr,
    namaPengguna: item.namaKonseptor,
    rolePengguna: 'KONSEPTOR',
    statusSebelumnya: '-',
    statusTerbaru: statusAwal,
    keterangan:
      statusAwal === 'DRAFT'
        ? 'Draf naskah dinas disimpan dalam status Draft oleh konseptor'
        : `Draf naskah diajukan oleh konseptor dan diteruskan ke verifikator (${item.verifikatorDitunjuk})`,
  };

  const newNaskah: NaskahDinas = {
    ...item,
    id,
    nomorRegistrasi,
    status: statusAwal,
    riwayatVersi: [versiPertama],
    riwayatVerifikasi: [],
    riwayatAktivitas: [initialLog],
    waktuUpdate: waktuStr,
  };

  const updatedList = [newNaskah, ...currentList];
  saveStoredNaskahList(updatedList);
  return { updatedList, newNaskah };
}

export function updateVerifikasiNaskah(
  naskahId: string,
  keputusan: 'DISETUJUI' | 'PERLU_PERBAIKAN' | 'DITOLAK',
  catatanVerif: Omit<CatatanVerifikasi, 'id' | 'waktu' | 'statusKeputusan'>,
  currentList: NaskahDinas[],
  verifierIdentity?: { id?: string; username?: string }
): { updatedList: NaskahDinas[]; updatedNaskah?: NaskahDinas } {
  const now = new Date();
  const waktuStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;

  let newStatus: StatusNaskah;
  let logKeterangan: string;

  if (keputusan === 'DISETUJUI') {
    newStatus = 'MENUNGGU_PENOMORAN';
    logKeterangan = `Draf naskah lolos verifikasi oleh ${catatanVerif.namaVerifikator}. Diteruskan ke tahap Permintaan Nomor Surat Baru.`;
  } else if (keputusan === 'PERLU_PERBAIKAN') {
    newStatus = 'PERLU_PERBAIKAN';
    logKeterangan = `Draf naskah dikembalikan oleh ${catatanVerif.namaVerifikator} untuk perbaikan konseptor. Catatan: ${catatanVerif.catatan}`;
  } else {
    newStatus = 'DITOLAK';
    logKeterangan = `Pengajuan draf naskah ditolak oleh ${catatanVerif.namaVerifikator}. Alasan: ${catatanVerif.catatan}`;
  }

  const entryCatatan: CatatanVerifikasi = {
    ...catatanVerif,
    id: generateUniqueId('verif'),
    waktu: waktuStr,
    statusKeputusan: keputusan,
    keputusan,
  };

  const updatedList = currentList.map((item) => {
    if (item.id === naskahId) {
      const prevStatus = item.status;
      const logEntry: LogAktivitasNaskah = {
        id: generateUniqueId('act'),
        waktu: waktuStr,
        namaPengguna: catatanVerif.namaVerifikator,
        rolePengguna: catatanVerif.roleVerifikator,
        statusSebelumnya: prevStatus,
        statusTerbaru: newStatus,
        keterangan: logKeterangan,
        catatan: catatanVerif.catatan,
      };

      return {
        ...item,
        status: newStatus,
        verifikatorId: verifierIdentity?.id || item.verifikatorId,
        verifikatorUsername: verifierIdentity?.username || item.verifikatorUsername,
        alasanPenolakan: keputusan === 'DITOLAK' ? catatanVerif.catatan : undefined,
        riwayatVerifikasi: [...(item.riwayatVerifikasi || []), entryCatatan],
        riwayatAktivitas: [...(item.riwayatAktivitas || []), logEntry],
        waktuUpdate: waktuStr,
      };
    }
    return item;
  });

  saveStoredNaskahList(updatedList);
  const updatedNaskah = updatedList.find((i) => i.id === naskahId);
  return { updatedList, updatedNaskah };
}

export function uploadRevisiNaskah(
  naskahId: string,
  file: { name: string; size: number; type: string; dataUrl?: string },
  diunggahOleh: string,
  catatanPerbaikan: string,
  currentList: NaskahDinas[]
): { updatedList: NaskahDinas[]; updatedNaskah?: NaskahDinas } {
  const now = new Date();
  const waktuStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;

  const updatedList = currentList.map((item) => {
    if (item.id === naskahId) {
      const nextVersi = (item.riwayatVersi || []).length + 1;
      const versiBaru: VersiDokumen = {
        versi: nextVersi,
        waktuUnggah: waktuStr,
        namaFile: file.name,
        ukuranFile: file.size,
        dataUrl: file.dataUrl,
        diunggahOleh,
        catatanPerbaikan,
      };

      const logEntry: LogAktivitasNaskah = {
        id: generateUniqueId('act'),
        waktu: waktuStr,
        namaPengguna: diunggahOleh,
        rolePengguna: 'KONSEPTOR',
        statusSebelumnya: item.status,
        statusTerbaru: 'MENUNGGU_VERIFIKASI',
        keterangan: `Konseptor mengunggah perbaikan draf Word (Versi ${nextVersi}). Status kembali menjadi Menunggu Verifikasi.`,
        catatan: catatanPerbaikan,
      };

      return {
        ...item,
        status: 'MENUNGGU_VERIFIKASI' as StatusNaskah,
        drafFile: file,
        riwayatVersi: [...(item.riwayatVersi || []), versiBaru],
        riwayatAktivitas: [...(item.riwayatAktivitas || []), logEntry],
        waktuUpdate: waktuStr,
      };
    }
    return item;
  });

  saveStoredNaskahList(updatedList);
  const updatedNaskah = updatedList.find((i) => i.id === naskahId);
  return { updatedList, updatedNaskah };
}

/**
 * Tahap Permintaan Nomor Surat Baru:
 * Menerbitkan nomor surat resmi untuk naskah yang telah berstatus MENUNGGU_PENOMORAN
 * Menghubungkan secara otomatis nomor surat dengan draf naskah dinas
 */
export function terbitkanNomorSuratNaskah(
  naskahId: string,
  nomorSuratLengkap: string,
  suratId: string,
  nomorUrut: number,
  petugasPenerbit: string,
  rolePetugas: UserRole | string,
  currentList: NaskahDinas[]
): { updatedList: NaskahDinas[]; updatedNaskah?: NaskahDinas } {
  const target = currentList.find((n) => n.id === naskahId);
  if (!target) {
    throw new Error('Data pengajuan draf naskah tidak ditemukan.');
  }

  // Cegah penerbitan ganda
  if (target.nomorSuratDipesan && target.status !== 'MENUNGGU_PENOMORAN') {
    throw new Error(`Pengajuan ini sudah memiliki nomor surat resmi (${target.nomorSuratDipesan}).`);
  }

  // Draf yang belum disetujui tidak boleh diterbitkan nomor
  if (
    target.status !== 'MENUNGGU_PENOMORAN' &&
    target.status !== 'TERVERIFIKASI'
  ) {
    throw new Error('Hanya draf naskah yang telah lolos verifikasi yang dapat diterbitkan nomor surat.');
  }

  const now = new Date();
  const waktuStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;

  const logEntry: LogAktivitasNaskah = {
    id: generateUniqueId('act'),
    waktu: waktuStr,
    namaPengguna: petugasPenerbit,
    rolePengguna: rolePetugas,
    statusSebelumnya: target.status,
    statusTerbaru: 'NOMOR_DITERBITKAN',
    keterangan: `Nomor surat resmi #${nomorUrut} (${nomorSuratLengkap}) berhasil diterbitkan oleh ${petugasPenerbit}. Pengajuan diteruskan ke tahap Finalisasi & Unggah Dokumen Bertanda Tangan.`,
  };

  const updatedList = currentList.map((item) => {
    if (item.id === naskahId) {
      return {
        ...item,
        status: 'NOMOR_DITERBITKAN' as StatusNaskah,
        nomorSuratDipesan: nomorSuratLengkap,
        suratId,
        nomorUrutSurat: nomorUrut,
        riwayatAktivitas: [...(item.riwayatAktivitas || []), logEntry],
        waktuUpdate: waktuStr,
      };
    }
    return item;
  });

  saveStoredNaskahList(updatedList);
  const updatedNaskah = updatedList.find((i) => i.id === naskahId);
  return { updatedList, updatedNaskah };
}

export function arsipkanNaskahFinal(
  naskahId: string,
  dokumenFinal: DokumenFinal,
  currentList: NaskahDinas[],
  pelakuUnggah?: { nama: string; role: UserRole | string }
): { updatedList: NaskahDinas[]; updatedNaskah?: NaskahDinas } {
  const now = new Date();
  const waktuStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;

  const namaPelaku = pelakuUnggah?.nama || 'Petugas Arsip';
  const rolePelaku = pelakuUnggah?.role || 'KONSEPTOR';

  const updatedList = currentList.map((item) => {
    if (item.id === naskahId) {
      const logEntry: LogAktivitasNaskah = {
        id: generateUniqueId('act'),
        waktu: waktuStr,
        namaPengguna: namaPelaku,
        rolePengguna: rolePelaku,
        statusSebelumnya: item.status,
        statusTerbaru: 'SELESAI_ARSIP',
        keterangan: `Dokumen final sah bertanda tangan (${dokumenFinal.tipeTandaTangan}) dengan nomor ${dokumenFinal.nomorSuratResmi} berhasil diunggah ke Penyimpanan Arsip Digital oleh ${namaPelaku}. Alur pengajuan selesai.`,
      };

      return {
        ...item,
        status: 'SELESAI_ARSIP' as StatusNaskah,
        dokumenFinal,
        nomorSuratDipesan: dokumenFinal.nomorSuratResmi,
        riwayatAktivitas: [...(item.riwayatAktivitas || []), logEntry],
        waktuUpdate: waktuStr,
      };
    }
    return item;
  });

  saveStoredNaskahList(updatedList);
  const updatedNaskah = updatedList.find((i) => i.id === naskahId);
  return { updatedList, updatedNaskah };
}

/**
 * Mekanisme Pembukaan Kembali Pengajuan yang Telah Diarsipkan atau Ditolak (Khusus Admin)
 */
export function bukaKembaliNaskahAdmin(
  naskahId: string,
  adminNama: string,
  alasanBukaKembali: string,
  currentList: NaskahDinas[]
): { updatedList: NaskahDinas[]; updatedNaskah?: NaskahDinas } {
  const now = new Date();
  const waktuStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;

  const updatedList = currentList.map((item) => {
    if (item.id === naskahId) {
      const prevStatus = item.status;
      const targetStatus: StatusNaskah = item.dokumenFinal ? 'NOMOR_DITERBITKAN' : 'MENUNGGU_VERIFIKASI';

      const logEntry: LogAktivitasNaskah = {
        id: generateUniqueId('act'),
        waktu: waktuStr,
        namaPengguna: adminNama,
        rolePengguna: 'ADMIN',
        statusSebelumnya: prevStatus,
        statusTerbaru: targetStatus,
        keterangan: `Pengajuan dibuka kembali secara resmi oleh Administrator TU (${adminNama}). Alasan: ${alasanBukaKembali}`,
        catatan: alasanBukaKembali,
      };

      return {
        ...item,
        status: targetStatus,
        isReopenedByAdmin: true,
        riwayatAktivitas: [...(item.riwayatAktivitas || []), logEntry],
        waktuUpdate: waktuStr,
      };
    }
    return item;
  });

  saveStoredNaskahList(updatedList);
  const updatedNaskah = updatedList.find((i) => i.id === naskahId);
  return { updatedList, updatedNaskah };
}

export type VerifierMappingMap = Record<
  string,
  { nama: string; role: UserRole; deskripsi?: string; jabatan?: string }
>;

export function resolveVerifikatorRoleByUnit(
  unitKerja: string,
  pemetaanVerifikator?: VerifierMappingMap
): UserRole {
  return tentukanVerifikator(unitKerja || '', pemetaanVerifikator).role;
}

export function isNaskahOwnedByKonseptor(
  naskah: NaskahDinas,
  user: Pick<UserProfile, 'id' | 'username' | 'nama' | 'role'> | null | undefined
): boolean {
  if (!user) return false;
  const nId = String(naskah.konseptorId || '').trim().toLowerCase();
  const nUser = String(naskah.konseptorUsername || '').trim().toLowerCase();
  const uId = String(user.id || '').trim().toLowerCase();
  const uUser = String(user.username || '').trim().toLowerCase();

  // Jika identitas akun pembuat tersimpan di database, cocokkan secara ketat berdasarkan akun (bukan display name)
  if (nId || nUser) {
    return Boolean((nId && uId && nId === uId) || (nUser && uUser && nUser === uUser));
  }

  // Fallback kompatibilitas untuk data pengajuan lama yang belum menyimpan konseptorId/konseptorUsername
  const nNama = String(naskah.namaKonseptor || '').trim().toLowerCase();
  const uNama = String(user.nama || '').trim().toLowerCase();
  return Boolean(nNama && ((uNama && nNama === uNama) || (uUser && nNama === uUser)));
}

export function isNaskahAssignedToVerifikator(
  naskah: NaskahDinas,
  user: Pick<UserProfile, 'id' | 'username' | 'nama' | 'role'> | null | undefined,
  pemetaanVerifikator?: VerifierMappingMap
): boolean {
  if (!user) return false;
  const nVerifId = String(naskah.verifikatorId || '').trim().toLowerCase();
  const nVerifUser = String(naskah.verifikatorUsername || '').trim().toLowerCase();
  const uId = String(user.id || '').trim().toLowerCase();
  const uUser = String(user.username || '').trim().toLowerCase();

  if ((nVerifId && uId && nVerifId === uId) || (nVerifUser && uUser && nVerifUser === uUser)) {
    return true;
  }

  if (naskah.roleVerifikatorDitunjuk === user.role) {
    return true;
  }

  // Kompatibilitas data lama saat roleVerifikatorDitunjuk kosong atau ter-default ke ARSIPARIS di GAS
  if (!naskah.roleVerifikatorDitunjuk || naskah.roleVerifikatorDitunjuk === 'ARSIPARIS') {
    const resolvedRole = resolveVerifikatorRoleByUnit(naskah.unitKerja, pemetaanVerifikator);
    if (resolvedRole === user.role) {
      return true;
    }
    const nVerifNama = String(naskah.verifikatorDitunjuk || '').trim().toLowerCase();
    const uNama = String(user.nama || '').trim().toLowerCase();
    if (nVerifNama && uNama && nVerifNama === uNama) {
      return true;
    }
  }

  return false;
}

export function canUserViewNaskah(
  naskah: NaskahDinas,
  user: UserProfile | null | undefined,
  pemetaanVerifikator?: VerifierMappingMap
): boolean {
  if (!user) return false;
  if (user.role === 'ADMIN' || user.role === 'ARSIPARIS' || user.role === 'VIEWER') {
    return true;
  }
  if (user.role === 'KONSEPTOR') {
    return isNaskahOwnedByKonseptor(naskah, user);
  }
  if (user.role.startsWith('VERIFIKATOR_')) {
    return isNaskahAssignedToVerifikator(naskah, user, pemetaanVerifikator);
  }
  return false;
}

export function filterNaskahForUser(
  list: NaskahDinas[],
  user: UserProfile | null | undefined,
  pemetaanVerifikator?: VerifierMappingMap
): NaskahDinas[] {
  if (!user) return [];
  if (user.role === 'ADMIN' || user.role === 'ARSIPARIS' || user.role === 'VIEWER') {
    return list;
  }
  return list.filter((n) => canUserViewNaskah(n, user, pemetaanVerifikator));
}

export function filterNaskahByRole(
  list: NaskahDinas[],
  role: UserRole,
  user?: UserProfile | null,
  pemetaanVerifikator?: VerifierMappingMap
): NaskahDinas[] {
  if (user) {
    return filterNaskahForUser(list, user, pemetaanVerifikator);
  }
  if (role === 'ADMIN' || role === 'ARSIPARIS' || role === 'VIEWER') return list;
  if (role === 'KONSEPTOR') return [];

  if (role.startsWith('VERIFIKATOR_')) {
    return list.filter(
      (i) =>
        i.roleVerifikatorDitunjuk === role ||
        ((!i.roleVerifikatorDitunjuk || i.roleVerifikatorDitunjuk === 'ARSIPARIS') &&
          resolveVerifikatorRoleByUnit(i.unitKerja, pemetaanVerifikator) === role)
    );
  }

  return [];
}

export function deleteNaskahDinas(
  naskahId: string,
  currentList: NaskahDinas[]
): NaskahDinas[] {
  const updatedList = currentList.filter(item => item.id !== naskahId);
  saveStoredNaskahList(updatedList);
  return updatedList;
}

export function updateNaskahMetadata(
  naskahId: string,
  updatedData: Partial<NaskahDinas>,
  currentList: NaskahDinas[]
): { updatedList: NaskahDinas[]; updatedNaskah?: NaskahDinas } {
  const now = new Date();
  const waktuStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;
  const updatedList = currentList.map(item => {
    if (item.id === naskahId) {
      return { ...item, ...updatedData, waktuUpdate: waktuStr };
    }
    return item;
  });
  saveStoredNaskahList(updatedList);
  const updatedNaskah = updatedList.find(i => i.id === naskahId);
  return { updatedList, updatedNaskah };
}

export function updateArsipMetadata(
  naskahId: string,
  updatedDoc: Partial<DokumenFinal>,
  currentList: NaskahDinas[]
): { updatedList: NaskahDinas[]; updatedNaskah?: NaskahDinas } {
  const now = new Date();
  const waktuStr = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:00`;
  const updatedList = currentList.map(item => {
    if (item.id === naskahId && item.dokumenFinal) {
      return {
        ...item,
        dokumenFinal: {
          ...item.dokumenFinal,
          ...updatedDoc,
        },
        waktuUpdate: waktuStr,
      };
    }
    return item;
  });
  saveStoredNaskahList(updatedList);
  const updatedNaskah = updatedList.find(i => i.id === naskahId);
  return { updatedList, updatedNaskah };
}

export function deleteArsipItem(
  naskahId: string,
  currentList: NaskahDinas[]
): NaskahDinas[] {
  // Reset dokumenFinal and return to NOMOR_DITERBITKAN
  const updatedList = currentList.map(item => {
    if (item.id === naskahId) {
      const { dokumenFinal, ...rest } = item;
      return {
        ...rest,
        status: 'NOMOR_DITERBITKAN' as StatusNaskah,
      };
    }
    return item;
  });
  saveStoredNaskahList(updatedList);
  return updatedList;
}
