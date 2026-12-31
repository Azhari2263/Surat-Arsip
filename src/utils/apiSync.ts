import {
  AppConfig,
  ArsipDigitalRecord,
  DokumenFinal,
  DriveArchiveFile,
  NaskahDinas,
  PegawaiItem,
  ReferensiPedomanData,
  SuratKeluar,
  SuratStatsSummary,
  UserProfile,
  AktivitasNotifikasi,
  PengaturanItemSpreadsheet,
  RiwayatPenghapusanAudit,
} from '../types';
import { isValidSuratRow, normalizeToDMY, normalizeToDMYHMS } from './storage';

export const GOOGLE_APPS_SCRIPT_CODE = `/**
 * @fileoverview Google Apps Script Backend - BPS Provinsi Kalimantan Barat
 * Terintegrasi penuh untuk Sistem Pengelolaan Naskah Dinas, Arsip Digital, & Permintaan Nomor Surat Keluar
 * Unit Kerja: 6100 | Nomor Baru Mulai Dari: 367
 * Spreadsheet ID: 1OPINK5xwi2oFGlZW3GvZi_RuKg18weiDJj53IPDSkXw
 */

const SPREADSHEET_ID = "1OPINK5xwi2oFGlZW3GvZi_RuKg18weiDJj53IPDSkXw";
const SHEET_NAME = "Keluar26";
const SHEET_KELUAR = "Keluar26";
const SHEET_NASKAH = "NaskahDinas";
const SHEET_ARSIP = "ArsipDigital";
const SHEET_USERS = "Pengguna";
const SHEET_CONFIG = "Pengaturan";
const SHEET_LOG = "LogAktivitas";
const SHEET_REFERENSI = "ReferensiPedoman";
const SHEET_PEGAWAI = "Data Pegawai";
const NOMOR_BARU_MULAI_DARI = 367;
const KODE_UNIT = "6100";

/**
 * Mendapatkan referensi Spreadsheet aktif
 */
function getSpreadsheet(customId) {
  const id = customId || SPREADSHEET_ID;
  try {
    return SpreadsheetApp.openById(id);
  } catch (err) {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  }
}

/**
 * Handler Web App GET
 * Melayani permintaan API JSON dan tampilan Index HTML (jika tersedia)
 */
function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || "";
  const targetSsId = (e && e.parameter && e.parameter.spreadsheetId) || SPREADSHEET_ID;
  
  if (action === "getAllData" || action === "getData") {
    const requester = {
      role: String((e && e.parameter && e.parameter.requesterRole) || ""),
      id: String((e && e.parameter && e.parameter.requesterId) || ""),
      username: String((e && e.parameter && e.parameter.requesterUsername) || ""),
      nama: String((e && e.parameter && e.parameter.requesterName) || ""),
      unitKerja: String((e && e.parameter && e.parameter.requesterUnitKerja) || "")
    };
    return ContentService.createTextOutput(JSON.stringify(getAllData(targetSsId, requester)))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (action === "getDataPegawai") {
    const requester = {
      role: String((e && e.parameter && e.parameter.requesterRole) || ""),
      id: String((e && e.parameter && e.parameter.requesterId) || ""),
      username: String((e && e.parameter && e.parameter.requesterUsername) || ""),
      nama: String((e && e.parameter && e.parameter.requesterName) || ""),
      unitKerja: String((e && e.parameter && e.parameter.requesterUnitKerja) || "")
    };
    const ssPeg = getSpreadsheet(targetSsId);
    const reqInfo = resolveAuthoritativeRequester_(ssPeg, requester);
    if (!reqInfo.role) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        pegawaiList: [],
        error: "Akses ditolak: Anda harus login untuk memuat data pegawai."
      })).setMimeType(ContentService.MimeType.JSON);
    }
    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      pegawaiList: getDataPegawaiForRequester_(ssPeg, reqInfo),
      unitKerja: reqInfo.unitKerja
    })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === "getConfig") {
    const reqRoleCfg = String((e && e.parameter && e.parameter.requesterRole) || "").trim().toUpperCase();
    return ContentService.createTextOutput(JSON.stringify(getConfigDataForRequester_(targetSsId, reqRoleCfg)))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (action === "getReferensiPedoman") {
    return ContentService.createTextOutput(JSON.stringify(getReferensiPedoman(targetSsId)))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (action === "getLogs" || action === "getActivityLogs") {
    const reqRoleLog = String((e && e.parameter && e.parameter.requesterRole) || "").trim().toUpperCase();
    if (!isPrivilegedArchiveRole_(reqRoleLog)) {
      return ContentService.createTextOutput(JSON.stringify({ success: false, logs: [], error: "Akses ditolak: Anda tidak memiliki kewenangan melihat log aktivitas sistem." }))
        .setMimeType(ContentService.MimeType.JSON);
    }
    return ContentService.createTextOutput(JSON.stringify(getActivityLogs(targetSsId)))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (action === "getNomorKosong") {
    const bulan = e.parameter.bulan || "Semua";
    return ContentService.createTextOutput(JSON.stringify(getNomorKosong(bulan, targetSsId)))
      .setMimeType(ContentService.MimeType.JSON);
  }
  
  if (action === "getDriveFiles") {
    const reqRoleDrive = String((e && e.parameter && e.parameter.requesterRole) || "").trim().toUpperCase();
    if (!isPrivilegedArchiveRole_(reqRoleDrive)) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        files: [],
        error: "Akses ditolak: Anda tidak memiliki kewenangan mengakses tautan atau daftar berkas Google Drive internal."
      })).setMimeType(ContentService.MimeType.JSON);
    }
    const folderId = (e && e.parameter && e.parameter.rootFolderId) || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S";
    return ContentService.createTextOutput(JSON.stringify(getDriveArchiveFiles(folderId)))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (action === "setupDatabase") {
    const reqRoleSetup = String((e && e.parameter && e.parameter.requesterRole) || "").trim().toUpperCase();
    if (!isAdminRole_(reqRoleSetup)) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: "Akses ditolak: Hanya Administrator yang berwenang melakukan inisialisasi database."
      })).setMimeType(ContentService.MimeType.JSON);
    }
    const res = setupDatabase(targetSsId);
    return ContentService.createTextOutput(JSON.stringify(res))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // Jika diakses langsung via browser tanpa aksi API, coba tampilkan Index jika ada
  try {
    return HtmlService.createHtmlOutputFromFile("Index")
      .setTitle("Permintaan Nomor Surat Keluar - BPS Prov. Kalbar")
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag("viewport", "width=device-width, initial-scale=1.0");
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "ONLINE",
      service: "Sistem Pengelolaan Naskah Dinas & Arsip Digital BPS Prov. Kalbar",
      spreadsheetId: targetSsId,
      unit: KODE_UNIT,
      nomorMulaiDari: NOMOR_BARU_MULAI_DARI,
      waktu: new Date().toISOString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Handler Web App POST
 * Menerima payload JSON aksi dari aplikasi web AI Studio
 */
function doPost(e) {
  try {
    let payload = {};
    if (e && e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    } else if (e && e.parameter) {
      payload = e.parameter;
    }

    const action = payload.action || "";
    const targetSsId = payload.spreadsheetId || SPREADSHEET_ID;
    const reqRole = String(payload.requesterRole || "").trim().toUpperCase();
    const denyRole = function(msg) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: msg || "Akses ditolak: Anda tidak memiliki kewenangan untuk tindakan ini."
      })).setMimeType(ContentService.MimeType.JSON);
    };

    // 0. Sinkronisasi Data Realtime & Baca Data (Mendukung fallback POST jika GET di Vercel terkena CORS/redirect)
    if (action === "getAllData" || action === "getData") {
      const requester = {
        role: String(payload.requesterRole || ""),
        id: String(payload.requesterId || ""),
        username: String(payload.requesterUsername || ""),
        nama: String(payload.requesterName || ""),
        unitKerja: String(payload.requesterUnitKerja || "")
      };
      const res = getAllData(targetSsId, requester);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getDataPegawai") {
      const requester = {
        role: String(payload.requesterRole || ""),
        id: String(payload.requesterId || ""),
        username: String(payload.requesterUsername || ""),
        nama: String(payload.requesterName || ""),
        unitKerja: String(payload.requesterUnitKerja || "")
      };
      const ssPeg = getSpreadsheet(targetSsId);
      const reqInfo = resolveAuthoritativeRequester_(ssPeg, requester);
      if (!reqInfo.role) {
        return denyRole("Akses ditolak: Anda harus login untuk memuat data pegawai.");
      }
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        pegawaiList: getDataPegawaiForRequester_(ssPeg, reqInfo),
        unitKerja: reqInfo.unitKerja
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getConfig") {
      const res = getConfigDataForRequester_(targetSsId, reqRole);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getLogs" || action === "getActivityLogs") {
      if (!isPrivilegedArchiveRole_(reqRole)) {
        return denyRole("Akses ditolak: Anda tidak memiliki kewenangan melihat log aktivitas sistem.");
      }
      const res = getActivityLogs(targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getDriveFiles") {
      if (!isPrivilegedArchiveRole_(reqRole)) {
        return denyRole("Akses ditolak: Anda tidak memiliki kewenangan mengakses tautan atau berkas Google Drive internal.");
      }
      const res = getDriveArchiveFiles(payload.rootFolderId || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S");
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 1. Inisialisasi Database (Admin saja)
    if (action === "setupDatabase") {
      if (!isAdminRole_(reqRole)) {
        return denyRole("Akses ditolak: Hanya Administrator yang berwenang melakukan inisialisasi database.");
      }
      const res = setupDatabase(targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "migrateTimKerja") {
      if (!isAdminRole_(reqRole)) {
        return denyRole("Akses ditolak: Hanya Administrator yang berwenang memperbarui master Tim Kerja.");
      }
      const res = migrateTimKerjaPengguna(targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 2. Surat Keluar (Submit Baru / Update / Hapus)
    const postRequester = {
      role: reqRole,
      id: String(payload.requesterId || ""),
      username: String(payload.requesterUsername || ""),
      nama: String(payload.requesterName || ""),
      unitKerja: String(payload.requesterUnitKerja || "")
    };
    const postSs = getSpreadsheet(targetSsId);
    const authReq = resolveAuthoritativeRequester_(postSs, postRequester);
    const effectiveRole = authReq.role || reqRole;

    if (action === "submitSurat") {
      if (!effectiveRole || effectiveRole === "VIEWER") return denyRole("Akses ditolak: Akun Viewer hanya memiliki akses baca.");
      const suratPayload = payload.data || payload;
      let pegReq = authReq;
      if (isAdminRole_(effectiveRole) || isVerifierRole_(effectiveRole)) {
        const targetTim = resolveCanonicalTimKerjaGas_(suratPayload.timKerja || authReq.unitKerja);
        if (isVerifierRole_(effectiveRole)) {
          let customMap = null;
          try {
            const cfgRes = getConfigData(targetSsId);
            if (cfgRes && cfgRes.config && cfgRes.config.pemetaanVerifikator) {
              customMap = typeof cfgRes.config.pemetaanVerifikator === "string"
                ? JSON.parse(cfgRes.config.pemetaanVerifikator)
                : cfgRes.config.pemetaanVerifikator;
            }
          } catch (e) {}
          const assignedRole = resolveVerifierRoleByUnitGas_(targetTim, customMap);
          const sameOwnTeam = isSameTimKerjaGas_(targetTim, authReq.unitKerja);
          if (assignedRole !== effectiveRole && !sameOwnTeam) {
            return denyRole("Akses ditolak: Verifikator hanya berwenang menerbitkan nomor untuk Tim Kerja yang menjadi tanggung jawabnya.");
          }
        }
        pegReq = {
          role: authReq.role,
          id: authReq.id,
          username: authReq.username,
          nama: authReq.nama,
          unitKerja: targetTim,
          found: authReq.found
        };
      }
      const pegCheck = validatePegawaiForRequester_(postSs, suratPayload.namaPegawai, pegReq);
      if (!pegCheck.ok) {
        return denyRole(pegCheck.error);
      }
      suratPayload.namaPegawai = pegCheck.nama;
      suratPayload.timKerja = resolveCanonicalTimKerjaGas_(pegCheck.timKerja);
      const res = submitSurat(suratPayload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "updateSurat") {
      if (!canManageRegisterRole_(effectiveRole)) {
        return denyRole("Akses ditolak: Hanya Administrator dan Verifikator yang berwenang mengubah data Buku Register.");
      }
      const res = recordSuratKeluar(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "deleteSurat") {
      if (!canManageRegisterRole_(effectiveRole)) {
        return denyRole("Akses ditolak: Hanya Administrator dan Verifikator yang berwenang menghapus data Buku Register.");
      }
      const res = deleteSuratKeluar(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 3. Naskah Dinas (Tambah / Ubah / Hapus)
    if (action === "saveNaskah" || action === "updateNaskah") {
      if (!effectiveRole || effectiveRole === "VIEWER") return denyRole("Akses ditolak: Akun Viewer hanya memiliki akses baca.");
      const naskahPayload = payload.data || payload;
      const isExistingNaskah = isExistingNaskahInSheet_(postSs, naskahPayload);
      if (action === "saveNaskah" && !isExistingNaskah) {
        const pegCheck = validatePegawaiForRequester_(postSs, naskahPayload.namaKonseptor, authReq);
        if (!pegCheck.ok) {
          return denyRole(pegCheck.error);
        }
        naskahPayload.namaKonseptor = pegCheck.nama;
        naskahPayload.unitKerja = isAllPegawaiUnitKerjaGas_(authReq.unitKerja)
          ? resolveCanonicalTimKerjaGas_(pegCheck.timKerja)
          : (authReq.unitKerja || pegCheck.timKerja);
      }
      const res = recordNaskahDinas(naskahPayload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "deleteNaskah") {
      if (!reqRole || reqRole === "VIEWER" || reqRole.indexOf("VERIFIKATOR_") === 0) {
        return denyRole("Akses ditolak: Anda tidak memiliki kewenangan menghapus naskah dinas.");
      }
      const res = deleteNaskahDinas(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 4. Arsip Digital (Ubah / Hapus - Admin & Arsiparis saja)
    if (action === "updateArsip") {
      if (!isPrivilegedArchiveRole_(reqRole)) {
        return denyRole("Akses ditolak: Hanya Administrator dan Arsiparis yang berwenang memperbarui arsip.");
      }
      const res = updateArsipDigital(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "deleteArsip") {
      if (!isPrivilegedArchiveRole_(reqRole)) {
        return denyRole("Akses ditolak: Hanya Administrator dan Arsiparis yang berwenang menghapus arsip.");
      }
      const res = deleteArsipDigital(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 5. Pengguna & Autentikasi (Tambah / Ubah / Hapus - Admin saja)
    if (action === "saveUser" || action === "updateUser") {
      if (!isAdminRole_(reqRole)) {
        return denyRole("Akses ditolak: Hanya Administrator yang berwenang mengelola akun pengguna.");
      }
      const res = recordUser(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "deleteUser") {
      if (!isAdminRole_(reqRole)) {
        return denyRole("Akses ditolak: Hanya Administrator yang berwenang menghapus akun pengguna.");
      }
      const res = deleteUserRecord(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 6. Google Drive Storage Otomatis (Hierarki: Tahun > Tim Kerja > Bulan > Draft / Arsip)
    if (action === "uploadDraftToDrive") {
      if (!reqRole || reqRole === "VIEWER") return denyRole("Akses ditolak: Akun Viewer tidak dapat mengunggah berkas.");
      const res = handleUploadDraftDrive(payload.data || payload);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "archiveFinalToDrive") {
      if (!reqRole || reqRole === "VIEWER") return denyRole("Akses ditolak: Akun Viewer tidak dapat mengunggah arsip.");
      const res = handleArchiveFinalDrive(payload.data || payload);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "uploadReferensiToDrive") {
      if (!isAdminRole_(reqRole)) return denyRole("Akses ditolak: Hanya Administrator yang berwenang mengelola berkas referensi.");
      const res = handleUploadReferensiDrive(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "renameReferensiDriveFile") {
      if (!isAdminRole_(reqRole)) return denyRole("Akses ditolak: Hanya Administrator yang berwenang mengelola berkas referensi.");
      const res = handleRenameReferensiDriveFile(payload.data || payload);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "deleteReferensiDriveFile") {
      if (!isAdminRole_(reqRole)) return denyRole("Akses ditolak: Hanya Administrator yang berwenang menghapus berkas referensi.");
      const res = handleDeleteReferensiDriveFile(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 7. Pengaturan Sistem & Referensi Pedoman Berbasis Database
    if (action === "saveConfig" || action === "updateConfig") {
      if (!isAdminRole_(reqRole)) return denyRole("Akses ditolak: Hanya Administrator yang berwenang mengubah pengaturan sistem.");
      const res = saveConfigData(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getReferensiPedoman") {
      const res = getReferensiPedoman(targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "saveReferensiPedoman") {
      if (!isAdminRole_(reqRole)) return denyRole("Akses ditolak: Hanya Administrator yang berwenang mengubah Referensi & Pedoman.");
      const res = saveReferensiPedoman(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 8. Penghapusan Berkas Google Drive Terintegrasi
    if (action === "deleteDriveFiles") {
      if (!isPrivilegedArchiveRole_(reqRole) && reqRole !== "KONSEPTOR") {
        return denyRole("Akses ditolak: Anda tidak memiliki kewenangan menghapus berkas Google Drive.");
      }
      const res = handleDeleteDriveFiles(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // 9. Pencatatan Log Aktivitas
    if (action === "logActivity") {
      const res = recordActivityLog(payload.data || payload, targetSsId);
      return ContentService.createTextOutput(JSON.stringify(res))
        .setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: "Aksi tidak dikenal: " + action
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Inisialisasi Sheet Keluar26
 */
function initSheet(customSs) {
  const ss = customSs || getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);

  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }

  if (sheet.getLastRow() === 0) {
    const headers = [
      "Nomor Surat Lengkap",
      "Kode Surat",
      "Nomor Urut",
      "Kode Klasifikasi",
      "Perihal",
      "Tujuan",
      "Tanggal Surat",
      "Bulan",
      "Nama Pegawai",
      "Tim Kerja",
      "Waktu Input",
      "Status"                 // L — LENGKAP / KOSONG (internal)
    ];
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setBackground("#1a6b3a")
               .setFontColor("#ffffff")
               .setFontWeight("bold")
               .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 240);
    sheet.setColumnWidth(5, 200);
    sheet.setColumnWidth(6, 200);
  }

  return sheet;
}

/**
 * Daftar Nama Bulan
 */
function getNamaBulan(dateObj) {
  const bulanList = [
    "Januari","Februari","Maret","April","Mei","Juni",
    "Juli","Agustus","September","Oktober","November","Desember"
  ];
  return bulanList[dateObj.getMonth()];
}

/**
 * Ekstraksi tahun 4 digit dari baris register surat (Nomor Surat Lengkap / Tanggal Surat / Waktu Input)
 */
function extractYearFromSuratRow_(nomorSuratLengkap, tanggalSurat, waktuInput) {
  const noStr = String(nomorSuratLengkap || "").trim();
  const noMatch = noStr.match(/\\/(20\\d{2})$/);
  if (noMatch) return parseInt(noMatch[1], 10);

  const candidates = [tanggalSurat, waktuInput];
  for (let i = 0; i < candidates.length; i++) {
    const val = candidates[i];
    if (!val) continue;
    if (val instanceof Date && !isNaN(val.getTime())) {
      return val.getFullYear();
    }
    const str = String(val).trim();
    const dmy = str.match(/^(\\d{1,2})[\\/\\-](\\d{1,2})[\\/\\-](20\\d{2})/);
    if (dmy) return parseInt(dmy[3], 10);
    const ymd = str.match(/^(20\\d{2})[\\/\\-](\\d{1,2})[\\/\\-](\\d{1,2})/);
    if (ymd) return parseInt(ymd[1], 10);
    const yr = str.match(/\\b(20\\d{2})\\b/);
    if (yr) return parseInt(yr[1], 10);
  }
  return null;
}

/**
 * Nomor awal per tahun: 2026 ke bawah tetap NOMOR_BARU_MULAI_DARI (367), mulai 2027 kembali ke 1
 */
function getStartNomorForYear_(year) {
  return Number(year) >= 2027 ? 1 : NOMOR_BARU_MULAI_DARI;
}

/**
 * Helper parsing tahun dari input tanggalSurat (yyyy-MM-dd atau dd/MM/yyyy)
 */
function parseTahunInput_(tanggalSurat, fallbackYear) {
  if (!tanggalSurat) return fallbackYear;
  const str = String(tanggalSurat).trim();
  const ymd = str.match(/^(20\\d{2})[\\/\\-](\\d{1,2})[\\/\\-](\\d{1,2})/);
  if (ymd) return parseInt(ymd[1], 10);
  const dmy = str.match(/^(\\d{1,2})[\\/\\-](\\d{1,2})[\\/\\-](20\\d{2})/);
  if (dmy) return parseInt(dmy[3], 10);
  return fallbackYear;
}

/**
 * Cek Duplikasi Nomor Urut (terpisah per tahun apabila targetYear diberikan)
 */
function isDuplicate(nomorUrut, customSheet, targetYear) {
  const sheet = customSheet || initSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return false;
  const data = sheet.getRange(2, 1, lastRow - 1, 11).getValues();
  return data.some(function(r) {
    if (Number(r[2]) !== Number(nomorUrut)) return false;
    if (targetYear !== undefined && targetYear !== null) {
      const rowYear = extractYearFromSuratRow_(r[0], r[6], r[10]);
      if (rowYear !== null && rowYear !== Number(targetYear)) return false;
      if (rowYear === null && Number(targetYear) >= 2027) return false;
    }
    return true;
  });
}

/**
 * Dapatkan Nomor Urut Baru Berikutnya (terpisah per tahun; Tahun 2027 mulai dari 1)
 */
function getNextNomorBaru(customSheet, targetYear) {
  const sheet = customSheet || initSheet();
  const year = targetYear ? Number(targetYear) : new Date().getFullYear();
  const startFrom = getStartNomorForYear_(year);
  const lastRow = sheet.getLastRow();

  if (lastRow <= 1) return startFrom;

  const data = sheet.getRange(2, 1, lastRow - 1, 11).getValues();
  const nomorList = data
    .filter(function(r) {
      const rowYear = extractYearFromSuratRow_(r[0], r[6], r[10]);
      if (rowYear !== null) return rowYear === year;
      return year < 2027;
    })
    .map(function(r) { return Number(r[2]); })
    .filter(function(n) { return !isNaN(n) && n >= startFrom; });

  if (nomorList.length === 0) return startFrom;

  return Math.max.apply(null, nomorList) + 1;
}

/**
 * Cek Hari Senin
 */
function isHariSenin() {
  const hariIni = new Date().getDay(); 
  return hariIni === 1; // 0 = Minggu, 1 = Senin, dst.
}

/**
 * Cek Orang Pertama Hari Ini
 */
function isOrangPertamaHariIni(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return true;

  const tz = Session.getScriptTimeZone() || "GMT+7";
  const hariIniStr = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy");
  
  // Periksa kolom K (Waktu Input) pada baris-baris sebelumnya
  for (let i = 1; i < data.length; i++) {
    const waktuInput = data[i][10]; // Kolom K adalah indeks ke-10
    const status = data[i][11]; // Kolom L
    if (waktuInput && status !== "KOSONG") {
      const tanggalInputStr = waktuInput instanceof Date ? 
        Utilities.formatDate(waktuInput, tz, "dd/MM/yyyy") : 
        waktuInput.toString().substring(0, 10);
        
      if (tanggalInputStr === hariIniStr) {
        return false; // Sudah ada orang lain yang input hari ini
      }
    }
  }
  return true; // Belum ada input sama sekali hari ini
}

/**
 * Fungsi Pembantu Buat Placeholder atau Pengajuan
 */
function buatPlaceholderAtauPengajuan(nomorUrutAwal, kodeSurat, kodeKlasifikasi, tahun, customSs) {
  const sheet = initSheet(customSs);
  const tz = Session.getScriptTimeZone() || "GMT+7";
  const waktu = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm:ss");
  
  let nomorUrutFinal = nomorUrutAwal;

  if (isHariSenin() && isOrangPertamaHariIni(sheet)) {
    if (!isDuplicate(nomorUrutFinal, sheet)) {
      const nomorSuratKosong = kodeSurat + "-" + nomorUrutFinal + "/" + KODE_UNIT + "/" + kodeKlasifikasi + "/" + tahun;
      sheet.appendRow([
        nomorSuratKosong, kodeSurat, nomorUrutFinal, kodeKlasifikasi,
        "", "", "", "", "", "", waktu, "KOSONG"
      ]);
    }
    nomorUrutFinal = nomorUrutFinal + 1;
  }

  if (isDuplicate(nomorUrutFinal, sheet)) return;

  const nomorSuratAsli = kodeSurat + "-" + nomorUrutFinal + "/" + KODE_UNIT + "/" + kodeKlasifikasi + "/" + tahun;
  sheet.appendRow([
    nomorSuratAsli,
    kodeSurat,
    nomorUrutFinal,
    kodeKlasifikasi,
    "Perihal Surat...",
    "Tujuan...", 
    "", 
    "", 
    "", 
    "", 
    waktu,       
    "TERISI"
  ]);
}

/**
 * Ambil Daftar Nomor Kosong
 */
function getNomorKosong(bulanFilter, customSs) {
  try {
    const sheet = initSheet(customSs ? getSpreadsheet(customSs) : null);
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return [];

    const data = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
    const result = [];

    data.forEach((row, i) => {
      const nomorSuratLengkap = row[0];
      const kode    = row[1];
      const nomorUrutVal = row[2];
      const klasif  = row[3];
      const perihal = row[4];
      const tujuan  = row[5];
      const tgl     = row[6];
      const bulan   = row[7];
      const status  = row[11];

      const isEmpty = status === "KOSONG" || (!perihal && !tujuan && !tgl);
      if (!isEmpty || !nomorUrutVal) return;

      if (bulanFilter && bulanFilter !== "Semua") {
        if (String(bulan || "").toLowerCase() !== String(bulanFilter).toLowerCase()) return;
      }

      let tglKirim = "";
      let tglTampilan = "";
      
      if (tgl) {
        let d = null;
        if (tgl instanceof Date) {
          d = tgl;
        } else {
          const tglStr = String(tgl).trim();
          const dmyMatch = tglStr.match(/^(\\d{1,2})[\\/\\-](\\d{1,2})[\\/\\-](\\d{4})/);
          if (dmyMatch) {
            d = new Date(parseInt(dmyMatch[3], 10), parseInt(dmyMatch[2], 10) - 1, parseInt(dmyMatch[1], 10));
          } else {
            d = new Date(tglStr);
          }
        }
        if (d && !isNaN(d.getTime())) {
          const yyyy = d.getFullYear();
          const mm = String(d.getMonth() + 1).padStart(2, '0');
          const dd = String(d.getDate()).padStart(2, '0');
          tglKirim = yyyy + "-" + mm + "-" + dd;
          tglTampilan = dd + "/" + mm + "/" + yyyy;
        }
      }

      const labelKeterangan = tglTampilan 
        ? ("No: " + nomorUrutVal + " (Tanggal: " + tglTampilan + ")")
        : ("No: " + nomorUrutVal + " (Tanpa Tanggal)");

      result.push({
        nomorUrut:  Number(nomorUrutVal),
        nomorSurat: nomorSuratLengkap || (kode + "-" + nomorUrutVal + "/" + KODE_UNIT + "/" + klasif + "/..."),
        keterangan: labelKeterangan, 
        tanggal:    tglKirim,        
        bulan: bulanFilter,
        rowIndex:   i + 2
      });
    });

    result.sort((a, b) => a.nomorUrut - b.nomorUrut);
    return result;
  } catch (e) {
    console.error("Error: " + e.message);
    return [];
  }
}

/**
 * Helper SHA-256 Salted Hashing di sisi Google Apps Script
 */
function computeSha256Hex_(input) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input || ""), Utilities.Charset.UTF_8);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    const val = bytes[i] < 0 ? bytes[i] + 256 : bytes[i];
    hex += ("0" + val.toString(16)).slice(-2);
  }
  return hex;
}

function hashPasswordGas_(plain, salt) {
  const cleanSalt = String(salt || Utilities.getUuid().replace(/-/g, "").slice(0, 16));
  return "sha256$" + cleanSalt + "$" + computeSha256Hex_(cleanSalt + ":" + String(plain || ""));
}

/**
 * Menetralkan potensi Spreadsheet Formula Injection pada input teks bebas
 */
function sanitizeSheetCell_(val) {
  if (val === null || val === undefined) return "";
  const str = String(val);
  if (/^[=+@]/.test(str) || /^-[A-Za-z(]/.test(str)) {
    return "'" + str;
  }
  return str;
}

/**
 * Helper Mutex / Concurrency Lock berbasis LockService.getScriptLock()
 */
function withScriptLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return {
      success: false,
      busy: true,
      error: "Server sedang memproses permintaan penomoran lain secara bersamaan. Sistem akan menyinkronkan ulang otomatis."
    };
  }
  try {
    return fn();
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}

/**
 * FUNGSI UTAMA: Submit Surat Keluar (Dilindungi LockService anti race condition)
 */
function submitSurat(data, customSs) {
  return withScriptLock_(function() {
    try {
      const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
      const sheet = initSheet(ss);
      const tz = Session.getScriptTimeZone() || "GMT+7";
      const waktuSekarang = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm:ss");

      const tglObj  = new Date();
      let tahun     = parseTahunInput_(data.tanggalSurat, tglObj.getFullYear());
      const namaBulan = getNamaBulan(tglObj);
      const kodeUnitAktif = String(data.kodeUnit || KODE_UNIT || "6100").trim() || "6100";
      const kodeUnitSurat = kodeUnitAktif === "6100" ? "61000" : kodeUnitAktif;
      const enableMonday = data.enableMondayRule !== false;

      const timKerja = data.timKerja === "Lainnya"
        ? (data.timKerjaLainnya || "Lainnya")
        : (data.timKerja || "Tim Umum");

      let nomorUrut;
      let targetRow = null;
      let wasMondayPlaceholderCreated = false;
      let mondayPlaceholderNomor = null;

      // 1. MODE ISI NOMOR KOSONG (Klaim Placeholder dengan Verifikasi Status Atomik + Tahun)
      if (data.isKosongMode && data.nomorUrutKosong) {
        nomorUrut = Number(data.nomorUrutKosong);
        const requestedYear = data.nomorSuratLengkap
          ? extractYearFromSuratRow_(data.nomorSuratLengkap, data.tanggalSurat, "")
          : parseTahunInput_(data.tanggalSurat, null);

        const lastRow = sheet.getLastRow();
        let rowStatus = "";
        if (lastRow > 1) {
          const rows = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
          for (let i = 0; i < rows.length; i++) {
            if (Number(rows[i][2]) !== nomorUrut) continue;
            const rowYear = extractYearFromSuratRow_(rows[i][0], rows[i][6], rows[i][10]);
            if (requestedYear !== null && rowYear !== null && rowYear !== requestedYear) continue;
            targetRow = i + 2;
            rowStatus = String(rows[i][11] || "").trim().toUpperCase();
            if (rowYear !== null) tahun = rowYear;
            break;
          }
          // Fallback bila tidak ditemukan dengan filter tahun
          if (!targetRow) {
            for (let i = 0; i < rows.length; i++) {
              if (Number(rows[i][2]) === nomorUrut) {
                targetRow = i + 2;
                rowStatus = String(rows[i][11] || "").trim().toUpperCase();
                const rowYear = extractYearFromSuratRow_(rows[i][0], rows[i][6], rows[i][10]);
                if (rowYear !== null) tahun = rowYear;
                break;
              }
            }
          }
        }

        if (!targetRow) {
          return {
            success: false,
            conflict: true,
            occupiedNomor: nomorUrut,
            error: "Slot nomor kosong #" + nomorUrut + " tidak ditemukan di database Keluar26."
          };
        }

        if (rowStatus !== "KOSONG") {
          return {
            success: false,
            conflict: true,
            occupiedNomor: nomorUrut,
            error: "Slot nomor kosong #" + nomorUrut + " baru saja diklaim oleh pengguna lain (" + (rowStatus || "TERISI") + ")."
          };
        }

      // 2. MODE BARU (Pengajuan Normal / Aturan Senin + Deteksi Tabrakan Nomor Urut per Tahun)
      } else {
        nomorUrut = getNextNomorBaru(sheet, tahun);

        if (enableMonday && isHariSenin() && isOrangPertamaHariIni(sheet)) {
          if (!isDuplicate(nomorUrut, sheet, tahun)) {
            const nomorSuratKosong = "-" + nomorUrut + "/" + kodeUnitSurat + "//" + tahun;
            sheet.appendRow([
              nomorSuratKosong, "", nomorUrut, "",
              "", "", tglObj, namaBulan, "", "", waktuSekarang, "KOSONG"
            ]);
            wasMondayPlaceholderCreated = true;
            mondayPlaceholderNomor = nomorUrut;
          }
          nomorUrut = nomorUrut + 1;
        }

        while (isDuplicate(nomorUrut, sheet, tahun)) {
          nomorUrut++;
        }

        const expectedNomor = Number(data.expectedNomorUrut || 0);
        if (expectedNomor > 0 && (expectedNomor !== nomorUrut || isDuplicate(expectedNomor, sheet, tahun))) {
          return {
            success: false,
            conflict: true,
            occupiedNomor: expectedNomor,
            serverNextNomor: nomorUrut,
            error: "Nomor urut #" + expectedNomor + " (" + tahun + ") sudah terpakai sesaat sebelum penyimpanan. Nomor tersedia terbaru: #" + nomorUrut + "."
          };
        }
      }

      const kodeKlasif = data.kodeKlasifikasi || "TU.010";
      const expectedNomorForLabel = Number(data.expectedNomorUrut || 0);
      const useProvidedLabel = data.nomorSuratLengkap && (expectedNomorForLabel === 0 || expectedNomorForLabel === nomorUrut || data.isKosongMode);
      const nomorSurat = useProvidedLabel
        ? data.nomorSuratLengkap
        : ((data.kodeSurat || "B") + "-" + nomorUrut + "/" + kodeUnitSurat + "/" + kodeKlasif + "/" + tahun);
      const tglFormatted = Utilities.formatDate(tglObj, tz, "dd/MM/yyyy");
      const waktuInput   = data.waktuInput || waktuSekarang;

      const rowData = [
        nomorSurat,
        data.kodeSurat || "B",
        nomorUrut,
        sanitizeSheetCell_(kodeKlasif),
        sanitizeSheetCell_(data.perihal || ""),
        sanitizeSheetCell_(data.tujuan || ""),
        data.tanggalSurat || tglFormatted,
        data.bulan || namaBulan,
        sanitizeSheetCell_(data.namaPegawai || ""),
        sanitizeSheetCell_(timKerja),
        waktuInput,
        data.status || "LENGKAP"
      ];

      // Cegah duplikasi nomor surat yang sama pada sheet Keluar26
      if (!targetRow && sheet.getLastRow() > 1) {
        const checkVals = sheet.getRange(2, 1, sheet.getLastRow() - 1, 12).getValues();
        for (let ci = 0; ci < checkVals.length; ci++) {
          const exNo = String(checkVals[ci][0] || "").trim();
          const exUrut = Number(checkVals[ci][2]);
          const exYear = extractYearFromSuratRow_(exNo, checkVals[ci][6], checkVals[ci][10]);
          if (exNo === nomorSurat || (exUrut === nomorUrut && exYear === tahun)) {
            targetRow = ci + 2;
            break;
          }
        }
      }

      if (targetRow) {
        sheet.getRange(targetRow, 1, 1, rowData.length).setValues([rowData]);
      } else {
        sheet.appendRow(rowData);
        const newRow = sheet.getLastRow();
        sheet.getRange(newRow, 1, 1, rowData.length)
             .setBackground(newRow % 2 === 0 ? "#f0faf4" : "#ffffff");
      }

      SpreadsheetApp.flush();

      return {
        success:         true,
        nomorUrut:       nomorUrut,
        nomorSurat:      nomorSurat,
        kodeSurat:       data.kodeSurat || "B",
        kodeKlasifikasi: kodeKlasif,
        perihal:         data.perihal || "",
        tujuan:          data.tujuan || "",
        tanggalSurat:    data.tanggalSurat || tglFormatted,
        bulan:           data.bulan || namaBulan,
        namaPegawai:     data.namaPegawai || "",
        timKerja:        timKerja,
        waktuInput:      waktuInput,
        wasMondayPlaceholderCreated: wasMondayPlaceholderCreated,
        mondayPlaceholderNomor: mondayPlaceholderNomor
      };

    } catch (e) {
      return { success: false, error: e.toString() };
    }
  });
}

/**
 * Rekam / Update Surat Keluar (Upsert dengan Lock)
 */
function recordSuratKeluar(data, customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_KELUAR);
    if (!sheet) {
      setupDatabase(customSs);
      sheet = ss.getSheetByName(SHEET_KELUAR);
    }

    const row = [
      data.nomorSuratLengkap || "",
      data.kodeSurat || "B",
      data.nomorUrut || "",
      sanitizeSheetCell_(data.kodeKlasifikasi || ""),
      sanitizeSheetCell_(data.perihal || ""),
      sanitizeSheetCell_(data.tujuan || ""),
      data.tanggalSurat || "",
      data.bulan || "",
      sanitizeSheetCell_(data.namaPegawai || ""),
      sanitizeSheetCell_(data.timKerja || ""),
      data.waktuInput || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "GMT+7", "dd/MM/yyyy HH:mm:ss"),
      data.status || "LENGKAP"
    ];

    const lastRow = sheet.getLastRow();
    let foundRow = -1;
    const targetYear = extractYearFromSuratRow_(data.nomorSuratLengkap, data.tanggalSurat, data.waktuInput);
    if (lastRow > 1) {
      const existingVals = sheet.getRange(2, 1, lastRow - 1, 11).getValues();
      for (let i = 0; i < existingVals.length; i++) {
        if (data.nomorSuratLengkap && String(existingVals[i][0] || "") === String(data.nomorSuratLengkap)) {
          foundRow = i + 2;
          break;
        }
        if (Number(existingVals[i][2]) === Number(data.nomorUrut)) {
          const rowYear = extractYearFromSuratRow_(existingVals[i][0], existingVals[i][6], existingVals[i][10]);
          if (targetYear === null || rowYear === null || rowYear === targetYear) {
            foundRow = i + 2;
            break;
          }
        }
      }
    }

    if (foundRow !== -1) {
      sheet.getRange(foundRow, 1, 1, row.length).setValues([row]);
    } else {
      sheet.appendRow(row);
    }

    SpreadsheetApp.flush();
    return { success: true, nomorSurat: data.nomorSuratLengkap, action: foundRow !== -1 ? "updated" : "inserted" };
  });
}

/**
 * Hapus Surat Keluar dari Sheet Keluar26 (dengan Lock)
 */
function deleteSuratKeluar(data, customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_KELUAR);
    if (!sheet || sheet.getLastRow() <= 1) return { success: false, error: "Sheet kosong" };

    const targetNomorUrut = Number(data.nomorUrut || 0);
    const targetNomorSurat = String(data.nomorSuratLengkap || "");
    const targetYear = extractYearFromSuratRow_(targetNomorSurat, data.tanggalSurat, data.waktuInput);
    const lastRow = sheet.getLastRow();
    const values = sheet.getRange(2, 1, lastRow - 1, 11).getValues();

    for (let i = 0; i < values.length; i++) {
      const noSurat = String(values[i][0]);
      const noUrut = Number(values[i][2]);
      const rowYear = extractYearFromSuratRow_(noSurat, values[i][6], values[i][10]);
      const sameYear = targetYear === null || rowYear === null || rowYear === targetYear;
      if ((targetNomorSurat && noSurat === targetNomorSurat) || (targetNomorUrut > 0 && noUrut === targetNomorUrut && sameYear)) {
        sheet.deleteRow(i + 2);
        SpreadsheetApp.flush();
        return { success: true, deleted: targetNomorSurat || targetNomorUrut };
      }
    }
    return { success: false, error: "Nomor surat tidak ditemukan di database" };
  });
}

/**
 * Inisialisasi Seluruh Lembar Database (Keluar26, NaskahDinas, ArsipDigital)
 */
function setupDatabase(customSs) {
  const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();

  // 1. Sheet Keluar26
  let sheetKeluar = ss.getSheetByName(SHEET_KELUAR);
  if (!sheetKeluar) sheetKeluar = ss.insertSheet(SHEET_KELUAR);
  if (sheetKeluar.getLastRow() === 0) {
    const headersKeluar = [
      "Nomor Surat Lengkap", "Kode Surat", "Nomor Urut", "Kode Klasifikasi",
      "Perihal", "Tujuan", "Tanggal Surat", "Bulan", "Nama Pegawai",
      "Tim Kerja", "Waktu Input", "Status"
    ];
    sheetKeluar.getRange(1, 1, 1, headersKeluar.length).setValues([headersKeluar]);
    sheetKeluar.getRange(1, 1, 1, headersKeluar.length)
      .setBackground("#1a6b3a")
      .setFontColor("#ffffff")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheetKeluar.setFrozenRows(1);
    sheetKeluar.setColumnWidth(1, 260);
    sheetKeluar.setColumnWidth(5, 240);
    sheetKeluar.setColumnWidth(6, 220);
  }

  // 2. Sheet NaskahDinas
  let sheetNaskah = ss.getSheetByName(SHEET_NASKAH);
  if (!sheetNaskah) sheetNaskah = ss.insertSheet(SHEET_NASKAH);
  if (sheetNaskah.getLastRow() === 0) {
    const headersNaskah = [
      "Nomor Registrasi", "Jenis Naskah", "Perihal", "Unit Kerja",
      "Nama Konseptor", "Tanggal Pengajuan", "Verifikator Ditunjuk",
      "Status", "Nomor Surat Dipesan", "Klasifikasi Arsip", "Waktu Update",
      "Detail JSON (Riwayat Versi & Verifikasi)"
    ];
    sheetNaskah.getRange(1, 1, 1, headersNaskah.length).setValues([headersNaskah]);
    sheetNaskah.getRange(1, 1, 1, headersNaskah.length)
      .setBackground("#0f4c82")
      .setFontColor("#ffffff")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheetNaskah.setFrozenRows(1);
    sheetNaskah.setColumnWidth(1, 140);
    sheetNaskah.setColumnWidth(3, 260);
  }

  // 3. Sheet ArsipDigital
  let sheetArsip = ss.getSheetByName(SHEET_ARSIP);
  if (!sheetArsip) sheetArsip = ss.insertSheet(SHEET_ARSIP);
  if (sheetArsip.getLastRow() === 0) {
    const headersArsip = [
      "Nomor Surat Resmi", "Jenis Naskah", "Perihal", "Unit Kerja",
      "Tanggal Penetapan", "Metode Tanda Tangan", "Pejabat Penandatangan",
      "Nama Berkas PDF", "Tingkat Keamanan", "Lokasi Penyimpanan", "Waktu Unggah"
    ];
    sheetArsip.getRange(1, 1, 1, headersArsip.length).setValues([headersArsip]);
    sheetArsip.getRange(1, 1, 1, headersArsip.length)
      .setBackground("#e06c1a")
      .setFontColor("#ffffff")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheetArsip.setFrozenRows(1);
    sheetArsip.setColumnWidth(1, 260);
    sheetArsip.setColumnWidth(3, 260);
  }

  // 4. Sheet Pengguna (Akun Pengguna & Hak Akses)
  let sheetUsers = ss.getSheetByName(SHEET_USERS);
  if (!sheetUsers) sheetUsers = ss.insertSheet(SHEET_USERS);
  if (sheetUsers.getLastRow() === 0) {
    const headersUsers = [
      "ID", "Username", "Password", "NIP", "Nama Lengkap",
      "Jabatan", "Unit Kerja", "Role", "Lingkup Verifikasi",
      "Allowed Tabs", "Status Aktif", "Waktu Update"
    ];
    sheetUsers.getRange(1, 1, 1, headersUsers.length).setValues([headersUsers]);
    sheetUsers.getRange(1, 1, 1, headersUsers.length)
      .setBackground("#3b28cc")
      .setFontColor("#ffffff")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheetUsers.setFrozenRows(1);
    sheetUsers.setColumnWidth(1, 130);
    sheetUsers.setColumnWidth(2, 120);
    sheetUsers.setColumnWidth(5, 200);

    const initialUsers = [
      ["usr-admin-tu", "admin", hashPasswordGas_("bpskalbar61000()", "bps6100-admin"), "197609211999031002", "Administrator Tata Usaha", "Koordinator Tata Usaha Kepala BPS", "Pimpinan & TU Kepala", "ADMIN", "Akses Penuh Pengelolaan & Konfigurasi", "dashboard,pengajuan,verifikasi,arsip,pedoman,penomoran,pengguna", "AKTIF", "Awal"],
      ["usr-arsiparis-1", "arsiparis", hashPasswordGas_("arsiparis61000", "bps6100-arsiparis"), "197905102003122001", "Arsiparis Ahli BPS Kalbar", "Arsiparis Koordinator Tata Kearsipan", "Tata Usaha / Kearsipan", "ARSIPARIS", "Seluruh Tata Kelola Naskah Dinas & Kearsipan", "dashboard,verifikasi,arsip,pedoman,penomoran", "AKTIF", "Awal"],
      ["usr-konseptor-1", "konseptor", hashPasswordGas_("konseptor61000", "bps6100-konseptor"), "", "Dwi Prasetyo, S.Tr.Stat", "Statistisi Ahli Pertama / Konseptor", "Statistik Sosial", "KONSEPTOR", "Penyusunan Draf Naskah Dinas", "dashboard,pengajuan,arsip,pedoman,penomoran", "AKTIF", "Awal"],
      ["usr-verif-yun", "yun", hashPasswordGas_("yun61000", "bps6100-yun"), "198708122010012003", "Yun", "Verifikator SDM & Keuangan", "Sumber Daya Manusia, Hukum dan Organisasi", "VERIFIKATOR_YUN", "Sumber Daya Manusia, Hukum dan Organisasi serta Keuangan dan Barang Milik Negara", "dashboard,verifikasi,arsip,pedoman", "AKTIF", "Awal"],
      ["usr-verif-amanda", "amanda", hashPasswordGas_("amanda61000", "bps6100-amanda"), "199004222014022004", "Amanda", "Verifikator Perencanaan & Neraca", "Neraca dan Analisis Statistik", "VERIFIKATOR_AMANDA", "Perencanaan dan Kerja Sama serta Neraca dan Analisis Statistik", "dashboard,verifikasi,arsip,pedoman", "AKTIF", "Awal"],
      ["usr-verif-rania", "rania", hashPasswordGas_("rania61000", "bps6100-rania"), "199211052015032001", "Rania", "Verifikator Distribusi & Sosial", "Statistik Distribusi dan Jasa", "VERIFIKATOR_RANIA", "Statistik Distribusi dan Jasa serta Statistik Sosial", "dashboard,verifikasi,arsip,pedoman", "AKTIF", "Awal"],
      ["usr-verif-vivi", "vivi", hashPasswordGas_("vivi61000", "bps6100-vivi"), "198906182012012005", "Vivi", "Verifikator Produksi", "Statistik Produksi", "VERIFIKATOR_VIVI", "Statistik Produksi", "dashboard,verifikasi,arsip,pedoman", "AKTIF", "Awal"],
      ["usr-verif-agus", "agus", hashPasswordGas_("agus61000", "bps6100-agus"), "198602142009011004", "Agus", "Verifikator Umum, Diseminasi, Evaluasi & Pengolahan TI", "Pengolahan Data dan Teknologi Informasi", "VERIFIKATOR_AGUS", "Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, Pengolahan Data dan Teknologi Informasi", "dashboard,verifikasi,arsip,pedoman", "AKTIF", "Awal"],
      ["usr-viewer-1", "viewer", hashPasswordGas_("viewer61000", "bps6100-viewer"), "199801012022011001", "Pengamat / Tamu Eksternal", "Auditor / Pengamat Monitoring", "Pengawasan / Tamu", "VIEWER", "Pemantauan Arsip & Register (Read-Only)", "dashboard,arsip,pedoman,penomoran", "AKTIF", "Awal"]
    ];
    sheetUsers.getRange(2, 1, initialUsers.length, initialUsers[0].length).setValues(initialUsers);
  }

  // 5. Sheet Pengaturan (Database Pengaturan & Konfigurasi Aplikasi Terpusat)
  let sheetConfig = ss.getSheetByName(SHEET_CONFIG);
  if (!sheetConfig) sheetConfig = ss.insertSheet(SHEET_CONFIG);
  if (sheetConfig.getLastRow() === 0) {
    const headersConfig = [
      "Kunci", "Nilai", "Kategori", "Deskripsi", "Waktu Update", "Diupdate Oleh"
    ];
    sheetConfig.getRange(1, 1, 1, headersConfig.length).setValues([headersConfig]);
    sheetConfig.getRange(1, 1, 1, headersConfig.length)
      .setBackground("#0d9488")
      .setFontColor("#ffffff")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheetConfig.setFrozenRows(1);
    sheetConfig.setColumnWidth(1, 180);
    sheetConfig.setColumnWidth(2, 320);
    sheetConfig.setColumnWidth(4, 280);

    const now = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "GMT+7", "dd/MM/yyyy HH:mm:ss");
    let activeWebAppUrl = "";
    try {
      activeWebAppUrl = ScriptApp.getService().getUrl() || "";
    } catch (e) {}
    const initialConfigs = [
      ["appsScriptUrl", activeWebAppUrl, "Integrasi API", "URL Web App Google Apps Script untuk sinkronisasi database & Google Drive", now, "Sistem Inisial"],
      ["nomorBaruMulaiDari", "367", "Penomoran", "Nomor urut surat baru mulai dari (Sheet Keluar26)", now, "Sistem Inisial"],
      ["kodeUnit", "6100", "Organisasi", "Kode unit kerja BPS Provinsi Kalimantan Barat", now, "Sistem Inisial"],
      ["whatsappAdmin", "6281253817688", "Bantuan", "Nomor WhatsApp admin layanan persuratan", now, "Sistem Inisial"],
      ["enableMondayRule", "true", "Aturan Penomoran", "Aktifkan aturan slot nomor kosong otomatis hari Senin", now, "Sistem Inisial"],
      ["googleDriveFolderId", "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S", "Penyimpanan Drive", "ID Folder Induk Google Drive untuk penyimpanan draf & arsip digital", now, "Sistem Inisial"],
      ["daftarTimKerja", JSON.stringify([
        "Umum dan Hubungan Masyarakat",
        "Statistik Sosial",
        "Statistik Produksi",
        "Statistik Distribusi dan Jasa",
        "Neraca dan Analisis Statistik",
        "Diseminasi dan Pemberdayaan Statistik",
        "Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik",
        "Pengolahan Data dan Teknologi Informasi",
        "Perencanaan dan Kerja Sama",
        "Keuangan dan Barang Milik Negara",
        "Sumber Daya Manusia, Hukum dan Organisasi"
      ]), "Master Data", "Daftar Tim Kerja resmi BPS Provinsi Kalimantan Barat", now, "Sistem Inisial"],
      ["syncIntervalSeconds", "10", "Sinkronisasi", "Interval sinkronisasi latar belakang otomatis (detik)", now, "Sistem Inisial"]
    ];
    sheetConfig.getRange(2, 1, initialConfigs.length, initialConfigs[0].length).setValues(initialConfigs);
  }

  // 6. Sheet LogAktivitas (Sinkronisasi Multi-Pengguna & Audit Penghapusan)
  let sheetLog = ss.getSheetByName(SHEET_LOG);
  if (!sheetLog) sheetLog = ss.insertSheet(SHEET_LOG);
  if (sheetLog.getLastRow() === 0) {
    const headersLog = [
      "ID", "Waktu", "Aktivitas", "Pengguna", "Role", "Nomor Registrasi", "Nomor Surat", "Keterangan", "Status Drive"
    ];
    sheetLog.getRange(1, 1, 1, headersLog.length).setValues([headersLog]);
    sheetLog.getRange(1, 1, 1, headersLog.length)
      .setBackground("#475569")
      .setFontColor("#ffffff")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheetLog.setFrozenRows(1);
    sheetLog.setColumnWidth(1, 140);
    sheetLog.setColumnWidth(2, 160);
    sheetLog.setColumnWidth(8, 300);
  }

  // 7. Sheet ReferensiPedoman (Template, Dasar Hukum, Standar Format & Anatomi, Klasifikasi Arsip)
  ensureReferensiSheet_(ss);

  return {
    success: true,
    message: "Struktur database (Keluar26, NaskahDinas, ArsipDigital, Pengguna, Pengaturan, LogAktivitas, ReferensiPedoman) berhasil disiapkan!",
    spreadsheetId: ss.getId()
  };
}

/**
 * Mengambil Data Konfigurasi dari Sheet Pengaturan
 */
function getConfigData(customSs) {
  const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_CONFIG);
  if (!sheet) {
    setupDatabase(customSs);
    sheet = ss.getSheetByName(SHEET_CONFIG);
  }

  const result = {
    success: true,
    config: {},
    items: []
  };

  if (!sheet || sheet.getLastRow() <= 1) return result;

  const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getValues();
  data.forEach(function(r) {
    if (r[0] !== null && r[0] !== undefined && String(r[0]).trim() !== "") {
      const k = String(r[0]).trim();
      const v = (r[1] === null || r[1] === undefined) ? "" : String(r[1]).trim();
      result.config[k] = v;
      result.items.push({
        kunci: k,
        nilai: v,
        kategori: String(r[2] || "Umum"),
        deskripsi: String(r[3] || ""),
        waktuUpdate: String(r[4] || ""),
        diupdateOleh: String(r[5] || "")
      });
    }
  });

  return result;
}

/**
 * Menyimpan / Memperbarui Konfigurasi ke Sheet Pengaturan
 */
function saveConfigData(payload, customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_CONFIG);
    if (!sheet) {
      setupDatabase(customSs);
      sheet = ss.getSheetByName(SHEET_CONFIG);
    }

    const rawItems = Array.isArray(payload.items) ? payload.items : (Array.isArray(payload) ? payload : []);
    const tz = Session.getScriptTimeZone() || "GMT+7";
    const now = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm:ss");
    const actor = payload.diupdateOleh || payload.actor || "Administrator";
    const items = [];

    if (rawItems.length > 0) {
      rawItems.forEach(function(it) {
        if (it && String(it.kunci || "").trim()) {
          items.push({
            kunci: String(it.kunci).trim(),
            nilai: (it.nilai === null || it.nilai === undefined) ? "" : String(it.nilai),
            kategori: it.kategori || "Aplikasi",
            deskripsi: it.deskripsi || ""
          });
        }
      });
    } else if (typeof payload === "object") {
      for (const key in payload) {
        if (key !== "action" && key !== "spreadsheetId" && key !== "diupdateOleh" && key !== "actor" && key !== "requesterRole") {
          let valStr = payload[key];
          if (typeof valStr === "object") valStr = JSON.stringify(valStr);
          items.push({
            kunci: String(key).trim(),
            nilai: (valStr === null || valStr === undefined) ? "" : String(valStr),
            kategori: "Aplikasi",
            deskripsi: "Pengaturan " + key,
            waktuUpdate: now,
            diupdateOleh: actor
          });
        }
      }
    }

    if (sheet.getLastRow() <= 1) {
      items.forEach(function(item) {
        const nextRow = sheet.getLastRow() + 1;
        sheet.getRange(nextRow, 1, 1, 6).setValues([[item.kunci, "", item.kategori || "Aplikasi", item.deskripsi || "", now, actor]]);
        sheet.getRange(nextRow, 2).setNumberFormat("@").setValue(String(item.nilai));
      });
      SpreadsheetApp.flush();
      return { success: true, count: items.length, updatedAt: now, updatedBy: actor };
    }

    const lastRow = sheet.getLastRow();
    const existingKeys = sheet.getRange(2, 1, lastRow - 1, 1).getValues().map(function(r) {
      return String(r[0] || "").trim().toLowerCase();
    });

    items.forEach(function(item) {
      const cleanKey = String(item.kunci || "").trim();
      if (!cleanKey) return;
      const idx = existingKeys.indexOf(cleanKey.toLowerCase());
      if (idx !== -1) {
        const rowNum = idx + 2;
        sheet.getRange(rowNum, 2).setNumberFormat("@").setValue(String(item.nilai));
        if (item.kategori) sheet.getRange(rowNum, 3).setValue(item.kategori);
        if (item.deskripsi) sheet.getRange(rowNum, 4).setValue(item.deskripsi);
        sheet.getRange(rowNum, 5).setValue(now);
        sheet.getRange(rowNum, 6).setValue(actor);
      } else {
        const nextRow = sheet.getLastRow() + 1;
        sheet.getRange(nextRow, 1, 1, 6).setValues([[cleanKey, "", item.kategori || "Aplikasi", item.deskripsi || "", now, actor]]);
        sheet.getRange(nextRow, 2).setNumberFormat("@").setValue(String(item.nilai));
        existingKeys.push(cleanKey.toLowerCase());
      }
    });

    SpreadsheetApp.flush();
    return { success: true, count: items.length, updatedAt: now, updatedBy: actor };
  });
}

/**
 * Mencatat Log Aktivitas ke Sheet LogAktivitas
 */
function recordActivityLog(data, customSs) {
  try {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_LOG);
    if (!sheet) {
      setupDatabase(customSs);
      sheet = ss.getSheetByName(SHEET_LOG);
    }

    const aktivitas = String(data.aktivitas || data.tipe || "AKTIVITAS");
    const pengguna = String(data.pengguna || data.aktor || "Sistem");
    const role = String(data.role || data.roleAktor || "-");
    const nomorRegistrasi = String(data.nomorRegistrasi || "-");
    const nomorSurat = String(data.nomorSurat || "-");
    const keterangan = String(data.keterangan || data.pesan || "-");
    const statusDrive = String(data.statusDrive || "-");

    // Cegah duplikasi log identik dalam rentang 10 detik
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      const checkCount = Math.min(5, lastRow - 1);
      const recentRows = sheet.getRange(lastRow - checkCount + 1, 1, checkCount, 8).getValues();
      const nowMs = Date.now();
      for (let i = 0; i < recentRows.length; i++) {
        const prevId = String(recentRows[i][0] || "");
        const prevAkt = String(recentRows[i][2] || "");
        const prevUser = String(recentRows[i][3] || "");
        const prevReg = String(recentRows[i][5] || "");
        const prevKet = String(recentRows[i][7] || "");
        const tsMatch = prevId.match(/log-(\\d+)/);
        const prevMs = tsMatch ? Number(tsMatch[1]) : 0;
        if (prevMs > 0 && nowMs - prevMs < 10000 && prevAkt === aktivitas && prevUser === pengguna && prevReg === nomorRegistrasi && prevKet === keterangan) {
          return { success: true, logId: prevId, deduplicated: true };
        }
      }
    }

    const tz = Session.getScriptTimeZone() || "GMT+7";
    const now = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm:ss");
    const logId = "log-" + Date.now();

    const rowData = [
      logId,
      now,
      aktivitas,
      pengguna,
      role,
      nomorRegistrasi,
      nomorSurat,
      keterangan,
      statusDrive
    ];

    sheet.appendRow(rowData);
    return { success: true, logId: logId };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * Membaca Log Aktivitas Terkini
 */
function getActivityLogs(customSs) {
  const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_LOG);
  const logs = [];
  if (sheet && sheet.getLastRow() > 1) {
    const lStart = Math.max(2, sheet.getLastRow() - 35);
    const lCount = sheet.getLastRow() - lStart + 1;
    const lData = sheet.getRange(lStart, 1, lCount, 9).getValues();
    lData.forEach(function(r, idx) {
      if (r[0] || r[1]) {
        logs.push({
          id: String(r[0] || ("log-" + idx)),
          waktu: String(r[1] || ""),
          aktivitas: String(r[2] || ""),
          pengguna: String(r[3] || ""),
          role: String(r[4] || ""),
          nomorRegistrasi: String(r[5] || ""),
          nomorSurat: String(r[6] || ""),
          keterangan: String(r[7] || ""),
          statusDrive: String(r[8] || "")
        });
      }
    });
    logs.reverse();
  }
  return { success: true, logs: logs };
}

/**
 * Memastikan file berada di dalam hierarki folder induk aplikasi (anti IDOR / hapus file di luar ruang aplikasi)
 */
function isFileInsideRootHierarchy_(file, rootFolderId) {
  if (!file || !rootFolderId) return false;
  const visited = {};
  const queue = [];
  try {
    const parents = file.getParents();
    while (parents.hasNext()) {
      const p = parents.next();
      const pid = p.getId();
      if (pid === rootFolderId) return true;
      if (!visited[pid]) {
        visited[pid] = true;
        queue.push({ folder: p, depth: 1 });
      }
    }
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current || current.depth >= 8) continue;
      const gpIter = current.folder.getParents();
      while (gpIter.hasNext()) {
        const gp = gpIter.next();
        const gpid = gp.getId();
        if (gpid === rootFolderId) return true;
        if (!visited[gpid]) {
          visited[gpid] = true;
          queue.push({ folder: gp, depth: current.depth + 1 });
        }
      }
    }
  } catch (e) {}
  return false;
}

/**
 * Penghapusan Berkas Google Drive Terintegrasi (Terbatas pada Hierarki Folder Aplikasi)
 */
function handleDeleteDriveFiles(data, customSs) {
  try {
    const fileIds = Array.isArray(data.fileIds) ? data.fileIds : (data.fileId ? [data.fileId] : []);
    const nomorRegistrasi = String(data.nomorRegistrasi || "-");
    const nomorSurat = String(data.nomorSurat || "-");
    const perihal = String(data.perihal || "-");
    const actor = String(data.actor || "Pengguna");
    const actorRole = String(data.actorRole || "-");

    const defaultRootId = "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S";
    let configuredRootId = String(data.rootFolderId || "").trim();
    if (!configuredRootId) {
      try {
        const cfg = getConfigData(customSs);
        if (cfg && cfg.config && cfg.config.googleDriveFolderId) {
          configuredRootId = String(cfg.config.googleDriveFolderId).trim();
        }
      } catch (e) {}
    }
    const allowedRootId = configuredRootId || defaultRootId;

    const deletedIds = [];
    const failedIds = [];

    fileIds.forEach(function(rawId) {
      if (!rawId || typeof rawId !== "string") return;
      const cleanId = rawId.trim();
      // Lindungi folder induk dari penghapusan tidak sengaja
      if (cleanId === defaultRootId || cleanId === allowedRootId || cleanId.length < 10) return;

      try {
        const file = DriveApp.getFileById(cleanId);
        const insideAllowed =
          isFileInsideRootHierarchy_(file, allowedRootId) ||
          (allowedRootId !== defaultRootId && isFileInsideRootHierarchy_(file, defaultRootId));
        if (!insideAllowed) {
          failedIds.push({ id: cleanId, error: "Penghapusan ditolak karena file berada di luar folder penyimpanan aplikasi." });
          return;
        }
        file.setTrashed(true);
        deletedIds.push(cleanId);
      } catch (err) {
        failedIds.push({ id: cleanId, error: err.toString() });
      }
    });

    const statusDrive = failedIds.length === 0 ? "BERHASIL" : (deletedIds.length > 0 ? "SEBAGIAN" : "GAGAL");

    // Catat ke sheet LogAktivitas
    recordActivityLog({
      aktivitas: "HAPUS_DOKUMEN_DRIVE",
      pengguna: actor,
      role: actorRole,
      nomorRegistrasi: nomorRegistrasi,
      nomorSurat: nomorSurat,
      keterangan: "Penghapusan berkas terkait: " + perihal + " (Terhapus: " + deletedIds.length + ", Gagal: " + failedIds.length + ")",
      statusDrive: statusDrive
    }, customSs);

    return {
      success: failedIds.length === 0,
      deletedCount: deletedIds.length,
      deletedIds: deletedIds,
      failedIds: failedIds,
      statusDrive: statusDrive
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * Mengambil Seluruh Data dari Spreadsheet
 */
function getDriveArchiveFiles(rootFolderId) {
  try {
    const rootId = rootFolderId || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S";
    const rootFolder = DriveApp.getFolderById(rootId);
    const results = [];

    function scanFolder(folder, pathParts) {
      const folderName = folder.getName();
      const lowerName = String(folderName || "").toLowerCase();
      if (lowerName === "arsip") {
        const files = folder.getFiles();
        while (files.hasNext()) {
          const file = files.next();
          if (file.isTrashed()) continue;
          const fileId = file.getId();
          results.push({
            fileId: fileId,
            fileName: file.getName(),
            fileUrl: "https://drive.google.com/file/d/" + fileId + "/view",
            downloadUrl: "https://drive.google.com/uc?export=download&id=" + fileId,
            mimeType: file.getMimeType(),
            size: file.getSize(),
            tahun: pathParts.find(function(p) { return /^\\d{4}$/.test(p); }) || "",
            timKerja: pathParts.length >= 2 ? pathParts[pathParts.length - 2] : "",
            bulan: pathParts.length >= 1 ? pathParts[pathParts.length - 1] : "",
            subfolder: "Arsip",
            folderPath: pathParts.concat(["Arsip"]).join(" / "),
            updatedAt: file.getLastUpdated() ? file.getLastUpdated().toISOString() : ""
          });
        }
        return;
      }

      const subFolders = folder.getFolders();
      while (subFolders.hasNext()) {
        const sub = subFolders.next();
        const subName = sub.getName();
        scanFolder(sub, pathParts.concat([subName]));
      }
    }

    scanFolder(rootFolder, []);
    return { success: true, files: results };
  } catch (err) {
    return { success: false, files: [], error: err.toString() };
  }
}

function migrateTimKerjaPengguna(customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    const mapping = {
      "tim sdm": "Sumber Daya Manusia, Hukum dan Organisasi",
      "sdm": "Sumber Daya Manusia, Hukum dan Organisasi",
      "sdm dan hukum": "Sumber Daya Manusia, Hukum dan Organisasi",
      "sdm dan keuangan": "Sumber Daya Manusia, Hukum dan Organisasi",
      "tim keuangan": "Keuangan dan Barang Milik Negara",
      "keuangan": "Keuangan dan Barang Milik Negara",
      "tim perencanaan": "Perencanaan dan Kerja Sama",
      "perencanaan": "Perencanaan dan Kerja Sama",
      "tim neraca": "Neraca dan Analisis Statistik",
      "neraca": "Neraca dan Analisis Statistik",
      "neraca wilayah": "Neraca dan Analisis Statistik",
      "tim distribusi": "Statistik Distribusi dan Jasa",
      "distribusi": "Statistik Distribusi dan Jasa",
      "statistik distribusi": "Statistik Distribusi dan Jasa",
      "tim sosial": "Statistik Sosial",
      "sosial": "Statistik Sosial",
      "tim produksi": "Statistik Produksi",
      "produksi": "Statistik Produksi",
      "tim ipds": "Pengolahan Data dan Teknologi Informasi",
      "ipds": "Pengolahan Data dan Teknologi Informasi",
      "ipds dan tim umum": "Pengolahan Data dan Teknologi Informasi",
      "tim umum & humas": "Umum dan Hubungan Masyarakat",
      "tim umum dan humas": "Umum dan Hubungan Masyarakat",
      "tim umum": "Umum dan Hubungan Masyarakat"
    };
    const roleLingkup = {
      "VERIFIKATOR_YUN": "Sumber Daya Manusia, Hukum dan Organisasi serta Keuangan dan Barang Milik Negara",
      "VERIFIKATOR_AMANDA": "Perencanaan dan Kerja Sama serta Neraca dan Analisis Statistik",
      "VERIFIKATOR_RANIA": "Statistik Distribusi dan Jasa serta Statistik Sosial",
      "VERIFIKATOR_VIVI": "Statistik Produksi",
      "VERIFIKATOR_AGUS": "Umum dan Hubungan Masyarakat, Diseminasi dan Pemberdayaan Statistik, Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik, Pengolahan Data dan Teknologi Informasi"
    };
    const daftarTimBaru = [
      "Umum dan Hubungan Masyarakat",
      "Statistik Sosial",
      "Statistik Produksi",
      "Statistik Distribusi dan Jasa",
      "Neraca dan Analisis Statistik",
      "Diseminasi dan Pemberdayaan Statistik",
      "Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik",
      "Pengolahan Data dan Teknologi Informasi",
      "Perencanaan dan Kerja Sama",
      "Keuangan dan Barang Milik Negara",
      "Sumber Daya Manusia, Hukum dan Organisasi"
    ];
    let updatedUsers = 0;
    const sheetUsers = ss.getSheetByName(SHEET_USERS);
    if (sheetUsers && sheetUsers.getLastRow() > 1) {
      const lastRow = sheetUsers.getLastRow();
      const rows = sheetUsers.getRange(2, 1, lastRow - 1, 11).getValues();
      for (let i = 0; i < rows.length; i++) {
        const curUnit = String(rows[i][6] || "").trim();
        const curRole = String(rows[i][7] || "").trim().toUpperCase();
        const mappedUnit = mapping[curUnit.toLowerCase()] || resolveCanonicalTimKerjaGas_(curUnit);
        if (mappedUnit && mappedUnit !== curUnit) {
          sheetUsers.getRange(i + 2, 7).setValue(mappedUnit);
          updatedUsers++;
        }
        if (roleLingkup[curRole] && String(rows[i][8] || "").trim() !== roleLingkup[curRole]) {
          sheetUsers.getRange(i + 2, 9).setValue(roleLingkup[curRole]);
        }
      }
    }
    const sheetCfg = ss.getSheetByName(SHEET_CONFIG);
    if (sheetCfg && sheetCfg.getLastRow() > 1) {
      const lastRow = sheetCfg.getLastRow();
      const keys = sheetCfg.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < keys.length; i++) {
        if (String(keys[i][0] || "").trim() === "daftarTimKerja") {
          sheetCfg.getRange(i + 2, 2).setNumberFormat("@").setValue(JSON.stringify(daftarTimBaru));
        }
      }
    }
    SpreadsheetApp.flush();
    return { success: true, updatedUsers: updatedUsers, daftarTimKerja: daftarTimBaru };
  });
}

function resolveVerifierRoleByUnitGas_(unitKerja, customMapping) {
  if (customMapping && customMapping[unitKerja] && customMapping[unitKerja].role) {
    return String(customMapping[unitKerja].role);
  }
  const normalized = String(unitKerja || "").toLowerCase();
  if (normalized.indexOf("sumber daya manusia") !== -1 || normalized.indexOf("sdm") !== -1 || normalized.indexOf("hukum") !== -1 || normalized.indexOf("keuangan") !== -1 || normalized.indexOf("barang milik negara") !== -1 || normalized.indexOf("bmn") !== -1) {
    return "VERIFIKATOR_YUN";
  }
  if (normalized.indexOf("neraca") !== -1 || normalized.indexOf("rencana") !== -1 || normalized.indexOf("perencanaan") !== -1 || normalized.indexOf("kerja sama") !== -1) {
    return "VERIFIKATOR_AMANDA";
  }
  if (normalized.indexOf("distribusi") !== -1 || normalized.indexOf("sosial") !== -1) {
    return "VERIFIKATOR_RANIA";
  }
  if (normalized.indexOf("produksi") !== -1) {
    return "VERIFIKATOR_VIVI";
  }
  if (
    normalized.indexOf("ipds") !== -1 ||
    normalized.indexOf("umum") !== -1 ||
    normalized.indexOf("humas") !== -1 ||
    normalized.indexOf("hubungan masyarakat") !== -1 ||
    normalized.indexOf("diseminasi") !== -1 ||
    normalized.indexOf("pemberdayaan") !== -1 ||
    normalized.indexOf("evaluasi") !== -1 ||
    normalized.indexOf("penyelenggaraan") !== -1 ||
    normalized.indexOf("penjaminan kualitas") !== -1 ||
    normalized.indexOf("pengolahan data") !== -1 ||
    normalized.indexOf("teknologi informasi") !== -1 ||
    normalized.indexOf("sekretaris") !== -1
  ) {
    return "VERIFIKATOR_AGUS";
  }
  return "ARSIPARIS";
}

function filterNaskahListByRequester_(list, requester, customMapping) {
  if (!requester || !requester.role) return [];
  const reqRole = String(requester.role || "").trim().toUpperCase();
  if (!reqRole) return [];
  if (reqRole === "ADMIN" || reqRole === "ARSIPARIS" || reqRole === "VIEWER") {
    return list;
  }

  const reqId = String(requester.id || "").trim().toLowerCase();
  const reqUser = String(requester.username || "").trim().toLowerCase();
  const reqName = String(requester.nama || "").trim().toLowerCase();

  if (reqRole === "KONSEPTOR") {
    return list.filter(function(item) {
      const kId = String(item.konseptorId || "").trim().toLowerCase();
      const kUser = String(item.konseptorUsername || "").trim().toLowerCase();
      if (kId || kUser) {
        return Boolean((kId && reqId && kId === reqId) || (kUser && reqUser && kUser === reqUser));
      }
      const kName = String(item.namaKonseptor || "").trim().toLowerCase();
      return Boolean(kName && ((reqName && kName === reqName) || (reqUser && kName === reqUser)));
    });
  }

  if (reqRole.indexOf("VERIFIKATOR_") === 0) {
    return list.filter(function(item) {
      const vId = String(item.verifikatorId || "").trim().toLowerCase();
      const vUser = String(item.verifikatorUsername || "").trim().toLowerCase();
      if ((vId && reqId && vId === reqId) || (vUser && reqUser && vUser === reqUser)) {
        return true;
      }
      const assignedRole = String(item.roleVerifikatorDitunjuk || "").trim().toUpperCase();
      if (assignedRole === reqRole) {
        return true;
      }
      if (!assignedRole || assignedRole === "ARSIPARIS") {
        if (resolveVerifierRoleByUnitGas_(item.unitKerja, customMapping) === reqRole) {
          return true;
        }
        const vName = String(item.verifikatorDitunjuk || "").trim().toLowerCase();
        if (vName && reqName && vName === reqName) {
          return true;
        }
      }
      return false;
    });
  }

  return [];
}

function isAdminRole_(role) {
  return String(role || "").trim().toUpperCase() === "ADMIN";
}

function isVerifierRole_(role) {
  return String(role || "").trim().toUpperCase().indexOf("VERIFIKATOR_") === 0;
}

function canManageRegisterRole_(role) {
  return isAdminRole_(role) || isVerifierRole_(role);
}

function isPrivilegedArchiveRole_(role) {
  const upper = String(role || "").trim().toUpperCase();
  return upper === "ADMIN" || upper === "ARSIPARIS";
}

function normalizeTimKerjaGas_(val) {
  return String(val || "").trim().replace(/\\s+/g, " ").toLowerCase();
}

function isAllPegawaiUnitKerjaGas_(val) {
  return normalizeTimKerjaGas_(val) === "konseptor";
}

function extractTimKerjaCoreGas_(val) {
  return normalizeTimKerjaGas_(val)
    .replace(/^tim kerja statistik\\s+/, "")
    .replace(/^tim kerja\\s+/, "")
    .replace(/^tim\\s+/, "")
    .replace(/^statistik\\s+/, "")
    .trim();
}

function resolveCanonicalTimKerjaGas_(val) {
  const raw = String(val || "").trim().replace(/\\s+/g, " ");
  if (!raw) return "";
  const lower = raw.toLowerCase();
  const core = extractTimKerjaCoreGas_(lower);
  const rules = [
    [["sumber daya manusia, hukum dan organisasi", "sumber daya manusia", "sdm dan hukum", "sdm dan keuangan", "tim sdm", "sdm"], "Sumber Daya Manusia, Hukum dan Organisasi"],
    [["keuangan dan barang milik negara", "tim keuangan", "keuangan", "bmn", "barang milik negara"], "Keuangan dan Barang Milik Negara"],
    [["perencanaan dan kerja sama", "tim perencanaan", "perencanaan", "kerja sama"], "Perencanaan dan Kerja Sama"],
    [["neraca dan analisis statistik", "tim neraca", "neraca wilayah", "neraca"], "Neraca dan Analisis Statistik"],
    [["statistik distribusi dan jasa", "statistik distribusi", "tim distribusi", "distribusi"], "Statistik Distribusi dan Jasa"],
    [["statistik sosial", "tim sosial", "sosial"], "Statistik Sosial"],
    [["statistik produksi", "tim produksi", "produksi"], "Statistik Produksi"],
    [["diseminasi dan pemberdayaan statistik", "diseminasi", "pemberdayaan statistik"], "Diseminasi dan Pemberdayaan Statistik"],
    [["evaluasi penyelenggaraan dan penjaminan kualitas statistik", "penjaminan kualitas", "evaluasi penyelenggaraan", "evaluasi"], "Evaluasi Penyelenggaraan dan Penjaminan Kualitas Statistik"],
    [["pengolahan data dan teknologi informasi", "teknologi informasi", "pengolahan data", "ipds dan tim umum", "tim ipds", "ipds"], "Pengolahan Data dan Teknologi Informasi"],
    [["umum dan hubungan masyarakat", "tim umum & humas", "tim umum dan humas", "umum & humas", "hubungan masyarakat", "tim umum", "humas", "umum"], "Umum dan Hubungan Masyarakat"]
  ];
  for (let i = 0; i < rules.length; i++) {
    const aliases = rules[i][0];
    if (aliases.indexOf(lower) !== -1 || aliases.indexOf(core) !== -1) {
      return rules[i][1];
    }
  }
  for (let i = 0; i < rules.length; i++) {
    const aliases = rules[i][0];
    for (let j = 0; j < aliases.length; j++) {
      const a = aliases[j];
      if (a.length >= 3 && (lower.indexOf(a) !== -1 || core.indexOf(a) !== -1)) {
        return rules[i][1];
      }
    }
  }
  return raw;
}

function isSameTimKerjaGas_(a, b) {
  const na = normalizeTimKerjaGas_(a);
  const nb = normalizeTimKerjaGas_(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ca = extractTimKerjaCoreGas_(na);
  const cb = extractTimKerjaCoreGas_(nb);
  if (ca && cb && ca === cb) return true;
  const canonicalA = resolveCanonicalTimKerjaGas_(a).toLowerCase();
  const canonicalB = resolveCanonicalTimKerjaGas_(b).toLowerCase();
  return Boolean(canonicalA && canonicalB && canonicalA === canonicalB);
}

function resolveAuthoritativeRequester_(ss, requester) {
  const req = requester || {};
  const fallback = {
    role: String(req.role || "").trim().toUpperCase(),
    id: String(req.id || "").trim(),
    username: String(req.username || "").trim().toLowerCase(),
    nama: String(req.nama || "").trim(),
    unitKerja: String(req.unitKerja || "").trim(),
    found: false
  };
  if (!ss) return fallback;
  const sheetUsers = ss.getSheetByName(SHEET_USERS);
  if (!sheetUsers || sheetUsers.getLastRow() <= 1) return fallback;
  const rows = sheetUsers.getRange(2, 1, sheetUsers.getLastRow() - 1, 11).getValues();
  for (let i = 0; i < rows.length; i++) {
    const rId = String(rows[i][0] || "").trim();
    const rUser = String(rows[i][1] || "").trim().toLowerCase();
    const idMatch = fallback.id && rId && rId === fallback.id;
    const userMatch = fallback.username && rUser && rUser === fallback.username;
    if (idMatch || userMatch) {
      return {
        role: String(rows[i][7] || fallback.role).trim().toUpperCase(),
        id: rId,
        username: rUser,
        nama: String(rows[i][4] || fallback.nama).trim(),
        unitKerja: resolveCanonicalTimKerjaGas_(rows[i][6] || fallback.unitKerja),
        found: true
      };
    }
  }
  return fallback;
}

function getDataPegawai_(ss) {
  if (!ss) return [];
  const sheet = ss.getSheetByName(SHEET_PEGAWAI);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const lastCol = Math.max(2, sheet.getLastColumn ? sheet.getLastColumn() : 2);
  const allRows = sheet.getRange(1, 1, sheet.getLastRow(), lastCol).getValues();
  if (allRows.length <= 1) return [];
  const headers = allRows[0].map(function(h) { return String(h || "").trim().toLowerCase(); });
  let namaIdx = headers.findIndex(function(h) { return h.indexOf("nama") !== -1; });
  let timIdx = headers.findIndex(function(h) { return h.indexOf("tim") !== -1 || h.indexOf("unit") !== -1; });
  if (namaIdx === -1) namaIdx = 0;
  if (timIdx === -1) timIdx = 1;
  const out = [];
  for (let i = 1; i < allRows.length; i++) {
    const nama = String(allRows[i][namaIdx] || "").trim();
    const timKerja = String(allRows[i][timIdx] || "").trim();
    if (!nama || !timKerja) continue;
    out.push({ nama: nama, timKerja: timKerja });
  }
  return out;
}

function getDataPegawaiForRequester_(ss, reqInfo) {
  const unitKerja = String((reqInfo && reqInfo.unitKerja) || "").trim();
  if (!unitKerja) return [];
  const allowAll = isAllPegawaiUnitKerjaGas_(unitKerja);
  const all = getDataPegawai_(ss);
  const seen = {};
  const out = [];
  for (let i = 0; i < all.length; i++) {
    if (!allowAll && !isSameTimKerjaGas_(all[i].timKerja, unitKerja)) continue;
    const key = all[i].nama.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push({ nama: all[i].nama, timKerja: all[i].timKerja });
  }
  out.sort(function(a, b) { return a.nama.localeCompare(b.nama); });
  return out;
}

function validatePegawaiForRequester_(ss, submittedNama, reqInfo) {
  const cleanNama = String(submittedNama || "").trim();
  if (!cleanNama) {
    return { ok: false, error: "Nama konseptor pegawai wajib dipilih dari daftar Data Pegawai." };
  }
  const unitKerja = String((reqInfo && reqInfo.unitKerja) || "").trim();
  if (!unitKerja) {
    return { ok: false, error: "Tim Kerja akun Anda belum terkonfigurasi. Hubungi Administrator." };
  }
  const all = getDataPegawai_(ss);
  const teamPegawai = getDataPegawaiForRequester_(ss, reqInfo);
  if (teamPegawai.length === 0) {
    return { ok: false, error: "Data pegawai untuk Tim Kerja (" + unitKerja + ") belum tersedia pada sheet Data Pegawai." };
  }
  const lower = cleanNama.toLowerCase();
  const matchedInTeam = teamPegawai.find(function(p) { return p.nama.toLowerCase() === lower; });
  if (matchedInTeam) {
    return { ok: true, nama: matchedInTeam.nama, timKerja: matchedInTeam.timKerja };
  }
  const existsOtherTeam = all.some(function(p) { return p.nama.toLowerCase() === lower; });
  if (existsOtherTeam) {
    return { ok: false, error: "Akses ditolak: Nama pegawai yang dipilih bukan berasal dari Tim Kerja akun Anda (" + unitKerja + ")." };
  }
  return { ok: false, error: "Nama konseptor pegawai tidak terdaftar pada sheet Data Pegawai." };
}

function isExistingNaskahInSheet_(ss, naskah) {
  if (!ss || !naskah) return false;
  const sheet = ss.getSheetByName(SHEET_NASKAH);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  const targetId = String(naskah.id || "").trim();
  const targetReg = String(naskah.nomorRegistrasi || "").trim();
  if (!targetId && !targetReg) return false;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 12).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (targetReg && String(rows[i][0] || "").trim() === targetReg) return true;
    if (targetId && rows[i][11]) {
      try {
        const d = JSON.parse(String(rows[i][11]));
        if (d && String(d.id || "").trim() === targetId) return true;
      } catch (e) {}
    }
  }
  return false;
}

function stripDriveMetadataFromNaskah_(item, stripDraftToo) {
  const copy = {};
  for (const k in item) {
    if (stripDraftToo && (k === "driveDraftFileId" || k === "driveDraftUrl" || k === "driveDraftFolderId" || k === "driveDraftFolderPath")) {
      continue;
    }
    if (k === "driveDraftFolderPath" || k === "driveDraftFolderId") {
      continue;
    }
    copy[k] = item[k];
  }
  if (copy.dokumenFinal && typeof copy.dokumenFinal === "object") {
    const cleanFinal = {};
    for (const fk in copy.dokumenFinal) {
      if (fk === "driveFileId" || fk === "driveUrl" || fk === "driveFolderId" || fk === "driveFolderPath" || fk === "lokasiPenyimpanan" || fk === "dataUrl") {
        continue;
      }
      cleanFinal[fk] = copy.dokumenFinal[fk];
    }
    cleanFinal.lokasiPenyimpanan = "Arsip Digital BPS";
    copy.dokumenFinal = cleanFinal;
  }
  if (stripDraftToo && Array.isArray(copy.riwayatVersi)) {
    copy.riwayatVersi = copy.riwayatVersi.map(function(v) {
      const vc = {};
      for (const vk in v) {
        if (vk === "driveFileId" || vk === "driveUrl" || vk === "dataUrl") continue;
        vc[vk] = v[vk];
      }
      return vc;
    });
  }
  if (stripDraftToo && copy.drafFile && typeof copy.drafFile === "object") {
    const dc = {};
    for (const dk in copy.drafFile) {
      if (dk === "dataUrl") continue;
      dc[dk] = copy.drafFile[dk];
    }
    copy.drafFile = dc;
  }
  return copy;
}

function getConfigDataForRequester_(customSs, reqRole) {
  const full = getConfigData(customSs);
  if (isAdminRole_(reqRole)) {
    return full;
  }
  const safeCfg = {};
  const srcCfg = (full && full.config) || {};
  for (const k in srcCfg) {
    if (k === "appsScriptUrl" || k === "googleDriveFolderId") continue;
    safeCfg[k] = srcCfg[k];
  }
  return {
    success: true,
    config: safeCfg,
    items: []
  };
}

/**
 * Mengambil Seluruh Data dari Database
 */
function getAllData(customSs, requester) {
  const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
  const authReq = resolveAuthoritativeRequester_(ss, requester);
  const reqRole = authReq.role;
  const isAuthenticatedRequester = Boolean(reqRole);
  const isAdmin = isAdminRole_(reqRole);
  const isPrivilegedArchive = isPrivilegedArchiveRole_(reqRole);
  
  // Baca Surat Keluar
  const sheetKeluar = ss.getSheetByName(SHEET_KELUAR);
  const suratList = [];
  if (sheetKeluar && sheetKeluar.getLastRow() > 1) {
    const data = sheetKeluar.getRange(2, 1, sheetKeluar.getLastRow() - 1, 12).getValues();
    data.forEach(function(r, i) {
      const noUrut = Number(r[2]);
      const statusStr = String(r[11] || "LENGKAP");
      const noLengkap = String(r[0] || "");
      // Lewati baris header yang tidak sengaja tersimpan di baris ke-2
      if (isNaN(noUrut) || noUrut <= 0 || statusStr === "Status" || noLengkap === "Nomor Surat Lengkap") {
        return;
      }
      if (r[0] || r[2]) {
        const rowYr = extractYearFromSuratRow_(noLengkap, r[6], r[10]);
        suratList.push({
          id: "surat-" + (rowYr || "x") + "-" + (r[2] || i),
          nomorSuratLengkap: noLengkap,
          kodeSurat: String(r[1] || "B"),
          nomorUrut: noUrut,
          kodeKlasifikasi: String(r[3] || ""),
          perihal: String(r[4] || ""),
          tujuan: String(r[5] || ""),
          tanggalSurat: String(r[6] || ""),
          bulan: String(r[7] || ""),
          namaPegawai: String(r[8] || ""),
          timKerja: String(r[9] || ""),
          waktuInput: String(r[10] || ""),
          status: statusStr
        });
      }
    });
  }

  // Baca Naskah Dinas
  const sheetNaskah = ss.getSheetByName(SHEET_NASKAH);
  const allNaskahList = [];
  const currYear = new Date().getFullYear();
  const regPrefix = "ND-" + currYear + "-";
  let maxRegSeq = 0;

  if (sheetNaskah && sheetNaskah.getLastRow() > 1) {
    const dataN = sheetNaskah.getRange(2, 1, sheetNaskah.getLastRow() - 1, 12).getValues();
    dataN.forEach(function(r, i) {
      if (r[0]) {
        const regNoStr = String(r[0] || "").trim();
        if (regNoStr.indexOf(regPrefix) === 0) {
          const parsedSeq = parseInt(regNoStr.slice(regPrefix.length), 10);
          if (!isNaN(parsedSeq) && parsedSeq > maxRegSeq) {
            maxRegSeq = parsedSeq;
          }
        }
        let details = {};
        try { details = JSON.parse(r[11] || "{}"); } catch (e) {}

        allNaskahList.push({
          id: details.id || ("nd-" + i),
          nomorRegistrasi: regNoStr,
          jenisNaskah: String(r[1] || "Surat Dinas Biasa"),
          perihal: String(r[2] || ""),
          unitKerja: String(r[3] || ""),
          namaKonseptor: String(r[4] || ""),
          konseptorId: details.konseptorId ? String(details.konseptorId) : "",
          konseptorUsername: details.konseptorUsername ? String(details.konseptorUsername) : "",
          tanggalPengajuan: String(r[5] || ""),
          verifikatorDitunjuk: String(r[6] || ""),
          roleVerifikatorDitunjuk: details.roleVerifikatorDitunjuk || "ARSIPARIS",
          verifikatorId: details.verifikatorId ? String(details.verifikatorId) : "",
          verifikatorUsername: details.verifikatorUsername ? String(details.verifikatorUsername) : "",
          status: String(r[7] || "DRAF_DIAJUKAN"),
          nomorSuratDipesan: String(r[8] || ""),
          klasifikasiArsip: String(r[9] || ""),
          waktuUpdate: String(r[10] || ""),
          kodeSurat: details.kodeSurat,
          tanggalSurat: details.tanggalSurat,
          nomorUrutKosongDipilih: details.nomorUrutKosongDipilih,
          tujuan: details.tujuan,
          suratId: details.suratId,
          nomorUrutSurat: details.nomorUrutSurat,
          ringkasanIsi: details.ringkasanIsi,
          alasanPenolakan: details.alasanPenolakan,
          isReopenedByAdmin: details.isReopenedByAdmin,
          drafFile: details.drafFile || { name: "draf.docx", size: 0, type: "docx" },
          riwayatVersi: details.riwayatVersi || [],
          riwayatVerifikasi: details.riwayatVerifikasi || [],
          riwayatAktivitas: details.riwayatAktivitas || [],
          dokumenFinal: details.dokumenFinal,
          driveDraftFileId: details.driveDraftFileId,
          driveDraftUrl: details.driveDraftUrl,
          driveDraftFolderPath: details.driveDraftFolderPath
        });
      }
    });
  }

  let nextSeqStr = String(maxRegSeq + 1);
  while (nextSeqStr.length < 3) nextSeqStr = "0" + nextSeqStr;
  const nextNomorRegistrasi = regPrefix + nextSeqStr;

  // Baca Arsip Digital
  const sheetArsip = ss.getSheetByName(SHEET_ARSIP);
  const arsipList = [];
  if (sheetArsip && sheetArsip.getLastRow() > 1) {
    const dataA = sheetArsip.getRange(2, 1, sheetArsip.getLastRow() - 1, 11).getValues();
    dataA.forEach(function(r) {
      if (r[0] && String(r[0]) !== "Nomor Surat Resmi") {
        arsipList.push({
          nomorSuratResmi: String(r[0] || ""),
          jenisNaskah: String(r[1] || "Surat Dinas Biasa"),
          perihal: String(r[2] || ""),
          unitKerja: String(r[3] || ""),
          tanggalPenetapan: String(r[4] || ""),
          tipeTandaTangan: String(r[5] || "TTE") === "KONVENSIONAL" ? "KONVENSIONAL" : "TTE",
          pejabatPenandatangan: String(r[6] || ""),
          namaFile: String(r[7] || ""),
          tingkatKeamanan: String(r[8] || "Biasa"),
          lokasiPenyimpanan: String(r[9] || ""),
          waktuUnggah: String(r[10] || "")
        });
      }
    });
  }

  // Baca Pengguna dari Sheet Pengguna
  const sheetUsers = ss.getSheetByName(SHEET_USERS);
  const userList = [];
  if (sheetUsers && sheetUsers.getLastRow() > 1) {
    const dataU = sheetUsers.getRange(2, 1, sheetUsers.getLastRow() - 1, 12).getValues();
    dataU.forEach(function(r, i) {
      if (r[0] || r[1]) {
        var rawTabs = String(r[9] || "");
        var tabsArr = rawTabs ? rawTabs.split(",").map(function(s) { return s.trim(); }) : [];
        var userRole = String(r[7] || "VIEWER");
        userList.push({
          id: String(r[0] || "usr-" + i),
          username: String(r[1] || "").toLowerCase(),
          password: String(r[2] || ""),
          nip: userRole === "KONSEPTOR" ? "" : String(r[3] || ""),
          nama: String(r[4] || ""),
          jabatan: String(r[5] || ""),
          unitKerja: resolveCanonicalTimKerjaGas_(r[6] || ""),
          role: userRole,
          lingkupVerifikasi: String(r[8] || ""),
          allowedTabs: tabsArr,
          statusAktif: String(r[10] || "AKTIF").toUpperCase() !== "NONAKTIF" && String(r[10] || "true").toLowerCase() !== "false"
        });
      }
    });
  }

  // Baca Pengaturan dari Sheet Pengaturan
  const configRes = getConfigData(customSs);

  let customPemetaan = null;
  if (configRes && configRes.config && configRes.config.pemetaanVerifikator) {
    try {
      customPemetaan = typeof configRes.config.pemetaanVerifikator === "string"
        ? JSON.parse(configRes.config.pemetaanVerifikator)
        : configRes.config.pemetaanVerifikator;
    } catch (e) {}
  }

  const rawNaskahList = filterNaskahListByRequester_(allNaskahList, authReq, customPemetaan);
  const naskahList = isPrivilegedArchive
    ? rawNaskahList
    : rawNaskahList.map(function(item) {
        return stripDriveMetadataFromNaskah_(item, reqRole === "VIEWER");
      });

  // Baca Log Aktivitas terkini hanya untuk Admin & Arsiparis (role biasa hanya menerima log non-internal)
  let filteredLogs = [];
  if (isAuthenticatedRequester && reqRole !== "VIEWER") {
    const logRes = getActivityLogs(customSs);
    filteredLogs = isPrivilegedArchive
      ? logRes.logs
      : logRes.logs.filter(function(l) {
          const akt = String(l.aktivitas || "").toUpperCase();
          return akt !== "PENGATURAN_UPDATE" && akt !== "HAPUS_DOKUMEN_DRIVE" && akt !== "HAPUS_REFERENSI_DRIVE" && akt !== "UNGGAH_REFERENSI_DRIVE";
        });
  }

  // Pindai berkas Arsip pada Google Drive HANYA untuk ADMIN & ARSIPARIS (cegah kebocoran tautan Drive ke role biasa)
  let driveFiles = [];
  if (isPrivilegedArchive) {
    try {
      const folderId = (configRes && configRes.config && configRes.config.googleDriveFolderId) || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S";
      const driveRes = getDriveArchiveFiles(folderId);
      if (driveRes && driveRes.success && Array.isArray(driveRes.files)) {
        driveFiles = driveRes.files;
      }
    } catch (e) {}

    // Kaitkan driveFileId & driveUrl langsung ke arsipList hanya bagi role berwenang
    if (driveFiles.length > 0 && arsipList.length > 0) {
      arsipList.forEach(function(item) {
        var targetName = String(item.namaFile || "").toLowerCase();
        var targetNo = String(item.nomorSuratResmi || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        for (var d = 0; d < driveFiles.length; d++) {
          var df = driveFiles[d];
          var dfName = String(df.fileName || "").toLowerCase();
          var dfNorm = dfName.replace(/[^a-z0-9]/g, "");
          if ((targetName && dfName === targetName) || (targetNo && targetNo.length >= 6 && dfNorm.indexOf(targetNo) !== -1)) {
            item.driveFileId = df.fileId;
            item.driveUrl = df.fileUrl;
            item.driveFolderPath = df.folderPath;
            break;
          }
        }
      });
    }
  }

  // Saring arsipList sesuai kewenangan role & hapus tautan/lokasi internal bagi role biasa
  let scopedArsipList = arsipList;
  if (!isPrivilegedArchive && isAuthenticatedRequester) {
    if (reqRole === "KONSEPTOR" || reqRole.indexOf("VERIFIKATOR_") === 0) {
      const allowedNomor = {};
      const allowedReg = {};
      rawNaskahList.forEach(function(n) {
        if (n.nomorSuratDipesan) allowedNomor[String(n.nomorSuratDipesan).trim().toLowerCase()] = true;
        if (n.dokumenFinal && n.dokumenFinal.nomorSuratResmi) {
          allowedNomor[String(n.dokumenFinal.nomorSuratResmi).trim().toLowerCase()] = true;
        }
        if (n.nomorRegistrasi) allowedReg[String(n.nomorRegistrasi).trim().toLowerCase()] = true;
      });
      scopedArsipList = arsipList.filter(function(a) {
        const noKey = String(a.nomorSuratResmi || "").trim().toLowerCase();
        const regKey = String(a.nomorRegistrasi || "").trim().toLowerCase();
        return Boolean((noKey && allowedNomor[noKey]) || (regKey && allowedReg[regKey]));
      });
    }
    scopedArsipList = scopedArsipList.map(function(a) {
      return {
        nomorSuratResmi: a.nomorSuratResmi,
        jenisNaskah: a.jenisNaskah,
        perihal: a.perihal,
        unitKerja: a.unitKerja,
        tanggalPenetapan: a.tanggalPenetapan,
        tipeTandaTangan: a.tipeTandaTangan,
        pejabatPenandatangan: a.pejabatPenandatangan,
        namaFile: a.namaFile,
        tingkatKeamanan: a.tingkatKeamanan,
        lokasiPenyimpanan: "Arsip Digital BPS",
        waktuUnggah: a.waktuUnggah
      };
    });
  }

  // Saring userList agar hash kata sandi & NIP pegawai lain tidak dikirim ke user non-Admin yang sudah login
  const safeUserList = (isAuthenticatedRequester && !isAdmin)
    ? userList.map(function(u) {
        return {
          id: u.id,
          username: u.username,
          nip: "",
          nama: u.nama,
          jabatan: u.jabatan,
          unitKerja: u.unitKerja,
          role: u.role,
          lingkupVerifikasi: u.lingkupVerifikasi,
          allowedTabs: u.allowedTabs,
          statusAktif: u.statusAktif
        };
      })
    : userList;

  // Saring configData agar URL internal Apps Script & ID folder Google Drive tidak dikirim ke role biasa
  const safeConfigData = {};
  const srcConfigObj = (configRes && configRes.config) || {};
  for (const ck in srcConfigObj) {
    if (!isAdmin && (ck === "appsScriptUrl" || ck === "googleDriveFolderId")) {
      continue;
    }
    safeConfigData[ck] = srcConfigObj[ck];
  }

  // Baca Referensi & Pedoman dari Sheet Khusus ReferensiPedoman
  const referensiData = getReferensiDataFromSheet_(ss, configRes && configRes.config);

  // Saring Buku Register berdasarkan role:
  // - Admin & Verifikator: seluruh data dari semua Tim Kerja
  // - Konseptor: hanya data milik akun Konseptor yang sedang login
  let scopedSuratList = suratList;
  if (!isAuthenticatedRequester) {
    scopedSuratList = [];
  } else if (reqRole === "KONSEPTOR") {
    const allowedNo = {};
    const allowedUrut = {};
    rawNaskahList.forEach(function(n) {
      if (n.nomorSuratDipesan) allowedNo[String(n.nomorSuratDipesan).trim().toLowerCase()] = true;
      if (n.dokumenFinal && n.dokumenFinal.nomorSuratResmi) {
        allowedNo[String(n.dokumenFinal.nomorSuratResmi).trim().toLowerCase()] = true;
      }
      if (n.nomorUrutSurat) allowedUrut[String(n.nomorUrutSurat).trim()] = true;
    });
    const reqNameLower = String(authReq.nama || "").trim().toLowerCase();
    const reqUserLower = String(authReq.username || "").trim().toLowerCase();
    scopedSuratList = suratList.filter(function(s) {
      const noKey = String(s.nomorSuratLengkap || "").trim().toLowerCase();
      const urutKey = String(s.nomorUrut || "").trim();
      const pegKey = String(s.namaPegawai || "").trim().toLowerCase();
      if (noKey && allowedNo[noKey]) return true;
      if (urutKey && allowedUrut[urutKey] && String(s.status || "").toUpperCase() !== "KOSONG") return true;
      if (pegKey && ((reqNameLower && pegKey === reqNameLower) || (reqUserLower && pegKey === reqUserLower))) {
        return true;
      }
      return false;
    });
  }

  // Ambil Data Pegawai yang SUDAH disaring sesuai Tim Kerja akun yang sedang login
  const pegawaiList = isAuthenticatedRequester ? getDataPegawaiForRequester_(ss, authReq) : [];

  // Ringkasan statistik agregat keseluruhan (tanpa detail/identitas surat pengguna lain)
  // agar bagian Statistik Nomor tetap menampilkan rekap keseluruhan bagi semua role
  const suratStatsSummary = isAuthenticatedRequester
    ? computeSuratStatsSummaryGas_(suratList, configRes && configRes.config)
    : null;

  return {
    success: true,
    suratList: isAuthenticatedRequester ? scopedSuratList : [],
    suratStatsSummary: suratStatsSummary,
    naskahList: isAuthenticatedRequester ? naskahList : [],
    nextNomorRegistrasi: isAuthenticatedRequester ? nextNomorRegistrasi : "",
    arsipList: isAuthenticatedRequester ? scopedArsipList : [],
    driveFiles: isPrivilegedArchive ? driveFiles : [],
    pegawaiList: pegawaiList,
    userList: safeUserList,
    configData: safeConfigData,
    configItems: isAdmin ? configRes.items : [],
    referensiData: referensiData,
    activityLogs: filteredLogs
  };
}

function computeSuratStatsSummaryGas_(allSurat, configObj) {
  const list = Array.isArray(allSurat) ? allSurat : [];
  const currYear = new Date().getFullYear();
  const baseMulai = (configObj && Number(configObj.nomorBaruMulaiDari) > 0)
    ? Number(configObj.nomorBaruMulaiDari)
    : NOMOR_BARU_MULAI_DARI;
  const startNomor = currYear >= 2027 ? 1 : baseMulai;

  let terisi = 0;
  let kosong = 0;
  let maxCurrYear = 0;
  let maxAnyYear = 0;
  const byTim = {};
  const byKode = { B: 0, K: 0, R: 0 };
  const byBulan = {};

  list.forEach(function(item) {
    const st = String(item.status || "LENGKAP").trim().toUpperCase();
    const noUrut = Number(item.nomorUrut || 0);
    if (noUrut > maxAnyYear) maxAnyYear = noUrut;
    const yr = extractYearFromSuratRow_(item.nomorSuratLengkap, item.tanggalSurat, item.waktuInput);
    if (yr === currYear && noUrut > maxCurrYear) maxCurrYear = noUrut;

    if (st === "KOSONG") {
      kosong++;
    } else {
      terisi++;
      const tim = String(item.timKerja || "").trim();
      if (tim) {
        const canon = resolveCanonicalTimKerjaGas_(tim);
        byTim[canon] = (byTim[canon] || 0) + 1;
      }
    }

    const kd = String(item.kodeSurat || "").trim().toUpperCase();
    if (kd === "B" || kd === "K" || kd === "R") {
      byKode[kd]++;
    }

    const bln = String(item.bulan || "").trim();
    if (bln) {
      byBulan[bln] = (byBulan[bln] || 0) + 1;
    }
  });

  const hasCurrYear = maxCurrYear > 0;
  const terakhir = hasCurrYear ? maxCurrYear : (currYear >= 2027 ? 0 : Math.max(maxAnyYear, baseMulai - 1));
  const nextNomor = hasCurrYear ? maxCurrYear + 1 : startNomor;

  return {
    total: list.length,
    terisi: terisi,
    kosong: kosong,
    terakhir: terakhir,
    nextNomor: nextNomor,
    byTim: byTim,
    byKode: byKode,
    byBulan: byBulan
  };
}

/**
 * Rekam / Update Naskah Dinas
 */
function sanitizeFileObjForCell(obj) {
  if (!obj || typeof obj !== "object") return obj;
  const copy = {};
  for (const k in obj) {
    if (k === "dataUrl" && typeof obj[k] === "string" && obj[k].length > 4000) {
      continue;
    }
    copy[k] = obj[k];
  }
  return copy;
}

function recordNaskahDinas(naskah, customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_NASKAH);
    if (!sheet) {
      setupDatabase(customSs);
      sheet = ss.getSheetByName(SHEET_NASKAH);
    }

    const sanitizedVersi = Array.isArray(naskah.riwayatVersi)
      ? naskah.riwayatVersi.map(sanitizeFileObjForCell)
      : [];

    const detailsJSON = JSON.stringify({
      id: naskah.id,
      konseptorId: naskah.konseptorId || "",
      konseptorUsername: naskah.konseptorUsername || "",
      verifikatorId: naskah.verifikatorId || "",
      verifikatorUsername: naskah.verifikatorUsername || "",
      roleVerifikatorDitunjuk: naskah.roleVerifikatorDitunjuk,
      kodeSurat: naskah.kodeSurat,
      tanggalSurat: naskah.tanggalSurat,
      nomorUrutKosongDipilih: naskah.nomorUrutKosongDipilih,
      tujuan: naskah.tujuan,
      suratId: naskah.suratId,
      nomorUrutSurat: naskah.nomorUrutSurat,
      ringkasanIsi: naskah.ringkasanIsi,
      alasanPenolakan: naskah.alasanPenolakan,
      isReopenedByAdmin: naskah.isReopenedByAdmin,
      drafFile: sanitizeFileObjForCell(naskah.drafFile),
      riwayatVersi: sanitizedVersi,
      riwayatVerifikasi: naskah.riwayatVerifikasi,
      riwayatAktivitas: Array.isArray(naskah.riwayatAktivitas) ? naskah.riwayatAktivitas : [],
      dokumenFinal: sanitizeFileObjForCell(naskah.dokumenFinal),
      driveDraftFileId: naskah.driveDraftFileId,
      driveDraftUrl: naskah.driveDraftUrl,
      driveDraftFolderPath: naskah.driveDraftFolderPath
    });

    let assignedNomor = String(naskah.nomorRegistrasi || "");
    const rowData = [
      assignedNomor,
      sanitizeSheetCell_(naskah.jenisNaskah || ""),
      sanitizeSheetCell_(naskah.perihal || ""),
      sanitizeSheetCell_(naskah.unitKerja || ""),
      sanitizeSheetCell_(naskah.namaKonseptor || ""),
      naskah.tanggalPengajuan || "",
      sanitizeSheetCell_(naskah.verifikatorDitunjuk || ""),
      naskah.status || "DRAF_DIAJUKAN",
      naskah.nomorSuratDipesan || "",
      sanitizeSheetCell_(naskah.klasifikasiArsip || ""),
      naskah.waktuUpdate || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "GMT+7", "dd/MM/yyyy HH:mm:ss"),
      detailsJSON
    ];

    const lastRow = sheet.getLastRow();
    let foundRow = -1;
    let regConflict = false;
    let maxSeqInSheet = 0;
    const currYear = new Date().getFullYear();
    const regPrefix = "ND-" + currYear + "-";

    if (lastRow > 1) {
      const existingRows = sheet.getRange(2, 1, lastRow - 1, 12).getValues();
      for (let i = 0; i < existingRows.length; i++) {
        const rowReg = String(existingRows[i][0] || "").trim();
        if (rowReg.indexOf(regPrefix) === 0) {
          const parsedSeq = parseInt(rowReg.slice(regPrefix.length), 10);
          if (!isNaN(parsedSeq) && parsedSeq > maxSeqInSheet) {
            maxSeqInSheet = parsedSeq;
          }
        }
        let existingDetails = {};
        try { existingDetails = JSON.parse(existingRows[i][11] || "{}"); } catch (e) {}
        if (naskah.id && existingDetails.id && String(existingDetails.id) === String(naskah.id)) {
          foundRow = i + 2;
          break;
        }
        if (rowReg === assignedNomor) {
          if (naskah.id && existingDetails.id && String(existingDetails.id) !== String(naskah.id)) {
            regConflict = true;
          } else {
            foundRow = i + 2;
          }
        }
      }
    }

    if (foundRow === -1 && regConflict) {
      let nextSeqStr = String(maxSeqInSheet + 1);
      while (nextSeqStr.length < 3) nextSeqStr = "0" + nextSeqStr;
      assignedNomor = regPrefix + nextSeqStr;
      rowData[0] = assignedNomor;
    }

    if (foundRow !== -1) {
      sheet.getRange(foundRow, 1, 1, rowData.length).setValues([rowData]);
    } else {
      sheet.appendRow(rowData);
    }

    if ((naskah.status === "FINAL_DIARSIPKAN" || naskah.status === "SELESAI_ARSIP") && naskah.dokumenFinal) {
      recordArsipDigital(naskah, customSs);
    }

    SpreadsheetApp.flush();
    return {
      success: true,
      nomorRegistrasi: assignedNomor,
      reassigned: assignedNomor !== String(naskah.nomorRegistrasi || "")
    };
  });
}

/**
 * Hapus Naskah Dinas dari Sheet NaskahDinas
 */
function deleteNaskahDinas(data, customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_NASKAH);
    if (!sheet || sheet.getLastRow() <= 1) return { success: false, error: "Sheet kosong" };

    const targetReg = String(data.nomorRegistrasi || "").trim();
    const targetId = String(data.id || "").trim();
    const lastRow = sheet.getLastRow();
    const values = sheet.getRange(2, 1, lastRow - 1, 12).getValues();

    for (let i = 0; i < values.length; i++) {
      const rowReg = String(values[i][0] || "").trim();
      let details = {};
      try { details = JSON.parse(values[i][11] || "{}"); } catch (e) {}
      const rowId = String(details.id || "").trim();

      if ((targetId && rowId && rowId === targetId) || (targetReg && rowReg === targetReg)) {
        sheet.deleteRow(i + 2);
        SpreadsheetApp.flush();
        return { success: true, deleted: targetReg || targetId };
      }
    }
    return { success: false, error: "Nomor registrasi draf tidak ditemukan" };
  });
}

/**
 * Rekam Dokumen Final ke Sheet ArsipDigital
 */
function recordArsipDigital(naskah, customSs) {
  const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_ARSIP);
  if (!sheet) {
    setupDatabase(customSs);
    sheet = ss.getSheetByName(SHEET_ARSIP);
  }

  const doc = naskah.dokumenFinal;
  const row = [
    doc.nomorSuratResmi || "",
    sanitizeSheetCell_(naskah.jenisNaskah || ""),
    sanitizeSheetCell_(naskah.perihal || ""),
    sanitizeSheetCell_(naskah.unitKerja || ""),
    doc.tanggalPenetapan || "",
    doc.tipeTandaTangan || "TTE",
    sanitizeSheetCell_(doc.pejabatPenandatangan || ""),
    sanitizeSheetCell_(doc.namaFile || ""),
    doc.tingkatKeamanan || "Biasa",
    sanitizeSheetCell_(doc.lokasiPenyimpanan || ""),
    doc.waktuUnggah || Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "GMT+7", "dd/MM/yyyy HH:mm:ss")
  ];

  const lastRow = sheet.getLastRow();
  let foundRow = -1;
  if (lastRow > 1) {
    const vals = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < vals.length; i++) {
      if (String(vals[i][0]) === String(doc.nomorSuratResmi)) {
        foundRow = i + 2;
        break;
      }
    }
  }

  if (foundRow !== -1) {
    sheet.getRange(foundRow, 1, 1, row.length).setValues([row]);
  } else {
    sheet.appendRow(row);
  }
}

/**
 * Update Metadata Arsip Digital (dengan Lock anti race condition)
 */
function updateArsipDigital(data, customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_ARSIP);
    if (!sheet || sheet.getLastRow() <= 1) return { success: false, error: "Sheet kosong" };

    const targetNo = String(data.nomorSuratResmi || "");
    const lastRow = sheet.getLastRow();
    const vals = sheet.getRange(2, 1, lastRow - 1, 1).getValues();

    for (let i = 0; i < vals.length; i++) {
      if (String(vals[i][0]) === targetNo) {
        const rowIdx = i + 2;
        if (data.tanggalPenetapan) sheet.getRange(rowIdx, 5).setValue(data.tanggalPenetapan);
        if (data.tipeTandaTangan) sheet.getRange(rowIdx, 6).setValue(sanitizeSheetCell_(data.tipeTandaTangan));
        if (data.pejabatPenandatangan) sheet.getRange(rowIdx, 7).setValue(sanitizeSheetCell_(data.pejabatPenandatangan));
        if (data.tingkatKeamanan) sheet.getRange(rowIdx, 9).setValue(sanitizeSheetCell_(data.tingkatKeamanan));
        if (data.lokasiPenyimpanan) sheet.getRange(rowIdx, 10).setValue(sanitizeSheetCell_(data.lokasiPenyimpanan));
        SpreadsheetApp.flush();
        return { success: true, updated: targetNo };
      }
    }
    return { success: false, error: "Arsip tidak ditemukan" };
  });
}

/**
 * Hapus Arsip Digital dari Sheet ArsipDigital (dengan Lock anti race condition)
 */
function deleteArsipDigital(data, customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_ARSIP);
    if (!sheet || sheet.getLastRow() <= 1) return { success: false, error: "Sheet kosong" };

    const targetNo = String(data.nomorSuratResmi || "");
    const lastRow = sheet.getLastRow();
    const vals = sheet.getRange(2, 1, lastRow - 1, 1).getValues();

    for (let i = 0; i < vals.length; i++) {
      if (String(vals[i][0]) === targetNo) {
        sheet.deleteRow(i + 2);
        SpreadsheetApp.flush();
        return { success: true, deleted: targetNo };
      }
    }
    return { success: false, error: "Arsip tidak ditemukan di database" };
  });
}

/**
 * Rekam / Update Pengguna di Sheet Pengguna
 */
function recordUser(user, customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_USERS);
    if (!sheet) {
      setupDatabase(customSs);
      sheet = ss.getSheetByName(SHEET_USERS);
    }

    const userId = user.id || ("usr-" + Utilities.getUuid().slice(0, 8));
    const userRole = String(user.role || "VIEWER");
    const safeNip = userRole === "KONSEPTOR" ? "" : String(user.nip || "");
    const tabsStr = Array.isArray(user.allowedTabs) ? user.allowedTabs.join(",") : (user.allowedTabs || "");
    const statusStr = user.statusAktif !== false ? "AKTIF" : "NONAKTIF";

    const rowData = [
      userId,
      String(user.username || "").trim().toLowerCase(),
      String(user.password || ""),
      safeNip,
      sanitizeSheetCell_(user.nama || ""),
      sanitizeSheetCell_(user.jabatan || ""),
      sanitizeSheetCell_(user.unitKerja || ""),
      userRole,
      sanitizeSheetCell_(user.lingkupVerifikasi || ""),
      tabsStr,
      statusStr,
      Utilities.formatDate(new Date(), Session.getScriptTimeZone() || "GMT+7", "dd/MM/yyyy HH:mm:ss")
    ];

    const lastRow = sheet.getLastRow();
    let foundRow = -1;
    if (lastRow > 1) {
      const vals = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
      for (let i = 0; i < vals.length; i++) {
        const rowId = String(vals[i][0]);
        const rowUsername = String(vals[i][1]).toLowerCase();
        if ((userId && rowId === userId) || (user.username && rowUsername === String(user.username).trim().toLowerCase())) {
          foundRow = i + 2;
          break;
        }
      }
    }

    if (foundRow !== -1) {
      sheet.getRange(foundRow, 1, 1, rowData.length).setValues([rowData]);
    } else {
      sheet.appendRow(rowData);
    }

    SpreadsheetApp.flush();
    return { success: true, username: user.username, action: foundRow !== -1 ? "updated" : "inserted" };
  });
}

/**
 * Hapus Pengguna dari Sheet Pengguna (dengan Lock anti race condition)
 */
function deleteUserRecord(data, customSs) {
  return withScriptLock_(function() {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_USERS);
    if (!sheet || sheet.getLastRow() <= 1) return { success: false, error: "Sheet Pengguna kosong" };

    const targetId = String(data.id || "");
    const targetUsername = String(data.username || "").toLowerCase();
    const lastRow = sheet.getLastRow();
    const vals = sheet.getRange(2, 1, lastRow - 1, 2).getValues();

    for (let i = 0; i < vals.length; i++) {
      const rowId = String(vals[i][0]);
      const rowUsername = String(vals[i][1]).toLowerCase();
      if ((targetId && rowId === targetId) || (targetUsername && rowUsername === targetUsername)) {
        sheet.deleteRow(i + 2);
        SpreadsheetApp.flush();
        return { success: true, deleted: targetUsername || targetId };
      }
    }
    return { success: false, error: "Pengguna tidak ditemukan di sheet Pengguna" };
  });
}

/**
 * ══════════════════════════════════════════════════════════════════
 * GOOGLE DRIVE HIERARCHICAL STORAGE AUTOMATION
 * Folder Induk: 1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S
 * └── {Tahun} (cth: 2026)
 *     └── {Tim Kerja} (cth: Tim Sosial)
 *         └── {Bulan} (cth: 11 - November)
 *             ├── Draft
 *             └── Arsip
 * ══════════════════════════════════════════════════════════════════
 */
function getOrCreateDriveFolder(parentFolder, name) {
  const folders = parentFolder.getFoldersByName(name);
  while (folders.hasNext()) {
    const folder = folders.next();
    if (!folder.isTrashed()) {
      return folder;
    }
  }
  return parentFolder.createFolder(name);
}

function resolveDriveTargetFolder(rootFolderId, tahun, timKerja, bulan, subfolderName) {
  const root = DriveApp.getFolderById(rootFolderId || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S");
  const fTahun = getOrCreateDriveFolder(root, String(tahun));
  const fTim = getOrCreateDriveFolder(fTahun, String(timKerja));
  const fBulan = getOrCreateDriveFolder(fTim, String(bulan));
  const fTarget = getOrCreateDriveFolder(fBulan, String(subfolderName));
  return fTarget;
}

function handleUploadDraftDrive(data) {
  try {
    const rootId = data.rootFolderId || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S";
    const tahun = data.tahun || String(new Date().getFullYear());
    const timKerja = data.timKerja || "Tim Umum";
    const bulan = data.bulan || "01 - Januari";
    const fileName = data.fileName || ("DRAF_" + data.nomorRegistrasi + ".docx");
    const targetFolder = resolveDriveTargetFolder(rootId, tahun, timKerja, bulan, "Draft");

    let existingFile = null;
    if (data.existingFileId) {
      try {
        const cand = DriveApp.getFileById(data.existingFileId);
        if (isFileInsideRootHierarchy_(cand, rootId)) {
          existingFile = cand;
        }
      } catch(e) {}
    }
    if (!existingFile) {
      const files = targetFolder.getFilesByName(fileName);
      if (files.hasNext()) {
        existingFile = files.next();
      }
    }

    let file;
    let actionTaken = "created";

    if (data.fileDataUrl && data.fileDataUrl.indexOf("base64,") !== -1) {
      const base64Data = data.fileDataUrl.split("base64,")[1];
      const decodedBytes = Utilities.base64Decode(base64Data);
      const blob = Utilities.newBlob(decodedBytes, data.mimeType || "application/vnd.openxmlformats-officedocument.wordprocessingml.document", fileName);
      if (existingFile) {
        existingFile.setTrashed(true);
        actionTaken = "updated";
      }
      file = targetFolder.createFile(blob);
    } else if (existingFile) {
      file = existingFile;
      actionTaken = "updated";
    } else {
      file = targetFolder.createFile(fileName, "Draf Naskah Dinas BPS Kalbar (" + data.nomorRegistrasi + ")", data.mimeType || MimeType.PLAIN_TEXT);
    }

    const draftFileId = file.getId();
    return {
      success: true,
      fileId: draftFileId,
      fileUrl: "https://drive.google.com/file/d/" + draftFileId + "/view",
      downloadUrl: "https://drive.google.com/uc?export=download&id=" + draftFileId,
      folderId: targetFolder.getId(),
      folderUrl: targetFolder.getUrl(),
      actionTaken: actionTaken
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function handleArchiveFinalDrive(data) {
  try {
    const rootId = data.rootFolderId || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S";
    const tahun = data.tahun || String(new Date().getFullYear());
    const timKerja = data.timKerja || "Tim Umum";
    const bulan = data.bulan || "01 - Januari";
    const fileName = data.fileName || (data.nomorSuratResmi + ".pdf");
    const targetFolder = resolveDriveTargetFolder(rootId, tahun, timKerja, bulan, "Arsip");

    // Bersihkan draft lama di folder Draft untuk mencegah duplikasi
    if (data.draftFileId) {
      try {
        const oldDraft = DriveApp.getFileById(data.draftFileId);
        if (isFileInsideRootHierarchy_(oldDraft, rootId)) {
          oldDraft.setTrashed(true);
        }
      } catch(e) {}
    }

    // Ganti berkas arsip lama jika bernama sama agar tidak duplikat
    const existingArchives = targetFolder.getFilesByName(fileName);
    while (existingArchives.hasNext()) {
      try {
        existingArchives.next().setTrashed(true);
      } catch(e) {}
    }

    let file;
    if (data.fileDataUrl && data.fileDataUrl.indexOf("base64,") !== -1) {
      const base64Data = data.fileDataUrl.split("base64,")[1];
      const decodedBytes = Utilities.base64Decode(base64Data);
      const blob = Utilities.newBlob(decodedBytes, data.mimeType || "application/pdf", fileName);
      file = targetFolder.createFile(blob);
    } else {
      file = targetFolder.createFile(fileName, "Arsip Dokumen Final BPS Kalbar (" + data.nomorSuratResmi + ")", "application/pdf");
    }

    const finalFileId = file.getId();
    return {
      success: true,
      fileId: finalFileId,
      fileUrl: "https://drive.google.com/file/d/" + finalFileId + "/view",
      downloadUrl: "https://drive.google.com/uc?export=download&id=" + finalFileId,
      folderId: targetFolder.getId(),
      folderUrl: targetFolder.getUrl(),
      actionTaken: "moved"
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * ══════════════════════════════════════════════════════════════════
 * PENGELOLAAN FILE REFERENSI & PEDOMAN DI GOOGLE DRIVE
 * Folder Induk:
 * ├── Template (untuk Template Naskah Dinas)
 * └── Pedoman & Peraturan (untuk Dasar Hukum & Peraturan)
 * ══════════════════════════════════════════════════════════════════
 */
function resolveReferensiFolderName_(category, folderHint) {
  const cat = String(category || "").trim().toLowerCase();
  if (cat === "template") return "Template";
  if (cat === "hukum") return "Pedoman & Peraturan";
  const hint = String(folderHint || "").trim();
  if (hint === "Template" || hint === "Pedoman & Peraturan") return hint;
  return "";
}

function resolveReferensiMimeTypeGas_(fileName, providedMime) {
  const cleanMime = String(providedMime || "").trim();
  if (cleanMime && cleanMime !== "application/octet-stream") {
    return cleanMime;
  }
  const lower = String(fileName || "").trim().toLowerCase();
  if (lower.slice(-4) === ".pdf") return "application/pdf";
  if (lower.slice(-5) === ".docx") {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (lower.slice(-4) === ".doc") return "application/msword";
  return cleanMime || "application/octet-stream";
}

function sanitizeReferensiFileName_(name) {
  const clean = String(name || "")
    .replace(/[\\/\\\\?%*:|"<>]/g, " ")
    .replace(/\\s+/g, " ")
    .trim();
  return clean || "Dokumen_Referensi";
}

function isFileInsideFolder_(file, targetFolderId) {
  if (!file || !targetFolderId) return false;
  const parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === targetFolderId) {
      return true;
    }
  }
  return false;
}

function handleUploadReferensiDrive(data, customSs) {
  return withScriptLock_(function() {
    try {
      const folderName = resolveReferensiFolderName_(data.category, data.folderName);
      if (!folderName) {
        return { success: false, error: "Kategori folder Referensi & Pedoman tidak valid." };
      }

      if (!data.fileDataUrl || String(data.fileDataUrl).indexOf("base64,") === -1) {
        return { success: false, error: "Data file base64 tidak valid untuk diunggah ke Google Drive." };
      }

      const rootId = String(data.rootFolderId || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S").trim();
      const rootFolder = DriveApp.getFolderById(rootId);
      const targetFolder = getOrCreateDriveFolder(rootFolder, folderName);
      const cleanFileName = sanitizeReferensiFileName_(data.fileName || data.judul);
      const resolvedMime = resolveReferensiMimeTypeGas_(cleanFileName, data.mimeType);

      // 1. Decode dan unggah file terbaru TERLEBIH DAHULU sebelum menghapus file lama
      const base64Data = String(data.fileDataUrl).split("base64,")[1];
      const decodedBytes = Utilities.base64Decode(base64Data);
      const blob = Utilities.newBlob(
        decodedBytes,
        resolvedMime,
        cleanFileName
      );
      const newFile = targetFolder.createFile(blob);
      const newFileId = newFile.getId();

      // 2. Setelah file baru dipastikan tersimpan, hapus file lama yang digantikan (hanya di folder terkait)
      const prevId = String(data.previousFileId || "").trim();
      if (prevId && prevId !== rootId && prevId !== newFileId && prevId.length >= 10) {
        try {
          const oldFile = DriveApp.getFileById(prevId);
          if (isFileInsideFolder_(oldFile, targetFolder.getId())) {
            oldFile.setTrashed(true);
          }
        } catch (e) {}
      }

      // 3. Cegah duplikasi nama file yang sama di dalam folder target
      const duplicates = targetFolder.getFilesByName(cleanFileName);
      while (duplicates.hasNext()) {
        const dup = duplicates.next();
        if (dup.getId() !== newFileId) {
          try {
            dup.setTrashed(true);
          } catch (e) {}
        }
      }

      recordActivityLog({
        aktivitas: "UNGGAH_REFERENSI_DRIVE",
        pengguna: data.actor || "Administrator",
        role: data.actorRole || "ADMIN",
        nomorRegistrasi: folderName,
        nomorSurat: cleanFileName,
        keterangan: "Mengunggah/memperbarui file " + folderName + ": " + cleanFileName,
        statusDrive: "BERHASIL"
      }, data.spreadsheetId || customSs);

      return {
        success: true,
        fileId: newFileId,
        fileUrl: "https://drive.google.com/file/d/" + newFileId + "/view",
        downloadUrl: "https://drive.google.com/uc?export=download&id=" + newFileId,
        folderId: targetFolder.getId(),
        folderUrl: targetFolder.getUrl(),
        folderName: folderName,
        fileName: newFile.getName(),
        mimeType: newFile.getMimeType(),
        size: newFile.getSize()
      };
    } catch (err) {
      return { success: false, error: err.toString() };
    }
  });
}

function handleRenameReferensiDriveFile(data) {
  return withScriptLock_(function() {
    try {
      const folderName = resolveReferensiFolderName_(data.category, data.folderName);
      if (!folderName) {
        return { success: false, error: "Kategori folder Referensi & Pedoman tidak valid." };
      }

      const rootId = String(data.rootFolderId || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S").trim();
      const fileId = String(data.fileId || "").trim();
      if (!fileId || fileId === rootId || fileId.length < 10) {
        return { success: false, error: "ID file Google Drive tidak valid." };
      }

      const rootFolder = DriveApp.getFolderById(rootId);
      const targetFolder = getOrCreateDriveFolder(rootFolder, folderName);
      const file = DriveApp.getFileById(fileId);
      if (!isFileInsideFolder_(file, targetFolder.getId())) {
        return { success: false, error: "File tidak berada dalam folder " + folderName + "." };
      }

      const cleanNewName = sanitizeReferensiFileName_(data.newFileName);
      file.setName(cleanNewName);

      // Pastikan tidak ada duplikasi nama di folder target
      const duplicates = targetFolder.getFilesByName(cleanNewName);
      while (duplicates.hasNext()) {
        const dup = duplicates.next();
        if (dup.getId() !== file.getId()) {
          try {
            dup.setTrashed(true);
          } catch (e) {}
        }
      }

      return {
        success: true,
        fileId: file.getId(),
        fileName: file.getName(),
        fileUrl: "https://drive.google.com/file/d/" + file.getId() + "/view",
        downloadUrl: "https://drive.google.com/uc?export=download&id=" + file.getId()
      };
    } catch (err) {
      return { success: false, error: err.toString() };
    }
  });
}

function handleDeleteReferensiDriveFile(data, customSs) {
  return withScriptLock_(function() {
    try {
      const folderName = resolveReferensiFolderName_(data.category, data.folderName);
      if (!folderName) {
        return { success: false, error: "Kategori folder Referensi & Pedoman tidak valid." };
      }

      const rootId = String(data.rootFolderId || "1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S").trim();
      const fileId = String(data.fileId || "").trim();
      if (!fileId || fileId === rootId || fileId.length < 10) {
        return { success: true, deleted: false };
      }

      const rootFolder = DriveApp.getFolderById(rootId);
      const folders = rootFolder.getFoldersByName(folderName);
      let targetFolder = null;
      while (folders.hasNext()) {
        const cand = folders.next();
        if (!cand.isTrashed()) {
          targetFolder = cand;
          break;
        }
      }
      if (!targetFolder) {
        return { success: true, deleted: false, alreadyMissing: true };
      }

      let file;
      try {
        file = DriveApp.getFileById(fileId);
      } catch (notFoundErr) {
        return { success: true, deleted: false, alreadyMissing: true };
      }

      if (file.isTrashed()) {
        return { success: true, deleted: false, alreadyTrashed: true };
      }

      if (!isFileInsideFolder_(file, targetFolder.getId())) {
        return {
          success: false,
          error: "Penghapusan ditolak karena file tidak berada dalam folder " + folderName + "."
        };
      }

      const deletedName = file.getName();
      file.setTrashed(true);

      recordActivityLog({
        aktivitas: "HAPUS_REFERENSI_DRIVE",
        pengguna: data.actor || "Administrator",
        role: data.actorRole || "ADMIN",
        nomorRegistrasi: folderName,
        nomorSurat: deletedName,
        keterangan: "Menghapus file " + folderName + ": " + (data.judul || deletedName),
        statusDrive: "BERHASIL"
      }, data.spreadsheetId || customSs);

      return { success: true, deleted: true, fileId: fileId };
    } catch (err) {
      return { success: false, error: err.toString() };
    }
  });
}

/**
 * ══════════════════════════════════════════════════════════════════
 * SHEET KHUSUS DATABASE REFERENSI & PEDOMAN (ReferensiPedoman)
 * Kolom:
 * A: ID Data | B: Bagian | C: Judul / Nama Referensi | D: Kategori / Jenis
 * E: Nomor / Kode | F: Tahun / Format | G: Deskripsi | H: Nama File
 * I: ID File Google Drive | J: Tautan File Google Drive
 * K: Tanggal Dibuat | L: Tanggal Diperbarui | M: Metadata JSON
 * ══════════════════════════════════════════════════════════════════
 */
function ensureReferensiSheet_(ss) {
  let sheet = ss.getSheetByName(SHEET_REFERENSI);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_REFERENSI);
  }
  if (sheet.getLastRow() === 0) {
    const headers = [
      "ID Data",
      "Bagian",
      "Judul / Nama Referensi",
      "Kategori / Jenis",
      "Nomor / Kode",
      "Tahun / Format",
      "Deskripsi",
      "Nama File",
      "ID File Google Drive",
      "Tautan File Google Drive",
      "Tanggal Dibuat",
      "Tanggal Diperbarui",
      "Metadata JSON"
    ];
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setBackground("#0f4c82")
      .setFontColor("#ffffff")
      .setFontWeight("bold")
      .setHorizontalAlignment("center");
    sheet.setFrozenRows(1);
    sheet.setColumnWidth(1, 160);
    sheet.setColumnWidth(2, 110);
    sheet.setColumnWidth(3, 280);
    sheet.setColumnWidth(4, 160);
    sheet.setColumnWidth(7, 300);
    sheet.setColumnWidth(8, 220);
    sheet.setColumnWidth(9, 200);
    sheet.setColumnWidth(10, 260);
  }
  return sheet;
}

function buildReferensiSheetRows_(data, existingCreatedMap, nowStr) {
  const rows = [];
  const seenIds = {};

  function pushUniqueRow(idVal, rowArr) {
    const cleanId = String(idVal || "").trim();
    if (!cleanId || seenIds[cleanId]) return;
    seenIds[cleanId] = true;
    rows.push(rowArr);
  }

  const templates = Array.isArray(data && data.templates) ? data.templates : [];
  templates.forEach(function(tpl, idx) {
    const id = String((tpl && tpl.id) || ("tpl-" + (idx + 1))).trim();
    const createdAt = existingCreatedMap[id] || String((tpl && tpl.createdAt) || nowStr);
    const updatedAt = String((tpl && tpl.updatedAt) || nowStr);
    const meta = {
      ukuran: String((tpl && tpl.ukuran) || "-"),
      mimeType: (tpl && tpl.mimeType) ? String(tpl.mimeType) : "",
      downloadUrl: (tpl && tpl.downloadUrl) ? String(tpl.downloadUrl) : "",
      driveFolderPath: (tpl && tpl.driveFolderPath) ? String(tpl.driveFolderPath) : "",
      struktur: Array.isArray(tpl && tpl.struktur) ? tpl.struktur : [],
      keterangan: String((tpl && tpl.keterangan) || ""),
      diperbarui: String((tpl && tpl.diperbarui) || new Date().getFullYear()),
      createdAt: createdAt,
      updatedAt: updatedAt
    };
    pushUniqueRow(id, [
      id,
      "TEMPLATE",
      String((tpl && tpl.judul) || "Template Naskah"),
      String((tpl && tpl.jenis) || "Surat Dinas Biasa"),
      "-",
      String((tpl && tpl.format) || "DOCX"),
      String((tpl && tpl.deskripsi) || ""),
      String((tpl && tpl.namaFile) || ""),
      String((tpl && tpl.driveFileId) || ""),
      String((tpl && tpl.driveUrl) || ""),
      createdAt,
      updatedAt,
      JSON.stringify(meta)
    ]);
  });

  const hukumList = Array.isArray(data && data.hukumList) ? data.hukumList : [];
  hukumList.forEach(function(h, idx) {
    const id = String((h && h.id) || ("pedoman-" + (idx + 1))).trim();
    const createdAt = existingCreatedMap[id] || String((h && h.createdAt) || nowStr);
    const updatedAt = String((h && h.updatedAt) || nowStr);
    const meta = {
      ukuran: (h && h.ukuran) ? String(h.ukuran) : "",
      mimeType: (h && h.mimeType) ? String(h.mimeType) : "",
      downloadUrl: (h && h.downloadUrl) ? String(h.downloadUrl) : "",
      driveFolderPath: (h && h.driveFolderPath) ? String(h.driveFolderPath) : "",
      linkDownload: (h && h.linkDownload) ? String(h.linkDownload) : "",
      diperbarui: (h && h.diperbarui) ? String(h.diperbarui) : "",
      createdAt: createdAt,
      updatedAt: updatedAt
    };
    pushUniqueRow(id, [
      id,
      "HUKUM",
      String((h && h.judul) || "Peraturan Naskah Dinas"),
      String((h && h.kategori) || "Peraturan BPS"),
      String((h && h.nomor) || "-"),
      String((h && h.tahun) || ""),
      String((h && h.deskripsi) || ""),
      String((h && h.namaFile) || ""),
      String((h && h.driveFileId) || ""),
      String((h && h.driveUrl) || ""),
      createdAt,
      updatedAt,
      JSON.stringify(meta)
    ]);
  });

  const fmt = (data && data.standarFormat && typeof data.standarFormat === "object") ? data.standarFormat : null;
  if (fmt) {
    const fmtId = "standar-format-utama";
    const fmtCreated = existingCreatedMap[fmtId] || nowStr;
    const fmtUpdated = String((data && data.updatedAt) || nowStr);
    const fmtMeta = {
      kertas: String(fmt.kertas || ""),
      kertasDeskripsi: String(fmt.kertasDeskripsi || ""),
      margin: fmt.margin || {},
      font: fmt.font || {},
      nomorUnitBps: String(fmt.nomorUnitBps || "6100"),
      kodeSifatSurat: Array.isArray(fmt.kodeSifatSurat) ? fmt.kodeSifatSurat : [],
      updatedBy: String((data && data.updatedBy) || "Administrator")
    };
    pushUniqueRow(fmtId, [
      fmtId,
      "FORMAT",
      String(fmt.judul || "Standar Format Pengetikan & Anatomi Naskah Dinas BPS"),
      "Standar Format",
      String(fmt.nomorUnitBps || "6100"),
      String(fmt.kertas || "A4"),
      String(fmt.dasarPeraturan || ""),
      "",
      "",
      "",
      fmtCreated,
      fmtUpdated,
      JSON.stringify(fmtMeta)
    ]);

    const anatomiList = Array.isArray(fmt.anatomi) ? fmt.anatomi : [];
    anatomiList.forEach(function(ana, idx) {
      const id = String((ana && ana.id) || ("anatomi-" + (idx + 1))).trim();
      const createdAt = existingCreatedMap[id] || String((ana && ana.createdAt) || nowStr);
      const updatedAt = String((ana && ana.updatedAt) || nowStr);
      pushUniqueRow(id, [
        id,
        "ANATOMI",
        String((ana && ana.judul) || ""),
        "Anatomi Naskah",
        String((ana && ana.warna) || "blue"),
        "-",
        String((ana && ana.isi) || ""),
        "",
        "",
        "",
        createdAt,
        updatedAt,
        JSON.stringify({
          warna: String((ana && ana.warna) || "blue"),
          createdAt: createdAt,
          updatedAt: updatedAt
        })
      ]);
    });
  }

  const klasList = Array.isArray(data && data.klasifikasiList) ? data.klasifikasiList : [];
  klasList.forEach(function(k, idx) {
    const id = String((k && k.id) || ("klas-" + (idx + 1))).trim();
    const createdAt = existingCreatedMap[id] || String((k && k.createdAt) || nowStr);
    const updatedAt = String((k && k.updatedAt) || nowStr);
    pushUniqueRow(id, [
      id,
      "KLASIFIKASI",
      String((k && k.nama) || ""),
      String((k && k.kategori) || "Umum"),
      String((k && k.kode) || ""),
      "-",
      String((k && k.nama) || ""),
      "",
      "",
      "",
      createdAt,
      updatedAt,
      JSON.stringify({
        createdAt: createdAt,
        updatedAt: updatedAt
      })
    ]);
  });

  return rows;
}

function writeReferensiRowsToSheet_(sheet, rows) {
  const existingLastRow = sheet.getLastRow();
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, 13).setValues(rows);
  }
  const desiredLastRow = rows.length + 1;
  if (existingLastRow > desiredLastRow) {
    sheet.deleteRows(desiredLastRow + 1, existingLastRow - desiredLastRow);
  }
  SpreadsheetApp.flush();
}

function parseLegacyReferensiFromConfig_(configObj) {
  if (!configObj || typeof configObj !== "object") return null;
  const legacy = {};
  let hasLegacy = false;
  if (configObj.referensiTemplates) {
    try {
      const t = typeof configObj.referensiTemplates === "string"
        ? JSON.parse(configObj.referensiTemplates)
        : configObj.referensiTemplates;
      if (Array.isArray(t)) {
        legacy.templates = t;
        hasLegacy = true;
      }
    } catch (e) {}
  }
  if (configObj.referensiHukum) {
    try {
      const h = typeof configObj.referensiHukum === "string"
        ? JSON.parse(configObj.referensiHukum)
        : configObj.referensiHukum;
      if (Array.isArray(h)) {
        legacy.hukumList = h;
        hasLegacy = true;
      }
    } catch (e) {}
  }
  if (configObj.referensiFormat) {
    try {
      const f = typeof configObj.referensiFormat === "string"
        ? JSON.parse(configObj.referensiFormat)
        : configObj.referensiFormat;
      if (f && typeof f === "object") {
        legacy.standarFormat = f;
        hasLegacy = true;
      }
    } catch (e) {}
  }
  if (configObj.referensiKlasifikasi) {
    try {
      const k = typeof configObj.referensiKlasifikasi === "string"
        ? JSON.parse(configObj.referensiKlasifikasi)
        : configObj.referensiKlasifikasi;
      if (Array.isArray(k)) {
        legacy.klasifikasiList = k;
        hasLegacy = true;
      }
    } catch (e) {}
  }
  return hasLegacy ? legacy : null;
}

function getReferensiDataFromSheet_(ss, legacyConfigObj) {
  const sheet = ensureReferensiSheet_(ss);
  let lastRow = sheet.getLastRow();

  if (lastRow <= 1 && legacyConfigObj) {
    const legacy = parseLegacyReferensiFromConfig_(legacyConfigObj);
    if (legacy) {
      const tzMig = Session.getScriptTimeZone() || "GMT+7";
      const nowMig = Utilities.formatDate(new Date(), tzMig, "dd/MM/yyyy HH:mm:ss");
      const migRows = buildReferensiSheetRows_(legacy, {}, nowMig);
      if (migRows.length > 0) {
        writeReferensiRowsToSheet_(sheet, migRows);
        lastRow = sheet.getLastRow();
      }
    }
  }

  if (lastRow <= 1) {
    return null;
  }

  const values = sheet.getRange(2, 1, lastRow - 1, 13).getValues();
  const templates = [];
  const hukumList = [];
  const anatomiList = [];
  const klasifikasiList = [];
  let standarFormat = null;
  let latestUpdatedAt = "";
  let latestUpdatedBy = "";
  const seenIds = {};

  values.forEach(function(r) {
    const id = String(r[0] || "").trim();
    const bagian = String(r[1] || "").trim().toUpperCase();
    if (!id || !bagian || id === "ID Data" || seenIds[id]) return;
    seenIds[id] = true;

    let meta = {};
    try {
      if (r[12]) meta = JSON.parse(String(r[12]));
    } catch (e) {}

    const createdAt = String(r[10] || meta.createdAt || "");
    const updatedAt = String(r[11] || meta.updatedAt || "");
    if (updatedAt && (!latestUpdatedAt || updatedAt > latestUpdatedAt)) {
      latestUpdatedAt = updatedAt;
    }

    if (bagian === "TEMPLATE") {
      const driveFileId = String(r[8] || "").trim() || undefined;
      templates.push({
        id: id,
        judul: String(r[2] || ""),
        jenis: String(r[3] || "Surat Dinas Biasa"),
        format: String(r[5] || "DOCX"),
        deskripsi: String(r[6] || ""),
        namaFile: String(r[7] || "") || undefined,
        driveFileId: driveFileId,
        driveUrl: driveFileId
          ? ("https://drive.google.com/file/d/" + driveFileId + "/view")
          : (String(r[9] || "") || undefined),
        downloadUrl: meta.downloadUrl || (driveFileId ? ("https://drive.google.com/uc?export=download&id=" + driveFileId) : undefined),
        driveFolderPath: meta.driveFolderPath || undefined,
        mimeType: meta.mimeType || undefined,
        ukuran: String(meta.ukuran || "-"),
        diperbarui: String(meta.diperbarui || new Date().getFullYear()),
        struktur: Array.isArray(meta.struktur) ? meta.struktur : [],
        keterangan: String(meta.keterangan || ""),
        createdAt: createdAt || undefined,
        updatedAt: updatedAt || undefined
      });
    } else if (bagian === "HUKUM") {
      const driveFileId = String(r[8] || "").trim() || undefined;
      hukumList.push({
        id: id,
        judul: String(r[2] || ""),
        kategori: String(r[3] || "Peraturan BPS"),
        nomor: String(r[4] || "-"),
        tahun: String(r[5] || ""),
        deskripsi: String(r[6] || ""),
        namaFile: String(r[7] || "") || undefined,
        driveFileId: driveFileId,
        driveUrl: driveFileId
          ? ("https://drive.google.com/file/d/" + driveFileId + "/view")
          : (String(r[9] || "") || undefined),
        downloadUrl: meta.downloadUrl || (driveFileId ? ("https://drive.google.com/uc?export=download&id=" + driveFileId) : undefined),
        driveFolderPath: meta.driveFolderPath || undefined,
        mimeType: meta.mimeType || undefined,
        ukuran: meta.ukuran || undefined,
        linkDownload: meta.linkDownload || undefined,
        diperbarui: meta.diperbarui || undefined,
        createdAt: createdAt || undefined,
        updatedAt: updatedAt || undefined
      });
    } else if (bagian === "FORMAT") {
      if (meta.updatedBy) latestUpdatedBy = String(meta.updatedBy);
      standarFormat = {
        judul: String(r[2] || "Standar Format Pengetikan & Anatomi Naskah Dinas BPS"),
        dasarPeraturan: String(r[6] || ""),
        kertas: String(meta.kertas || r[5] || "A4"),
        kertasDeskripsi: String(meta.kertasDeskripsi || ""),
        margin: (meta.margin && typeof meta.margin === "object") ? meta.margin : {},
        font: (meta.font && typeof meta.font === "object") ? meta.font : {},
        nomorUnitBps: String(meta.nomorUnitBps || r[4] || "6100"),
        kodeSifatSurat: Array.isArray(meta.kodeSifatSurat) ? meta.kodeSifatSurat : [],
        anatomi: []
      };
    } else if (bagian === "ANATOMI") {
      anatomiList.push({
        id: id,
        judul: String(r[2] || ""),
        isi: String(r[6] || ""),
        warna: String(meta.warna || r[4] || "blue"),
        createdAt: createdAt || undefined,
        updatedAt: updatedAt || undefined
      });
    } else if (bagian === "KLASIFIKASI") {
      klasifikasiList.push({
        id: id,
        kode: String(r[4] || "").trim(),
        nama: String(r[2] || "").trim(),
        kategori: String(r[3] || "Umum").trim(),
        createdAt: createdAt || undefined,
        updatedAt: updatedAt || undefined
      });
    }
  });

  if (standarFormat) {
    standarFormat.anatomi = anatomiList;
  }

  const hasFormatRow = Boolean(standarFormat);
  const result = {
    templates: templates,
    hukumList: hukumList,
    klasifikasiList: klasifikasiList,
    updatedAt: latestUpdatedAt || undefined,
    updatedBy: latestUpdatedBy || undefined
  };
  if (hasFormatRow) {
    result.standarFormat = standarFormat;
  }
  return result;
}

function getReferensiPedoman(customSs) {
  try {
    const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
    const configRes = getConfigData(customSs);
    const data = getReferensiDataFromSheet_(ss, configRes && configRes.config);
    return {
      success: true,
      sheetName: SHEET_REFERENSI,
      referensiData: data
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function saveReferensiPedoman(data, customSs) {
  return withScriptLock_(function() {
    try {
      const ss = customSs ? getSpreadsheet(customSs) : getSpreadsheet();
      const sheet = ensureReferensiSheet_(ss);
      const tz = Session.getScriptTimeZone() || "GMT+7";
      const nowStr = Utilities.formatDate(new Date(), tz, "dd/MM/yyyy HH:mm:ss");

      const existingCreatedMap = {};
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const existingVals = sheet.getRange(2, 1, lastRow - 1, 11).getValues();
        existingVals.forEach(function(r) {
          const eid = String(r[0] || "").trim();
          const eCreated = String(r[10] || "").trim();
          if (eid && eCreated && !existingCreatedMap[eid]) {
            existingCreatedMap[eid] = eCreated;
          }
        });
      }

      const rows = buildReferensiSheetRows_(data || {}, existingCreatedMap, nowStr);
      writeReferensiRowsToSheet_(sheet, rows);

      return {
        success: true,
        sheetName: SHEET_REFERENSI,
        count: rows.length,
        updatedAt: nowStr
      };
    } catch (err) {
      return { success: false, error: err.toString() };
    }
  });
}
`;

/**
 * Menormalkan URL Google Apps Script dari berbagai format input pengguna
 * Menghilangkan whitespace, mengarahkan ke https, mengubah /edit ke /exec,
 * serta memastikan akhiran /exec valid.
 */
export function normalizeAppsScriptUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  let clean = rawUrl.trim();
  // Tangani spasi tak sengaja di dalam atau akhir
  clean = clean.replace(/\s+/g, '');

  // Pastikan protokol https://
  if (clean.startsWith('http://')) {
    clean = 'https://' + clean.slice(7);
  } else if (!clean.startsWith('https://')) {
    clean = 'https://' + clean;
  }

  // Jika pengguna menyalin URL editor Google Apps Script (/edit)
  if (clean.includes('/edit')) {
    clean = clean.replace(/\/edit.*$/, '/exec');
  }

  // Hilangkan trailing slashes
  clean = clean.replace(/\/+$/, '');

  // Jika URL adalah format script.google.com/macros/s/{id} tanpa /exec
  if (clean.includes('script.google.com/macros/s/') && !clean.endsWith('/exec')) {
    clean = clean + '/exec';
  }

  return clean;
}

/**
 * Validasi format dasar URL Web App Google Apps Script
 */
export function isValidAppsScriptUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const clean = normalizeAppsScriptUrl(rawUrl);
  return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/i.test(clean);
}

/**
 * Membaca langsung URL Apps Script terbaru dari Sheet "Pengaturan" di Google Spreadsheet
 * (menggunakan Google Visualization API sebagai bootstrap/fallback bila URL lokal kosong atau kedaluwarsa)
 */
export async function fetchAppsScriptUrlFromPublicSheet(spreadsheetId: string): Promise<string | null> {
  const cleanId = (spreadsheetId || '').trim();
  if (!cleanId) return null;

  try {
    const gvizUrl = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
      cleanId
    )}/gviz/tq?tqx=out:json&sheet=Pengaturan&t=${Date.now()}`;
    const res = await fetch(gvizUrl, { method: 'GET', cache: 'no-cache' });
    if (!res.ok) return null;

    const text = await res.text();
    const startIdx = text.indexOf('{');
    const endIdx = text.lastIndexOf('}');
    if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return null;

    const json = JSON.parse(text.slice(startIdx, endIdx + 1));
    const rows = json?.table?.rows;
    if (!Array.isArray(rows)) return null;

    for (const row of rows) {
      const cells = row?.c;
      if (!Array.isArray(cells) || cells.length < 2) continue;
      const key = String(cells[0]?.v ?? '').trim();
      const val = String(cells[1]?.v ?? '').trim();
      if (key === 'appsScriptUrl' && isValidAppsScriptUrl(val)) {
        return normalizeAppsScriptUrl(val);
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Format pesan diagnostik ramah jika terjadi Failed to fetch (CORS/Deployment issue di Vercel)
 */
function formatFetchErrorMessage(err: any, url: string): string {
  const msg = err?.message || String(err || '');
  if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('Load failed')) {
    return (
      'Failed to fetch: Akses Google Apps Script diblokir oleh browser (CORS / Web App Permission). ' +
      'Solusi deployment Vercel: Di Google Apps Script, klik Deploy > Manage deployments > Edit > ' +
      'pastikan "Execute as" disetel ke "Me (email Anda)" dan "Who has access" disetel ke "Anyone (Siapa saja)". ' +
      'Pastikan juga URL berakhiran /exec.'
    );
  }
  return msg || 'Gagal menghubungi Google Apps Script.';
}

/**
 * Menghapus string base64 berukuran besar dari NaskahDinas sebelum disimpan ke sel Google Sheets
 * agar tidak melampaui batas 50.000 karakter per sel dan menyebabkan field dokumenFinal terpotong.
 */
export function sanitizeNaskahForSheet(naskah: NaskahDinas): NaskahDinas {
  const stripLargeDataUrl = <T extends { dataUrl?: string } | undefined>(file: T): T => {
    if (!file) return file;
    if (typeof file.dataUrl === 'string' && file.dataUrl.length > 4000) {
      const { dataUrl: _omitted, ...rest } = file;
      return rest as T;
    }
    return file;
  };

  const stripAllDataUrl = <T extends { dataUrl?: string } | undefined>(file: T): T => {
    if (!file) return file;
    if ('dataUrl' in file && file.dataUrl !== undefined) {
      const { dataUrl: _omitted, ...rest } = file;
      return rest as T;
    }
    return file;
  };

  const compact: NaskahDinas = {
    ...naskah,
    drafFile: stripLargeDataUrl(naskah.drafFile),
    riwayatVersi: Array.isArray(naskah.riwayatVersi)
      ? naskah.riwayatVersi.map((v) => stripLargeDataUrl(v))
      : [],
    dokumenFinal: stripLargeDataUrl(naskah.dokumenFinal),
    riwayatVerifikasi: Array.isArray(naskah.riwayatVerifikasi)
      ? naskah.riwayatVerifikasi.map((rv) => ({
          ...rv,
          fileCatatanRevisi: stripLargeDataUrl(rv.fileCatatanRevisi),
        }))
      : [],
  };

  // Jaga batas keras 50.000 karakter per sel Google Sheets
  if (JSON.stringify(compact).length > 45000) {
    return {
      ...compact,
      drafFile: stripAllDataUrl(compact.drafFile),
      riwayatVersi: compact.riwayatVersi.map((v) => stripAllDataUrl(v)),
      dokumenFinal: stripAllDataUrl(compact.dokumenFinal),
      riwayatVerifikasi: compact.riwayatVerifikasi.map((rv) => ({
        ...rv,
        fileCatatanRevisi: stripAllDataUrl(rv.fileCatatanRevisi),
      })),
    };
  }

  return compact;
}

function getStoredRequesterRole(): string {
  try {
    const raw = localStorage.getItem('bps_kalbar_active_user_v1');
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    const role = parsed?.user?.role || parsed?.role || '';
    return String(role || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

function getStoredRequesterContext(): {
  role: string;
  id: string;
  username: string;
  nama: string;
  unitKerja: string;
} {
  try {
    const raw = localStorage.getItem('bps_kalbar_active_user_v1');
    if (!raw) return { role: '', id: '', username: '', nama: '', unitKerja: '' };
    const parsed = JSON.parse(raw);
    const u = parsed?.user || parsed || {};
    return {
      role: String(u?.role || '').trim().toUpperCase(),
      id: String(u?.id || '').trim(),
      username: String(u?.username || '').trim(),
      nama: String(u?.nama || '').trim(),
      unitKerja: String(u?.unitKerja || '').trim(),
    };
  } catch {
    return { role: '', id: '', username: '', nama: '', unitKerja: '' };
  }
}

/**
 * Mengirim aksi ke Apps Script Web App
 */
export async function sendAppsScriptAction(
  action: string,
  data: any,
  config: AppConfig,
  requesterRoleOverride?: string
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const rawUrl = config.appsScriptUrl;
    if (!rawUrl) {
      return { success: false, error: 'URL Google Apps Script belum dikonfigurasi.' };
    }
    const url = normalizeAppsScriptUrl(rawUrl);

    const sanitizedData =
      (action === 'saveNaskah' || action === 'updateNaskah') && data && typeof data === 'object'
        ? sanitizeNaskahForSheet(data as NaskahDinas)
        : data;

    const reqCtx = getStoredRequesterContext();
    const requesterRole = String(requesterRoleOverride || reqCtx.role || '').trim().toUpperCase();

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action,
        data: sanitizedData,
        spreadsheetId: config.spreadsheetId,
        requesterRole,
        requesterId: reqCtx.id,
        requesterUsername: reqCtx.username,
        requesterName: reqCtx.nama,
        requesterUnitKerja: reqCtx.unitKerja,
      }),
    });

    if (!response.ok) {
      throw new Error(`HTTP Error: ${response.status}`);
    }

    const text = await response.text();
    try {
      const json = JSON.parse(text);
      if (json && typeof json === 'object' && json.success === false) {
        return {
          success: false,
          error: json.error || 'Permintaan ditolak oleh Google Apps Script.',
          data: json,
        };
      }
      return { success: true, data: json };
    } catch {
      if (/<html|<!doctype/i.test(text)) {
        return {
          success: false,
          error: 'Respon Google Apps Script berupa halaman HTML (periksa izin deployment Web App "Anyone").',
        };
      }
      return { success: true, data: text };
    }
  } catch (err: any) {
    return { success: false, error: formatFetchErrorMessage(err, config.appsScriptUrl || '') };
  }
}

/**
 * Inisialisasi struktur sheet database pada Spreadsheet ID
 */
export async function setupDatabaseSpreadsheet(
  config: AppConfig
): Promise<{ success: boolean; message?: string; error?: string }> {
  const res = await sendAppsScriptAction('setupDatabase', {}, config);
  if (res.success && res.data?.success !== false) {
    return {
      success: true,
      message:
        'Struktur database sheet Keluar26, NaskahDinas, ArsipDigital, Pengguna, Pengaturan, LogAktivitas, dan ReferensiPedoman berhasil disiapkan!',
    };
  }
  return {
    success: false,
    error: res.error || res.data?.error || 'Gagal menghubungi Google Apps Script.',
  };
}

/**
 * Mengambil data realtime dari Spreadsheet
 * Dilengkapi strategi ganda:
 * 1. Coba request GET langsung dengan URL ternormalisasi
 * 2. Jika gagal karena 'Failed to fetch' (CORS redirect di Vercel), fallback otomatis ke POST (text/plain)
 */
export async function fetchSpreadsheetData(
  config: AppConfig,
  authUser?: UserProfile | null
): Promise<{
  success: boolean;
  suratList?: SuratKeluar[];
  suratStatsSummary?: SuratStatsSummary | null;
  naskahList?: NaskahDinas[];
  nextNomorRegistrasi?: string;
  arsipList?: ArsipDigitalRecord[];
  driveFiles?: DriveArchiveFile[];
  pegawaiList?: PegawaiItem[];
  userList?: UserProfile[];
  remoteConfig?: Partial<AppConfig>;
  referensiData?: Partial<ReferensiPedomanData>;
  configItems?: PengaturanItemSpreadsheet[];
  activityLogs?: any[];
  error?: string;
}> {
  const rawUrl = config.appsScriptUrl;
  const ssId = config.spreadsheetId;
  if (!rawUrl && !ssId) {
    return { success: false, error: 'URL Google Apps Script belum dikonfigurasi.' };
  }
  const cleanUrl = rawUrl ? normalizeAppsScriptUrl(rawUrl) : '';

  const parseDataResponse = (json: any, discoveredUrl?: string) => {
    let remoteConfig: Partial<AppConfig> | undefined;
    let referensiData: Partial<ReferensiPedomanData> | undefined;
    if (json.configData && typeof json.configData === 'object') {
      const c = json.configData;
      const cleanRemote: Partial<AppConfig> = {};
      if (c.appsScriptUrl && isValidAppsScriptUrl(String(c.appsScriptUrl))) {
        cleanRemote.appsScriptUrl = normalizeAppsScriptUrl(String(c.appsScriptUrl));
      } else if (discoveredUrl && isValidAppsScriptUrl(discoveredUrl)) {
        cleanRemote.appsScriptUrl = normalizeAppsScriptUrl(discoveredUrl);
      }
      if (c.nomorBaruMulaiDari !== undefined && String(c.nomorBaruMulaiDari).trim() !== '' && !isNaN(Number(c.nomorBaruMulaiDari))) {
        cleanRemote.nomorBaruMulaiDari = Number(c.nomorBaruMulaiDari);
      }
      if (c.kodeUnit && String(c.kodeUnit).trim()) {
        cleanRemote.kodeUnit = String(c.kodeUnit).trim();
      }
      if (c.whatsappAdmin && String(c.whatsappAdmin).trim()) {
        cleanRemote.whatsappAdmin = String(c.whatsappAdmin).trim();
      }
      if (c.enableMondayRule !== undefined && c.enableMondayRule !== null && String(c.enableMondayRule).trim() !== '') {
        const b = String(c.enableMondayRule).trim().toLowerCase();
        if (b === 'true' || b === 'false' || b === '1' || b === '0' || b === 'ya' || b === 'tidak') {
          cleanRemote.enableMondayRule = b === 'true' || b === '1' || b === 'ya';
        }
      }
      if (c.googleDriveFolderId && String(c.googleDriveFolderId).trim()) {
        cleanRemote.googleDriveFolderId = String(c.googleDriveFolderId).trim();
      }
      if (c.syncIntervalSeconds !== undefined && String(c.syncIntervalSeconds).trim() !== '' && !isNaN(Number(c.syncIntervalSeconds))) {
        cleanRemote.syncIntervalSeconds = Number(c.syncIntervalSeconds);
      }
      if (c.lastConfigUpdate) {
        cleanRemote.lastConfigUpdate = String(c.lastConfigUpdate);
      }
      if (c.updatedBy) {
        cleanRemote.updatedBy = String(c.updatedBy);
      }

      if (c.daftarTimKerja) {
        try {
          const parsed = typeof c.daftarTimKerja === 'string' ? JSON.parse(c.daftarTimKerja) : c.daftarTimKerja;
          if (Array.isArray(parsed) && parsed.length > 0) cleanRemote.daftarTimKerja = parsed;
        } catch {}
      }
      if (c.pemetaanVerifikator) {
        try {
          const parsed =
            typeof c.pemetaanVerifikator === 'string'
              ? JSON.parse(c.pemetaanVerifikator)
              : c.pemetaanVerifikator;
          if (parsed && typeof parsed === 'object') cleanRemote.pemetaanVerifikator = parsed;
        } catch {}
      }

      if (Object.keys(cleanRemote).length > 0) {
        remoteConfig = cleanRemote;
      }

      const parsedReferensi: Partial<ReferensiPedomanData> = {};
      if (c.referensiTemplates) {
        try {
          const parsed =
            typeof c.referensiTemplates === 'string'
              ? JSON.parse(c.referensiTemplates)
              : c.referensiTemplates;
          if (Array.isArray(parsed)) parsedReferensi.templates = parsed;
        } catch {}
      }
      if (c.referensiHukum) {
        try {
          const parsed =
            typeof c.referensiHukum === 'string'
              ? JSON.parse(c.referensiHukum)
              : c.referensiHukum;
          if (Array.isArray(parsed)) parsedReferensi.hukumList = parsed;
        } catch {}
      }
      if (c.referensiFormat) {
        try {
          const parsed =
            typeof c.referensiFormat === 'string'
              ? JSON.parse(c.referensiFormat)
              : c.referensiFormat;
          if (parsed && typeof parsed === 'object') parsedReferensi.standarFormat = parsed;
        } catch {}
      }
      if (c.referensiKlasifikasi) {
        try {
          const parsed =
            typeof c.referensiKlasifikasi === 'string'
              ? JSON.parse(c.referensiKlasifikasi)
              : c.referensiKlasifikasi;
          if (Array.isArray(parsed)) parsedReferensi.klasifikasiList = parsed;
        } catch {}
      }
      if (Object.keys(parsedReferensi).length > 0) {
        referensiData = parsedReferensi;
      }
    }

    if (json.referensiData && typeof json.referensiData === 'object') {
      referensiData = json.referensiData as Partial<ReferensiPedomanData>;
    }

    return {
      success: true,
      suratList: Array.isArray(json.suratList)
        ? json.suratList
            .filter(isValidSuratRow)
            .map((s: SuratKeluar) => ({
              ...s,
              tanggalSurat: s.tanggalSurat ? normalizeToDMY(s.tanggalSurat) : s.tanggalSurat,
              waktuInput: s.waktuInput ? normalizeToDMYHMS(s.waktuInput) : s.waktuInput,
            }))
        : [],
      suratStatsSummary:
        json.suratStatsSummary && typeof json.suratStatsSummary === 'object'
          ? (json.suratStatsSummary as SuratStatsSummary)
          : null,
      naskahList: Array.isArray(json.naskahList)
        ? json.naskahList.map((n: NaskahDinas) => ({
            ...n,
            tanggalPengajuan: n.tanggalPengajuan ? normalizeToDMY(n.tanggalPengajuan) : n.tanggalPengajuan,
            waktuUpdate: n.waktuUpdate ? normalizeToDMYHMS(n.waktuUpdate) : n.waktuUpdate,
          }))
        : [],
      nextNomorRegistrasi: json.nextNomorRegistrasi ? String(json.nextNomorRegistrasi) : undefined,
      arsipList: Array.isArray(json.arsipList) ? json.arsipList : [],
      driveFiles: Array.isArray(json.driveFiles) ? json.driveFiles : [],
      pegawaiList: Array.isArray(json.pegawaiList)
        ? json.pegawaiList
            .map((p: any) => ({
              nama: String(p?.nama || '').trim(),
              timKerja: String(p?.timKerja || '').trim(),
            }))
            .filter((p: PegawaiItem) => Boolean(p.nama && p.timKerja))
        : [],
      userList: Array.isArray(json.userList)
        ? json.userList.map((u: UserProfile) =>
            u.role === 'KONSEPTOR' ? { ...u, nip: undefined } : u
          )
        : [],
      remoteConfig,
      referensiData,
      configItems: Array.isArray(json.configItems) ? json.configItems : [],
      activityLogs: Array.isArray(json.activityLogs) ? json.activityLogs : [],
    };
  };

  const requesterParams = authUser
    ? `&requesterRole=${encodeURIComponent(authUser.role)}&requesterId=${encodeURIComponent(
        authUser.id || ''
      )}&requesterUsername=${encodeURIComponent(authUser.username || '')}&requesterName=${encodeURIComponent(
        authUser.nama || ''
      )}&requesterUnitKerja=${encodeURIComponent(authUser.unitKerja || '')}`
    : '';

  const executeFetchWithUrl = async (targetUrl: string, discoveredUrl?: string) => {
    // Strategi 1: Coba GET request langsung
    try {
      const url = `${targetUrl}?action=getAllData&spreadsheetId=${encodeURIComponent(ssId || '')}${requesterParams}&t=${Date.now()}`;
      const response = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        cache: 'no-cache',
      });
      if (response.ok) {
        const json = await response.json();
        if (json.success) {
          return parseDataResponse(json, discoveredUrl);
        }
        if (json.error) {
          return { success: false, error: json.error };
        }
      }
    } catch {
      // Jika GET gagal, lanjut ke Strategi 2 (POST fallback)
    }

    // Strategi 2: Fallback POST dengan Content-Type text/plain (menghindari preflight OPTIONS CORS)
    try {
      const postRes = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({
          action: 'getAllData',
          spreadsheetId: ssId,
          ...(authUser
            ? {
                requesterRole: authUser.role,
                requesterId: authUser.id || '',
                requesterUsername: authUser.username || '',
                requesterName: authUser.nama || '',
                requesterUnitKerja: authUser.unitKerja || '',
              }
            : {}),
          t: Date.now(),
        }),
      });

      if (postRes.ok) {
        const text = await postRes.text();
        try {
          const json = JSON.parse(text);
          if (json.success) {
            return parseDataResponse(json, discoveredUrl);
          }
          return { success: false, error: json.error || 'Respon database tidak valid.' };
        } catch {
          return { success: false, error: 'Respon dari Apps Script bukan format JSON yang valid.' };
        }
      } else {
        throw new Error(`HTTP Error: ${postRes.status}`);
      }
    } catch (err2: any) {
      return {
        success: false,
        error: formatFetchErrorMessage(err2, targetUrl),
      };
    }
  };

  if (cleanUrl) {
    const firstAttempt = await executeFetchWithUrl(cleanUrl);
    if (firstAttempt.success) return firstAttempt;

    // Fallback: cek apakah Sheet Pengaturan menyimpan URL Apps Script terbaru
    if (ssId) {
      const discoveredUrl = await fetchAppsScriptUrlFromPublicSheet(ssId);
      if (discoveredUrl && discoveredUrl !== cleanUrl) {
        const retryRes = await executeFetchWithUrl(discoveredUrl, discoveredUrl);
        if (retryRes.success) return retryRes;
      }
    }

    return firstAttempt;
  }

  // Jika URL lokal kosong, coba ambil langsung dari Sheet Pengaturan
  if (ssId) {
    const discoveredUrl = await fetchAppsScriptUrlFromPublicSheet(ssId);
    if (discoveredUrl) {
      return executeFetchWithUrl(discoveredUrl, discoveredUrl);
    }
  }

  return { success: false, error: 'URL Google Apps Script belum dikonfigurasi.' };
}

/**
 * Mengambil konfigurasi langsung dari Sheet Pengaturan
 * Dilengkapi strategi ganda GET + POST fallback
 */
export async function fetchSpreadsheetConfig(
  config: AppConfig,
  authUser?: UserProfile | null
): Promise<{ success: boolean; config?: Partial<AppConfig>; items?: PengaturanItemSpreadsheet[]; error?: string }> {
  const rawUrl = config.appsScriptUrl;
  const ssId = config.spreadsheetId;
  if (!rawUrl && !ssId) return { success: false, error: 'URL Google Apps Script belum dikonfigurasi.' };
  const cleanUrl = rawUrl ? normalizeAppsScriptUrl(rawUrl) : '';

  const parseConfigData = (json: any, discoveredUrl?: string) => {
    const parsedConfig: Partial<AppConfig> = {};
    if (json.config && typeof json.config === 'object') {
      const c = json.config;
      if (c.appsScriptUrl && isValidAppsScriptUrl(String(c.appsScriptUrl))) {
        parsedConfig.appsScriptUrl = normalizeAppsScriptUrl(String(c.appsScriptUrl));
      } else if (discoveredUrl && isValidAppsScriptUrl(discoveredUrl)) {
        parsedConfig.appsScriptUrl = normalizeAppsScriptUrl(discoveredUrl);
      }
      if (c.nomorBaruMulaiDari !== undefined && String(c.nomorBaruMulaiDari).trim() !== '' && !isNaN(Number(c.nomorBaruMulaiDari))) {
        parsedConfig.nomorBaruMulaiDari = Number(c.nomorBaruMulaiDari);
      }
      if (c.kodeUnit && String(c.kodeUnit).trim()) {
        parsedConfig.kodeUnit = String(c.kodeUnit).trim();
      }
      if (c.whatsappAdmin && String(c.whatsappAdmin).trim()) {
        parsedConfig.whatsappAdmin = String(c.whatsappAdmin).trim();
      }
      if (c.enableMondayRule !== undefined && c.enableMondayRule !== null && String(c.enableMondayRule).trim() !== '') {
        const b = String(c.enableMondayRule).trim().toLowerCase();
        if (b === 'true' || b === 'false' || b === '1' || b === '0' || b === 'ya' || b === 'tidak') {
          parsedConfig.enableMondayRule = b === 'true' || b === '1' || b === 'ya';
        }
      }
      if (c.googleDriveFolderId && String(c.googleDriveFolderId).trim()) {
        parsedConfig.googleDriveFolderId = String(c.googleDriveFolderId).trim();
      }
      if (c.syncIntervalSeconds !== undefined && String(c.syncIntervalSeconds).trim() !== '' && !isNaN(Number(c.syncIntervalSeconds))) {
        parsedConfig.syncIntervalSeconds = Number(c.syncIntervalSeconds);
      }
      parsedConfig.lastConfigUpdate = new Date().toISOString();

      if (c.daftarTimKerja) {
        try {
          const arr = typeof c.daftarTimKerja === 'string' ? JSON.parse(c.daftarTimKerja) : c.daftarTimKerja;
          if (Array.isArray(arr) && arr.length > 0) parsedConfig.daftarTimKerja = arr;
        } catch {}
      }
      if (c.pemetaanVerifikator) {
        try {
          const map =
            typeof c.pemetaanVerifikator === 'string'
              ? JSON.parse(c.pemetaanVerifikator)
              : c.pemetaanVerifikator;
          if (map && typeof map === 'object') parsedConfig.pemetaanVerifikator = map;
        } catch {}
      }
    }
    return {
      success: true,
      config: parsedConfig,
      items: Array.isArray(json.items) ? json.items : [],
    };
  };

  const executeConfigFetch = async (targetUrl: string, discoveredUrl?: string) => {
    // Coba GET
    const reqRoleParam = authUser?.role ? `&requesterRole=${encodeURIComponent(authUser.role)}` : '';
    try {
      const url = `${targetUrl}?action=getConfig&spreadsheetId=${encodeURIComponent(ssId || '')}${reqRoleParam}&t=${Date.now()}`;
      const res = await fetch(url, { method: 'GET', mode: 'cors', cache: 'no-cache' });
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          return parseConfigData(json, discoveredUrl);
        }
      }
    } catch {}

    // Fallback POST
    try {
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'getConfig',
          spreadsheetId: ssId,
          ...(authUser?.role ? { requesterRole: authUser.role } : {}),
          t: Date.now(),
        }),
      });
      if (res.ok) {
        const text = await res.text();
        const json = JSON.parse(text);
        if (json.success) {
          return parseConfigData(json, discoveredUrl);
        }
        return { success: false, error: json.error || 'Gagal membaca sheet Pengaturan' };
      }
    } catch (err: any) {
      return { success: false, error: formatFetchErrorMessage(err, targetUrl) };
    }

    return { success: false, error: 'Gagal mengambil konfigurasi dari Database' };
  };

  if (cleanUrl) {
    const firstAttempt = await executeConfigFetch(cleanUrl);
    if (firstAttempt.success) return firstAttempt;

    if (ssId) {
      const discoveredUrl = await fetchAppsScriptUrlFromPublicSheet(ssId);
      if (discoveredUrl && discoveredUrl !== cleanUrl) {
        const retryRes = await executeConfigFetch(discoveredUrl, discoveredUrl);
        if (retryRes.success) return retryRes;
      }
    }
    return firstAttempt;
  }

  if (ssId) {
    const discoveredUrl = await fetchAppsScriptUrlFromPublicSheet(ssId);
    if (discoveredUrl) {
      return executeConfigFetch(discoveredUrl, discoveredUrl);
    }
  }

  return { success: false, error: 'URL Google Apps Script belum dikonfigurasi.' };
}

/**
 * Menyimpan seluruh konfigurasi terpusat ke Sheet Pengaturan
 */
export async function syncSaveSpreadsheetConfig(
  newConfig: AppConfig,
  actor?: UserProfile | { nama: string; role: string }
): Promise<{ success: boolean; error?: string }> {
  const now = new Date().toISOString();
  const actorStr = actor ? `${actor.nama} (${actor.role})` : 'Administrator';

  const normalizedAppsScriptUrl =
    newConfig.appsScriptUrl && newConfig.appsScriptUrl.trim()
      ? normalizeAppsScriptUrl(newConfig.appsScriptUrl)
      : '';

  const items: PengaturanItemSpreadsheet[] = [
    ...(normalizedAppsScriptUrl
      ? [
          {
            kunci: 'appsScriptUrl',
            nilai: normalizedAppsScriptUrl,
            kategori: 'Integrasi API',
            deskripsi: 'URL Web App Google Apps Script untuk sinkronisasi database & Google Drive',
            waktuUpdate: now,
            diupdateOleh: actorStr,
          },
        ]
      : []),
    {
      kunci: 'nomorBaruMulaiDari',
      nilai: String(newConfig.nomorBaruMulaiDari || 367),
      kategori: 'Penomoran',
      deskripsi: 'Nomor urut surat baru mulai dari (Sheet Keluar26)',
      waktuUpdate: now,
      diupdateOleh: actorStr,
    },
    {
      kunci: 'kodeUnit',
      nilai: String(newConfig.kodeUnit || '6100'),
      kategori: 'Organisasi',
      deskripsi: 'Kode Unit Kerja BPS Provinsi Kalimantan Barat',
      waktuUpdate: now,
      diupdateOleh: actorStr,
    },
    {
      kunci: 'whatsappAdmin',
      nilai: String(newConfig.whatsappAdmin || '6281253817688'),
      kategori: 'Layanan',
      deskripsi: 'Nomor WhatsApp Admin untuk bantuan & permohonan',
      waktuUpdate: now,
      diupdateOleh: actorStr,
    },
    {
      kunci: 'enableMondayRule',
      nilai: String(newConfig.enableMondayRule !== false),
      kategori: 'Penomoran',
      deskripsi: 'Aturan otomatisasi nomor kosong hari Senin',
      waktuUpdate: now,
      diupdateOleh: actorStr,
    },
    {
      kunci: 'googleDriveFolderId',
      nilai: String(newConfig.googleDriveFolderId || '1_Xsmp2dafHvoyhXuhS1x1_GkbWDy7i0S'),
      kategori: 'Penyimpanan Drive',
      deskripsi: 'ID Folder Induk Google Drive untuk penyimpanan draf dan arsip digital',
      waktuUpdate: now,
      diupdateOleh: actorStr,
    },
    {
      kunci: 'daftarTimKerja',
      nilai: JSON.stringify(newConfig.daftarTimKerja || []),
      kategori: 'Master Data',
      deskripsi: 'Daftar resmi Tim Kerja BPS Provinsi Kalimantan Barat',
      waktuUpdate: now,
      diupdateOleh: actorStr,
    },
    {
      kunci: 'pemetaanVerifikator',
      nilai: JSON.stringify(newConfig.pemetaanVerifikator || {}),
      kategori: 'Tata Kelola',
      deskripsi: 'Pemetaan Tim Kerja terhadap Verifikator yang berwenang',
      waktuUpdate: now,
      diupdateOleh: actorStr,
    },
    {
      kunci: 'syncIntervalSeconds',
      nilai: String(newConfig.syncIntervalSeconds || 10),
      kategori: 'Sinkronisasi',
      deskripsi: 'Interval polling pembaruan realtime latar belakang (detik)',
      waktuUpdate: now,
      diupdateOleh: actorStr,
    },
  ];

  return sendAppsScriptAction(
    'saveConfig',
    { items, diupdateOleh: actorStr },
    newConfig,
    actor?.role
  );
}

/**
 * Menyimpan seluruh data Referensi & Pedoman (Template, Dasar Hukum, Standar Format, Klasifikasi)
 * ke sheet khusus Google Spreadsheet ("ReferensiPedoman") secara permanen, anti-duplikasi & tersinkronisasi.
 */
export async function syncSaveReferensiData(
  referensiData: ReferensiPedomanData,
  config: AppConfig,
  actor?: UserProfile | { nama: string; role: string }
): Promise<{ success: boolean; error?: string }> {
  const now = new Date().toISOString();
  const actorStr = actor ? `${actor.nama} (${actor.role})` : 'Administrator';

  const cleanTemplates = (referensiData.templates || []).map((tpl) => ({
    id: tpl.id,
    jenis: tpl.jenis,
    judul: tpl.judul,
    deskripsi: tpl.deskripsi,
    format: tpl.format,
    ukuran: tpl.ukuran,
    diperbarui: tpl.diperbarui,
    struktur: Array.isArray(tpl.struktur) ? tpl.struktur : [],
    keterangan: tpl.keterangan,
    ...(tpl.namaFile ? { namaFile: tpl.namaFile } : {}),
    ...(tpl.mimeType ? { mimeType: tpl.mimeType } : {}),
    ...(tpl.driveFileId ? { driveFileId: tpl.driveFileId } : {}),
    ...(tpl.driveUrl ? { driveUrl: tpl.driveUrl } : {}),
    ...(tpl.downloadUrl ? { downloadUrl: tpl.downloadUrl } : {}),
    ...(tpl.driveFolderPath ? { driveFolderPath: tpl.driveFolderPath } : {}),
    ...(tpl.createdAt ? { createdAt: tpl.createdAt } : {}),
    ...(tpl.updatedAt ? { updatedAt: tpl.updatedAt } : {}),
  }));

  const cleanHukum = (referensiData.hukumList || []).map((h) => ({
    id: h.id,
    judul: h.judul,
    nomor: h.nomor,
    tahun: h.tahun,
    kategori: h.kategori,
    deskripsi: h.deskripsi,
    ...(h.linkDownload ? { linkDownload: h.linkDownload } : {}),
    ...(h.namaFile ? { namaFile: h.namaFile } : {}),
    ...(h.ukuran ? { ukuran: h.ukuran } : {}),
    ...(h.mimeType ? { mimeType: h.mimeType } : {}),
    ...(h.driveFileId ? { driveFileId: h.driveFileId } : {}),
    ...(h.driveUrl ? { driveUrl: h.driveUrl } : {}),
    ...(h.downloadUrl ? { downloadUrl: h.downloadUrl } : {}),
    ...(h.driveFolderPath ? { driveFolderPath: h.driveFolderPath } : {}),
    ...(h.diperbarui ? { diperbarui: h.diperbarui } : {}),
    ...(h.createdAt ? { createdAt: h.createdAt } : {}),
    ...(h.updatedAt ? { updatedAt: h.updatedAt } : {}),
  }));

  const res = await sendAppsScriptAction(
    'saveReferensiPedoman',
    {
      templates: cleanTemplates,
      hukumList: cleanHukum,
      standarFormat: referensiData.standarFormat,
      klasifikasiList: referensiData.klasifikasiList || [],
      updatedAt: now,
      updatedBy: actorStr,
    },
    config
  );

  if (!res.success && res.error?.includes('Aksi tidak dikenal')) {
    return {
      success: false,
      error: `${res.error}. Silakan salin Kode Apps Script Backend terbaru di menu Setup Database dan lakukan Deploy > Manage deployments > Edit > New version agar sheet ReferensiPedoman aktif.`,
    };
  }

  return res;
}

/**
 * Menghapus berkas dari Google Drive via Google Apps Script backend
 */
export async function syncDeleteDriveFiles(
  fileIds: string[],
  context: { nomorRegistrasi?: string; nomorSurat?: string; perihal?: string },
  config: AppConfig,
  actor: UserProfile | { nama: string; role: string }
): Promise<{ success: boolean; deletedCount?: number; deletedIds?: string[]; failedIds?: any[]; error?: string }> {
  if (!fileIds || fileIds.length === 0) {
    return { success: true, deletedCount: 0, deletedIds: [] };
  }

  const payload = {
    fileIds,
    rootFolderId: config.googleDriveFolderId || '',
    nomorRegistrasi: context.nomorRegistrasi || '-',
    nomorSurat: context.nomorSurat || '-',
    perihal: context.perihal || '-',
    actor: actor.nama,
    actorRole: actor.role,
  };

  const res = await sendAppsScriptAction('deleteDriveFiles', payload, config);
  if (res.success && res.data) {
    return {
      success: res.data.success !== false,
      deletedCount: res.data.deletedCount || 0,
      deletedIds: res.data.deletedIds || [],
      failedIds: res.data.failedIds || [],
      error: res.data.error,
    };
  }
  return { success: false, error: res.error || 'Gagal memproses penghapusan Google Drive' };
}

/**
 * Mencatat log aktivitas ke Google Spreadsheet Sheet LogAktivitas
 */
export async function syncLogActivity(
  activity: AktivitasNotifikasi,
  config: AppConfig
): Promise<{ success: boolean; error?: string }> {
  return sendAppsScriptAction('logActivity', {
    aktivitas: activity.tipeAktivitas || activity.tipe,
    pengguna: activity.pelaku || activity.aktor || 'Sistem',
    role: activity.rolePelaku || activity.roleAktor || '-',
    nomorRegistrasi: activity.nomorRegistrasi,
    nomorSurat: activity.nomorSurat,
    keterangan: activity.deskripsi || activity.pesan,
    statusDrive: '-',
  }, config);
}

/**
 * Sinkronisasi submit surat keluar dengan proteksi konkurensi & deteksi tabrakan nomor server
 */
export interface SyncSubmitSuratResult {
  success: boolean;
  conflict?: boolean;
  busy?: boolean;
  occupiedNomor?: number;
  serverNextNomor?: number;
  data?: any;
  error?: string;
}

export async function syncSubmitSurat(
  surat: SuratKeluar,
  config: AppConfig,
  options?: {
    isKosongMode?: boolean;
    nomorUrutKosong?: number | null;
    expectedNomorUrut?: number;
  }
): Promise<SyncSubmitSuratResult> {
  const res = await sendAppsScriptAction(
    'submitSurat',
    {
      ...surat,
      expectedNomorUrut: options?.expectedNomorUrut ?? surat.nomorUrut,
      isKosongMode: Boolean(options?.isKosongMode),
      nomorUrutKosong: options?.nomorUrutKosong || null,
      enableMondayRule: config.enableMondayRule !== false,
      kodeUnit: config.kodeUnit || '6100',
    },
    config
  );

  const rawData = res.data && typeof res.data === 'object' ? res.data : {};
  return {
    success: res.success && rawData.success !== false,
    conflict: Boolean(rawData.conflict),
    busy: Boolean(rawData.busy),
    occupiedNomor: rawData.occupiedNomor !== undefined ? Number(rawData.occupiedNomor) : undefined,
    serverNextNomor: rawData.serverNextNomor !== undefined ? Number(rawData.serverNextNomor) : undefined,
    data: rawData,
    error: res.error || rawData.error,
  };
}

/**
 * Sinkronisasi update surat keluar ke Google Spreadsheet
 */
export async function syncUpdateSurat(
  surat: SuratKeluar,
  config: AppConfig
): Promise<{ success: boolean; error?: string }> {
  return sendAppsScriptAction('updateSurat', surat, config);
}

/**
 * Sinkronisasi hapus surat keluar dari Google Spreadsheet
 */
export async function syncDeleteSurat(
  nomorUrut: number,
  nomorSuratLengkap: string,
  config: AppConfig
): Promise<{ success: boolean; error?: string }> {
  return sendAppsScriptAction('deleteSurat', { nomorUrut, nomorSuratLengkap }, config);
}

/**
 * Sinkronisasi hapus naskah dinas dari Google Spreadsheet
 */
export async function syncDeleteNaskah(
  nomorRegistrasi: string,
  id: string,
  config: AppConfig
): Promise<{ success: boolean; error?: string }> {
  return sendAppsScriptAction('deleteNaskah', { nomorRegistrasi, id }, config);
}

/**
 * Sinkronisasi update arsip digital ke Google Spreadsheet
 */
export async function syncUpdateArsip(
  nomorSuratResmi: string,
  data: Partial<DokumenFinal>,
  config: AppConfig
): Promise<{ success: boolean; error?: string }> {
  return sendAppsScriptAction('updateArsip', { nomorSuratResmi, ...data }, config);
}

/**
 * Sinkronisasi hapus arsip digital dari Google Spreadsheet
 */
export async function syncDeleteArsip(
  nomorSuratResmi: string,
  config: AppConfig
): Promise<{ success: boolean; error?: string }> {
  return sendAppsScriptAction('deleteArsip', { nomorSuratResmi }, config);
}

/**
 * Sinkronisasi simpan/update pengguna ke Google Spreadsheet (Sheet Pengguna)
 */
export async function syncSaveUser(
  user: UserProfile,
  config: AppConfig
): Promise<{ success: boolean; error?: string }> {
  return sendAppsScriptAction('saveUser', user, config);
}

/**
 * Sinkronisasi hapus pengguna dari Google Spreadsheet (Sheet Pengguna)
 */
export async function syncDeleteUser(
  userId: string,
  username: string,
  config: AppConfig
): Promise<{ success: boolean; error?: string }> {
  return sendAppsScriptAction('deleteUser', { id: userId, username }, config);
}
