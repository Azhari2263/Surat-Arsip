import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  AktivitasNotifikasi,
  AppConfig,
  ArsipDigitalRecord,
  ChecklistVerifikasi,
  DokumenFinal,
  DriveArchiveFile,
  JenisNaskahDinas,
  NaskahDinas,
  PegawaiItem,
  ReferensiPedomanData,
  RiwayatPenghapusanAudit,
  SubmitResult,
  SubmitSuratPayload,
  SuratKeluar,
  SuratStatsSummary,
  TipeAktivitas,
  UserProfile,
} from './types';
import {
  canManageRegisterRole,
  clearStoredPegawaiList,
  getStoredPegawaiList,
  saveStoredPegawaiList,
} from './utils/pegawaiHelper';
import {
  computeStats,
  getNextNomorBaru,
  getStoredConfig,
  getStoredSuratList,
  processSubmitSurat,
  saveStoredConfig,
  saveStoredSuratList,
  updateSuratItem,
  deleteSuratItem,
} from './utils/storage';
import {
  addNaskahDinas,
  arsipkanNaskahFinal,
  getStoredNaskahList,
  saveStoredNaskahList,
  updateVerifikasiNaskah,
  uploadRevisiNaskah,
  deleteNaskahDinas,
  updateNaskahMetadata,
  updateArsipMetadata,
  deleteArsipItem,
  terbitkanNomorSuratNaskah,
  bukaKembaliNaskahAdmin,
  filterNaskahForUser,
  isNaskahAssignedToVerifikator,
  isNaskahOwnedByKonseptor,
  isNaskahArchived,
  isNaskahNumberIssued,
} from './utils/naskahStorage';
import {
  getStoredUserList,
  saveStoredUserList,
  addUserItem,
  updateUserItem,
  deleteUserItem,
  getStandardInitialAccounts,
} from './utils/userStorage';
import {
  getStoredReferensiData,
  normalizeReferensiData,
  saveStoredReferensiData,
} from './utils/referensiStorage';
import { DEFAULT_CONFIG } from './data/bpsClassifications';
import { INITIAL_SURAT_LIST } from './data/initialData';
import { INITIAL_NASKAH_LIST } from './data/initialNaskahData';

// Components
import { Header, MainNavTab } from './components/Header';
import { LoginScreen } from './components/LoginScreen';
import { NaskahDashboard } from './components/NaskahDashboard';
import { PengajuanDrafView } from './components/PengajuanDrafView';
import { VerifikasiView } from './components/VerifikasiView';
import { ArsipDigitalView } from './components/ArsipDigitalView';
import { PedomanReferensiView } from './components/PedomanReferensiView';
import { UserManagementView } from './components/UserManagementView';
import { RevisiModal } from './components/RevisiModal';
import { UnggahFinalModal } from './components/UnggahFinalModal';
import { SetupDatabaseModal } from './components/SetupDatabaseModal';

// Penomoran Surat Keluar Components
import { StatsBar } from './components/StatsBar';
import { LetterForm } from './components/LetterForm';
import { ResultCard } from './components/ResultCard';
import { RegisterTable } from './components/RegisterTable';
import { EmptyNumbersView } from './components/EmptyNumbersView';
import { StatsAnalyticsView } from './components/StatsAnalyticsView';
import { SettingsModal } from './components/SettingsModal';
import { PrintReceiptModal } from './components/PrintReceiptModal';
import { HelpFloatingButton } from './components/HelpFloatingButton';
import {
  sendAppsScriptAction,
  fetchSpreadsheetData,
  syncUpdateSurat,
  syncDeleteSurat,
  syncDeleteNaskah,
  syncUpdateArsip,
  syncDeleteArsip,
  syncSaveUser,
  syncDeleteUser,
  syncSaveSpreadsheetConfig,
  syncSaveReferensiData,
  syncLogActivity,
  normalizeAppsScriptUrl,
  isValidAppsScriptUrl,
  fetchAppsScriptUrlFromPublicSheet,
} from './utils/apiSync';
import {
  clearAuthSessionStorage,
  hashPassword,
  readValidSession,
  sanitizeUserForSession,
  saveAuthSession,
  touchSessionActivity,
} from './utils/authSecurity';
import { submitSuratWithConflictResync } from './utils/concurrencySync';
import { ExternalLink, Layers, FileText, Table2, BarChart3, ShieldAlert } from 'lucide-react';
import { parseCurrentRoute, navigateTo, checkTabPermission } from './utils/router';
import {
  uploadDraftToDriveSync,
  archiveFinalToDriveSync,
  deleteDriveFilesSync,
  generateFinalArsipFileName,
  getDriveFileUrl,
  isRealDriveFileId,
  extractDriveFileId,
} from './utils/googleDriveSync';
import { buildSuratReceiptFromNaskah, ReceiptExtraMeta } from './utils/receiptPdf';

const STORAGE_KEY_NOTIFIKASI = 'bps_kalbar_notifikasi_v1';
const STORAGE_KEY_AUDIT_PENGHAPUSAN = 'bps_kalbar_audit_penghapusan_v1';

const ALL_VERIFIER_ROLES = [
  'VERIFIKATOR_YUN',
  'VERIFIKATOR_AMANDA',
  'VERIFIKATOR_RANIA',
  'VERIFIKATOR_VIVI',
  'VERIFIKATOR_AGUS',
];

const ALL_STANDARD_ROLES = ['ADMIN', 'ARSIPARIS', 'KONSEPTOR', ...ALL_VERIFIER_ROLES];

const VALID_TIPE_AKTIVITAS: TipeAktivitas[] = [
  'PENGAJUAN_DRAF',
  'VERIFIKASI_SETUJU',
  'VERIFIKASI_PERBAIKAN',
  'VERIFIKASI_TOLAK',
  'NOMOR_TERBIT',
  'UNGGAH_FINAL',
  'BUKA_KEMBALI',
  'HAPUS_NASKAH',
  'HAPUS_ARSIP',
  'PENGATURAN_UPDATE',
];

function resolveTipeAktivitas(rawTipe: any): TipeAktivitas {
  const upper = String(rawTipe || '').trim().toUpperCase();
  if ((VALID_TIPE_AKTIVITAS as string[]).includes(upper)) {
    return upper as TipeAktivitas;
  }
  if (upper.includes('PERBAIKAN') || upper.includes('REVISI')) return 'VERIFIKASI_PERBAIKAN';
  if (upper.includes('TOLAK')) return 'VERIFIKASI_TOLAK';
  if (upper.includes('SETUJU')) return 'VERIFIKASI_SETUJU';
  if (upper.includes('NOMOR')) return 'NOMOR_TERBIT';
  if (upper.includes('UNGGAH') || upper.includes('FINAL')) return 'UNGGAH_FINAL';
  if (upper.includes('BUKA')) return 'BUKA_KEMBALI';
  if (upper.includes('HAPUS') && upper.includes('ARSIP')) return 'HAPUS_ARSIP';
  if (upper.includes('HAPUS')) return 'HAPUS_NASKAH';
  if (upper.includes('DRAF') || upper.includes('PENGAJUAN')) return 'PENGAJUAN_DRAF';
  return 'PENGATURAN_UPDATE';
}

function mapRemoteLogToNotifikasi(rawLog: any): AktivitasNotifikasi {
  const tipeAktivitas = resolveTipeAktivitas(rawLog?.tipeAktivitas || rawLog?.tipe || rawLog?.aktivitas);
  const nomorRegistrasi = rawLog?.nomorRegistrasi && rawLog.nomorRegistrasi !== '-' ? String(rawLog.nomorRegistrasi) : undefined;
  const nomorSurat = rawLog?.nomorSurat && rawLog.nomorSurat !== '-' ? String(rawLog.nomorSurat) : undefined;
  const regLabel = nomorRegistrasi ? `: ${nomorRegistrasi}` : '';
  const suratLabel = nomorSurat ? `: ${nomorSurat}` : regLabel;

  let defaultJudul = `Aktivitas Sistem${suratLabel}`;
  let defaultRoles: string[] = ['ADMIN', 'ARSIPARIS'];
  switch (tipeAktivitas) {
    case 'PENGAJUAN_DRAF':
      defaultJudul = `Draf Baru Diajukan${regLabel}`;
      defaultRoles = ['ADMIN'];
      break;
    case 'VERIFIKASI_SETUJU':
      defaultJudul = `Draf Disetujui${regLabel}`;
      defaultRoles = ['ADMIN', 'ARSIPARIS'];
      break;
    case 'VERIFIKASI_PERBAIKAN':
      defaultJudul = `Perlu Perbaikan${regLabel}`;
      defaultRoles = ['ADMIN'];
      break;
    case 'VERIFIKASI_TOLAK':
      defaultJudul = `Draf Ditolak${regLabel}`;
      defaultRoles = ['ADMIN'];
      break;
    case 'NOMOR_TERBIT':
      defaultJudul = `Nomor Surat Terbit${suratLabel}`;
      defaultRoles = ['ADMIN', 'ARSIPARIS'];
      break;
    case 'UNGGAH_FINAL':
      defaultJudul = `Arsip Final Tersimpan${suratLabel}`;
      defaultRoles = ['ADMIN', 'ARSIPARIS'];
      break;
    case 'BUKA_KEMBALI':
      defaultJudul = `Pengajuan Dibuka Kembali${regLabel}`;
      defaultRoles = ['ADMIN'];
      break;
    case 'HAPUS_NASKAH':
      defaultJudul = `Naskah Dihapus${regLabel}`;
      defaultRoles = ['ADMIN'];
      break;
    case 'HAPUS_ARSIP':
      defaultJudul = `Arsip Dihapus${suratLabel}`;
      defaultRoles = ['ADMIN', 'ARSIPARIS'];
      break;
    case 'PENGATURAN_UPDATE':
      defaultJudul = 'Konfigurasi Sistem Diperbarui';
      defaultRoles = ['ADMIN'];
      break;
  }

  const targetRoles =
    Array.isArray(rawLog?.targetRoles) && rawLog.targetRoles.filter(Boolean).length > 0
      ? rawLog.targetRoles.filter(Boolean)
      : defaultRoles;

  return {
    id: String(rawLog?.id || `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    waktu: String(rawLog?.waktu || 'Baru saja'),
    judul: String(rawLog?.judul || defaultJudul),
    deskripsi: String(rawLog?.deskripsi || rawLog?.pesan || rawLog?.keterangan || 'Pembaruan aktivitas tata kelola naskah dinas.'),
    pelaku: String(rawLog?.pelaku || rawLog?.aktor || rawLog?.pengguna || 'Petugas BPS'),
    rolePelaku: String(rawLog?.rolePelaku || rawLog?.roleAktor || rawLog?.role || '-'),
    naskahId: rawLog?.naskahId ? String(rawLog.naskahId) : undefined,
    nomorRegistrasi,
    nomorSurat,
    tipeAktivitas,
    targetRoles,
    targetKonseptor: rawLog?.targetKonseptor ? String(rawLog.targetKonseptor) : undefined,
    targetKonseptorId: rawLog?.targetKonseptorId ? String(rawLog.targetKonseptorId) : undefined,
    targetKonseptorUsername: rawLog?.targetKonseptorUsername ? String(rawLog.targetKonseptorUsername) : undefined,
    dibaca: Boolean(rawLog?.dibaca),
  };
}

function normalizeMatchToken(val?: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

interface PendingNaskahEntry {
  action: 'upsert' | 'delete';
  mutatedAt: number;
  inFlight: boolean;
}

function isPendingNaskahProtected(
  entry: PendingNaskahEntry | undefined,
  syncStartedAt: number,
  nowMs: number = Date.now()
): boolean {
  if (!entry) return false;
  if (entry.inFlight) {
    return nowMs - entry.mutatedAt < 60000;
  }
  return syncStartedAt < entry.mutatedAt + 2000;
}

function mergeRemoteNaskahPreservingLocalFiles(
  remoteList: NaskahDinas[],
  localList: NaskahDinas[],
  rootFolderId?: string,
  pendingMap?: Map<string, PendingNaskahEntry>,
  syncStartedAt: number = Date.now()
): NaskahDinas[] {
  const nowMs = Date.now();
  const localById = new Map<string, NaskahDinas>();
  const localByReg = new Map<string, NaskahDinas>();
  localList.forEach((item) => {
    localById.set(item.id, item);
    if (item.nomorRegistrasi) localByReg.set(item.nomorRegistrasi, item);
  });

  if (pendingMap) {
    for (const [id, entry] of pendingMap.entries()) {
      if (!isPendingNaskahProtected(entry, syncStartedAt, nowMs)) {
        pendingMap.delete(id);
      }
    }
  }

  const seenIds = new Set<string>();
  const mergedRemote: NaskahDinas[] = [];

  for (const remote of remoteList) {
    const pendingEntry = pendingMap?.get(remote.id);
    if (pendingEntry?.action === 'delete' && isPendingNaskahProtected(pendingEntry, syncStartedAt, nowMs)) {
      seenIds.add(remote.id);
      continue;
    }

    const local = localById.get(remote.id) || localByReg.get(remote.nomorRegistrasi);
    if (local) seenIds.add(local.id);
    seenIds.add(remote.id);

    if (local && pendingEntry?.action === 'upsert' && isPendingNaskahProtected(pendingEntry, syncStartedAt, nowMs)) {
      mergedRemote.push(local);
      continue;
    }

    const validRemoteDraftId = extractDriveFileId(
      remote.driveDraftFileId || remote.driveDraftUrl,
      rootFolderId
    );
    const validLocalDraftId = extractDriveFileId(
      local?.driveDraftFileId || local?.driveDraftUrl,
      rootFolderId
    );
    const resolvedDraftId = validRemoteDraftId || validLocalDraftId || undefined;

    const mergedDrafFile =
      remote.drafFile && !remote.drafFile.dataUrl && local?.drafFile?.dataUrl && local.drafFile.name === remote.drafFile.name
        ? { ...remote.drafFile, dataUrl: local.drafFile.dataUrl }
        : remote.drafFile;

    let mergedDokumenFinal = remote.dokumenFinal;
    if (remote.dokumenFinal) {
      const validRemoteFinalId = extractDriveFileId(
        remote.dokumenFinal.driveFileId || remote.dokumenFinal.driveUrl,
        rootFolderId
      );
      const validLocalFinalId = extractDriveFileId(
        local?.dokumenFinal?.driveFileId || local?.dokumenFinal?.driveUrl,
        rootFolderId
      );
      const resolvedFinalId = validRemoteFinalId || validLocalFinalId || undefined;
      mergedDokumenFinal = {
        ...remote.dokumenFinal,
        dataUrl:
          remote.dokumenFinal.dataUrl ||
          (local?.dokumenFinal?.dataUrl && local.dokumenFinal.namaFile === remote.dokumenFinal.namaFile
            ? local.dokumenFinal.dataUrl
            : remote.dokumenFinal.dataUrl),
        driveFileId: resolvedFinalId,
        driveUrl: resolvedFinalId ? getDriveFileUrl(resolvedFinalId, rootFolderId) : undefined,
      };
    }

    mergedRemote.push({
      ...remote,
      drafFile: mergedDrafFile,
      dokumenFinal: mergedDokumenFinal,
      driveDraftFileId: resolvedDraftId,
      driveDraftUrl: resolvedDraftId ? getDriveFileUrl(resolvedDraftId, rootFolderId) : undefined,
    });
  }

  // Pertahankan draf lokal yang baru dibuat dan masih dalam proses unggah/sinkronisasi agar tidak hilang tertimpa polling
  if (pendingMap && pendingMap.size > 0) {
    const pendingAdditions: NaskahDinas[] = [];
    for (const [id, entry] of pendingMap.entries()) {
      if (
        entry.action === 'upsert' &&
        isPendingNaskahProtected(entry, syncStartedAt, nowMs) &&
        !seenIds.has(id)
      ) {
        const localItem = localById.get(id);
        if (localItem) {
          pendingAdditions.push(localItem);
        }
      }
    }
    if (pendingAdditions.length > 0) {
      return [...pendingAdditions, ...mergedRemote];
    }
  }

  return mergedRemote;
}

export default function App() {
  // Config & Data state
  const [config, setConfig] = useState<AppConfig>(getStoredConfig);
  const [suratList, setSuratList] = useState<SuratKeluar[]>(getStoredSuratList);
  const [naskahList, setNaskahList] = useState<NaskahDinas[]>(getStoredNaskahList);
  const [arsipSheetList, setArsipSheetList] = useState<ArsipDigitalRecord[]>([]);
  const [driveFilesList, setDriveFilesList] = useState<DriveArchiveFile[]>([]);
  const [pegawaiList, setPegawaiList] = useState<PegawaiItem[]>(getStoredPegawaiList);
  const [suratStatsSummary, setSuratStatsSummary] = useState<SuratStatsSummary | null>(null);
  const [referensiData, setReferensiData] = useState<ReferensiPedomanData>(getStoredReferensiData);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // User Management State (bersumber dari Google Spreadsheet sheet Pengguna)
  const [userList, setUserList] = useState<UserProfile[]>(() => {
    const stored = getStoredUserList();
    return stored.length > 0 ? stored : getStandardInitialAccounts();
  });
  const [isSyncingUsers, setIsSyncingUsers] = useState<boolean>(false);

  // Authentication State (dengan validasi kedaluwarsa sesi & sanitasi kredensial)
  const initialSessionRef = useRef<{ user: UserProfile | null; expiredReason?: string } | null>(null);
  if (initialSessionRef.current === null) {
    initialSessionRef.current = readValidSession(userList);
  }
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(initialSessionRef.current.user);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(
    initialSessionRef.current.expiredReason || null
  );

  // Active Navigation Tab with Route Sync
  const [activeTab, setActiveTab] = useState<MainNavTab>(() => {
    const route = parseCurrentRoute();
    return route.tab || 'dashboard';
  });

  // Penomoran sub-tabs (Buku Register Keluar26, Nomor Kosong, Form Input, Statistik)
  const [penomoranSubTab, setPenomoranSubTab] = useState<'register' | 'kosong' | 'stats' | 'form'>(() => {
    const route = parseCurrentRoute();
    if (route.tab === 'penomoran' && route.subTab && ['register', 'kosong', 'stats', 'form'].includes(route.subTab)) {
      return route.subTab as 'register' | 'kosong' | 'stats' | 'form';
    }
    return 'register';
  });
  const [lastSubmittedSurat, setLastSubmittedSurat] = useState<SubmitResult | null>(null);
  const [preselectedKosong, setPreselectedKosong] = useState<SuratKeluar | null>(null);

  // Modals
  const [selectedForRevisi, setSelectedForRevisi] = useState<NaskahDinas | null>(null);
  const [selectedForFinal, setSelectedForFinal] = useState<NaskahDinas | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showSetupDatabase, setShowSetupDatabase] = useState(false);
  const [printReceiptData, setPrintReceiptData] = useState<{
    surat: SuratKeluar;
    naskahMeta?: ReceiptExtraMeta;
  } | null>(null);

  // In-App Real-Time Activity Notifications State
  const [notifications, setNotifications] = useState<AktivitasNotifikasi[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_NOTIFIKASI);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((item) => mapRemoteLogToNotifikasi(item));
        }
      }
    } catch {}
    return [
      {
        id: 'notif-init-1',
        waktu: 'Hari ini',
        judul: 'Sistem Terhubung',
        deskripsi: 'Sistem Pengelolaan Naskah Dinas & Arsip Digital BPS Kalbar siap digunakan.',
        pelaku: 'Sistem BPS Kalbar',
        rolePelaku: 'ADMIN',
        tipeAktivitas: 'PENGATURAN_UPDATE',
        targetRoles: ALL_STANDARD_ROLES,
        dibaca: false,
      },
    ];
  });

  // Audit Log Penghapusan Data & Google Drive Files
  const [riwayatPenghapusanAudit, setRiwayatPenghapusanAudit] = useState<RiwayatPenghapusanAudit[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_AUDIT_PENGHAPUSAN);
      if (stored) return JSON.parse(stored);
    } catch {}
    return [];
  });

  // Add Notification Helper (Local state + optional Google Spreadsheet LogAktivitas sync)
  const addActivityNotification = (
    notifData: Omit<AktivitasNotifikasi, 'id' | 'waktu' | 'dibaca'>,
    options?: { syncRemote?: boolean }
  ) => {
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} WIB`;
    const cleanTargetRoles = Array.from(new Set((notifData.targetRoles || []).filter(Boolean)));
    const newNotif: AktivitasNotifikasi = {
      ...notifData,
      targetRoles: cleanTargetRoles.length > 0 ? cleanTargetRoles : ['ADMIN'],
      id: `notif-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`,
      waktu: timeStr,
      dibaca: false,
    };

    setNotifications((prev) => {
      const updated = [newNotif, ...prev].slice(0, 100);
      try {
        localStorage.setItem(STORAGE_KEY_NOTIFIKASI, JSON.stringify(updated));
      } catch {}
      return updated;
    });

    if (options?.syncRemote !== false && config.appsScriptUrl) {
      syncLogActivity(newNotif, config).catch(() => {});
    }
  };

  const handleMarkNotificationRead = (id: string) => {
    setNotifications((prev) => {
      const updated = prev.map((n) => (n.id === id ? { ...n, dibaca: true } : n));
      try {
        localStorage.setItem(STORAGE_KEY_NOTIFIKASI, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const handleMarkAllNotificationsRead = () => {
    setNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, dibaca: true }));
      try {
        localStorage.setItem(STORAGE_KEY_NOTIFIKASI, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  // Ref to track last seen naskah list for diffing during polling & next server registration number floor
  const previousNaskahMapRef = useRef<Map<string, NaskahDinas>>(new Map());
  const serverNextNomorRef = useRef<string | undefined>(undefined);
  const lastReferensiMutationAtRef = useRef<number>(0);
  const lastConfigMutationAtRef = useRef<number>(0);
  const configSaveInFlightRef = useRef<boolean>(false);
  const pendingLocalNaskahRef = useRef<Map<string, PendingNaskahEntry>>(new Map());
  const issuingNaskahIdsRef = useRef<Set<string>>(new Set());

  const markLocalNaskahPending = (id: string, action: 'upsert' | 'delete', inFlight = true) => {
    if (!id) return;
    pendingLocalNaskahRef.current.set(id, {
      action,
      mutatedAt: Date.now(),
      inFlight,
    });
  };

  const markLocalNaskahSynced = (id: string) => {
    if (!id) return;
    const existing = pendingLocalNaskahRef.current.get(id);
    if (!existing) return;
    pendingLocalNaskahRef.current.set(id, {
      ...existing,
      mutatedAt: Date.now(),
      inFlight: false,
    });
  };

  // Bootstrap URL Apps Script terbaru langsung dari Sheet Pengaturan saat aplikasi pertama kali dibuka
  useEffect(() => {
    let isMounted = true;
    const ssId = config.spreadsheetId;
    if (!ssId) return;

    const bootstrapStartedAt = Date.now();
    fetchAppsScriptUrlFromPublicSheet(ssId).then((discoveredUrl) => {
      if (!isMounted || !discoveredUrl) return;
      if (bootstrapStartedAt < lastConfigMutationAtRef.current) return;
      setConfig((prev) => {
        const currentNormalized = prev.appsScriptUrl ? normalizeAppsScriptUrl(prev.appsScriptUrl) : '';
        if (currentNormalized === discoveredUrl) return prev;
        const merged = { ...prev, appsScriptUrl: discoveredUrl };
        saveStoredConfig(merged);
        return merged;
      });
    });

    return () => {
      isMounted = false;
    };
  }, [config.spreadsheetId]);

  // Continuous background sync from Spreadsheet and periodic polling
  useEffect(() => {
    let isMounted = true;
    if (!config.spreadsheetId && !config.appsScriptUrl) return;

    const intervalSec = Math.max(5, config.syncIntervalSeconds || 10);

    const performSync = async (isInitial = false) => {
      if (isInitial) setIsSyncing(true);
      const syncStartedAt = Date.now();
      try {
        const res = await fetchSpreadsheetData(config, currentUser);
        if (!isMounted || !res.success) return;
        if (res.nextNomorRegistrasi) {
          serverNextNomorRef.current = res.nextNomorRegistrasi;
        }

        // Remote Config Auto-Sync (hanya gabungkan kunci bernilai valid & tidak menimpa simpan lokal yang sedang berjalan/lebih baru)
        if (
          res.remoteConfig &&
          Object.keys(res.remoteConfig).length > 0 &&
          !configSaveInFlightRef.current &&
          syncStartedAt >= lastConfigMutationAtRef.current
        ) {
          setConfig((prev) => {
            const safeRemote: Partial<AppConfig> = {};
            const rc = res.remoteConfig!;
            if (rc.appsScriptUrl && isValidAppsScriptUrl(rc.appsScriptUrl)) {
              safeRemote.appsScriptUrl = normalizeAppsScriptUrl(rc.appsScriptUrl);
            }
            if (rc.nomorBaruMulaiDari && rc.nomorBaruMulaiDari > 0) safeRemote.nomorBaruMulaiDari = rc.nomorBaruMulaiDari;
            if (rc.kodeUnit && rc.kodeUnit.trim()) safeRemote.kodeUnit = rc.kodeUnit.trim();
            if (rc.whatsappAdmin && rc.whatsappAdmin.trim()) safeRemote.whatsappAdmin = rc.whatsappAdmin.trim();
            if (rc.enableMondayRule !== undefined) safeRemote.enableMondayRule = rc.enableMondayRule;
            if (rc.googleDriveFolderId && rc.googleDriveFolderId.trim()) safeRemote.googleDriveFolderId = rc.googleDriveFolderId.trim();
            if (rc.syncIntervalSeconds && rc.syncIntervalSeconds >= 5) safeRemote.syncIntervalSeconds = rc.syncIntervalSeconds;
            if (Array.isArray(rc.daftarTimKerja) && rc.daftarTimKerja.length > 0) safeRemote.daftarTimKerja = rc.daftarTimKerja;
            if (rc.pemetaanVerifikator && Object.keys(rc.pemetaanVerifikator).length > 0) safeRemote.pemetaanVerifikator = rc.pemetaanVerifikator;
            if (rc.lastConfigUpdate) safeRemote.lastConfigUpdate = rc.lastConfigUpdate;
            if (rc.updatedBy) safeRemote.updatedBy = rc.updatedBy;

            const hasActualChange = (Object.keys(safeRemote) as (keyof AppConfig)[]).some((k) => {
              if (k === 'lastConfigUpdate' || k === 'updatedBy') return false;
              const prevVal = prev[k];
              const nextVal = safeRemote[k];
              if (typeof prevVal === 'object' || typeof nextVal === 'object') {
                return JSON.stringify(prevVal) !== JSON.stringify(nextVal);
              }
              return prevVal !== nextVal;
            });
            if (!hasActualChange) return prev;

            const merged = { ...prev, ...safeRemote };
            saveStoredConfig(merged);
            return merged;
          });
        }

        // Referensi & Pedoman Auto-Sync dari Sheet ReferensiPedoman
        if (
          res.referensiData &&
          Object.keys(res.referensiData).length > 0 &&
          syncStartedAt >= lastReferensiMutationAtRef.current
        ) {
          setReferensiData((prev) => {
            const merged = normalizeReferensiData({
              ...prev,
              ...res.referensiData,
            });
            saveStoredReferensiData(merged);
            return merged;
          });
        }

        // Surat Keluar & Arsip Auto-Sync (hanya saat pengguna telah terautentikasi)
        if (currentUser) {
          if (Array.isArray(res.suratList)) {
            setSuratList(res.suratList);
            saveStoredSuratList(res.suratList);
          }

          // Arsip Digital & Google Drive Archive Auto-Sync
          if (Array.isArray(res.arsipList)) {
            setArsipSheetList(res.arsipList);
          }
          if (Array.isArray(res.driveFiles)) {
            setDriveFilesList(res.driveFiles);
          }
          if (Array.isArray(res.pegawaiList)) {
            setPegawaiList(res.pegawaiList);
            saveStoredPegawaiList(res.pegawaiList);
          }
          if (res.suratStatsSummary) {
            setSuratStatsSummary(res.suratStatsSummary);
          }
        }

        // Users Auto-Sync
        if (Array.isArray(res.userList) && res.userList.length > 0) {
          setUserList(res.userList);
          saveStoredUserList(res.userList);
          setCurrentUser((curr) => {
            if (!curr) return null;
            const fresh = res.userList!.find(
              (u) => u.id === curr.id || u.username.toLowerCase() === curr.username.toLowerCase()
            );
            if (!fresh) {
              if (curr.role !== 'ADMIN') {
                clearAuthSessionStorage();
                setSessionExpiredMessage('Akun Anda tidak lagi terdaftar di database pengguna.');
                window.location.hash = '#/login';
                return null;
              }
              return curr;
            }
            if (fresh.statusAktif === false) {
              clearAuthSessionStorage();
              setSessionExpiredMessage('Akun Anda telah dinonaktifkan oleh Administrator.');
              window.location.hash = '#/login';
              return null;
            }
            const nextSafe = sanitizeUserForSession(fresh);
            const isUnchanged =
              curr.id === nextSafe.id &&
              curr.username === nextSafe.username &&
              curr.nama === nextSafe.nama &&
              curr.jabatan === nextSafe.jabatan &&
              curr.unitKerja === nextSafe.unitKerja &&
              curr.role === nextSafe.role &&
              curr.nip === nextSafe.nip &&
              curr.lingkupVerifikasi === nextSafe.lingkupVerifikasi &&
              curr.statusAktif === nextSafe.statusAktif &&
              (curr.allowedTabs || []).join(',') === (nextSafe.allowedTabs || []).join(',');
            return isUnchanged ? curr : nextSafe;
          });
        }

        // Naskah Dinas Auto-Sync with Real-Time Activity Notification Generator (hanya saat pengguna login)
        if (currentUser && Array.isArray(res.naskahList)) {
          const freshList = res.naskahList;
          const prevMap = previousNaskahMapRef.current;

          if (prevMap.size > 0 && !isInitial) {
            freshList.forEach((freshItem) => {
              if (pendingLocalNaskahRef.current.has(freshItem.id)) {
                return;
              }
              const prevItem = prevMap.get(freshItem.id);
              if (!prevItem) {
                addActivityNotification(
                  {
                    judul: `Draf Baru Diajukan: ${freshItem.nomorRegistrasi}`,
                    deskripsi: `${freshItem.namaKonseptor} (${freshItem.unitKerja}) mengajukan draf "${freshItem.perihal}".`,
                    pelaku: freshItem.namaKonseptor,
                    rolePelaku: 'KONSEPTOR',
                    naskahId: freshItem.id,
                    nomorRegistrasi: freshItem.nomorRegistrasi,
                    tipeAktivitas: 'PENGAJUAN_DRAF',
                    targetRoles: ['ADMIN', freshItem.roleVerifikatorDitunjuk].filter(Boolean),
                    targetKonseptor: freshItem.namaKonseptor,
                    targetKonseptorId: freshItem.konseptorId,
                    targetKonseptorUsername: freshItem.konseptorUsername,
                  },
                  { syncRemote: false }
                );
              } else if (prevItem.status !== freshItem.status) {
                let notifType: TipeAktivitas = 'VERIFIKASI_SETUJU';
                let title = `Status Naskah Berubah: ${freshItem.nomorRegistrasi}`;
                let desc = `Status naskah "${freshItem.perihal}" berubah menjadi ${freshItem.status}`;

                if (freshItem.status === 'DISETUJUI' || freshItem.status === 'MENUNGGU_PENOMORAN') {
                  notifType = 'VERIFIKASI_SETUJU';
                  title = `Draf Disetujui: ${freshItem.nomorRegistrasi}`;
                  desc = `Draf telah diverifikasi & disetujui oleh ${freshItem.verifikatorDitunjuk}.`;
                } else if (freshItem.status === 'PERLU_PERBAIKAN') {
                  notifType = 'VERIFIKASI_PERBAIKAN';
                  title = `Perlu Perbaikan: ${freshItem.nomorRegistrasi}`;
                  desc = `Draf dikembalikan oleh ${freshItem.verifikatorDitunjuk}. Periksa catatan verifikator.`;
                } else if (freshItem.status === 'DITOLAK') {
                  notifType = 'VERIFIKASI_TOLAK';
                  title = `Draf Ditolak: ${freshItem.nomorRegistrasi}`;
                  desc = `Draf naskah ditolak oleh ${freshItem.verifikatorDitunjuk}.`;
                } else if (freshItem.status === 'NOMOR_DITERBITKAN' || freshItem.status === 'MENUNGGU_DOKUMEN_FINAL') {
                  notifType = 'NOMOR_TERBIT';
                  title = `Nomor Surat Terbit: ${freshItem.nomorSuratDipesan || freshItem.nomorRegistrasi}`;
                  desc = `Nomor resmi ${freshItem.nomorSuratDipesan} telah terbit. Silakan selesaikan TTD dan arsip.`;
                } else if (freshItem.status === 'SELESAI_ARSIP' || freshItem.status === 'FINAL_DIARSIPKAN') {
                  notifType = 'UNGGAH_FINAL';
                  title = `Arsip Final Tersimpan: ${freshItem.dokumenFinal?.nomorSuratResmi || freshItem.nomorSuratDipesan || freshItem.nomorRegistrasi}`;
                  desc = `Dokumen final telah diarsipkan ke Google Drive & basis data BPS.`;
                }

                addActivityNotification(
                  {
                    judul: title,
                    deskripsi: desc,
                    pelaku: freshItem.verifikatorDitunjuk || 'Petugas BPS',
                    rolePelaku: freshItem.roleVerifikatorDitunjuk || 'VERIFIKATOR',
                    naskahId: freshItem.id,
                    nomorRegistrasi: freshItem.nomorRegistrasi,
                    nomorSurat: freshItem.nomorSuratDipesan,
                    tipeAktivitas: notifType,
                    targetRoles: ['ADMIN', 'ARSIPARIS', freshItem.roleVerifikatorDitunjuk].filter(Boolean),
                    targetKonseptor: freshItem.namaKonseptor,
                    targetKonseptorId: freshItem.konseptorId,
                    targetKonseptorUsername: freshItem.konseptorUsername,
                  },
                  { syncRemote: false }
                );
              }
            });
          }

          setNaskahList((prev) => {
            const merged = mergeRemoteNaskahPreservingLocalFiles(
              freshList,
              prev,
              config.googleDriveFolderId,
              pendingLocalNaskahRef.current,
              syncStartedAt
            );
            const newMap = new Map<string, NaskahDinas>();
            merged.forEach((item) => newMap.set(item.id, item));
            previousNaskahMapRef.current = newMap;
            saveStoredNaskahList(merged);
            return merged;
          });
        }

        // Merge activity logs if available from Google Sheets (hanya saat pengguna login)
        if (currentUser && Array.isArray(res.activityLogs) && res.activityLogs.length > 0) {
          setNotifications((prevNotifs) => {
            const existingIds = new Set(prevNotifs.map((n) => n.id));
            const existingSignatures = new Set(
              prevNotifs.map((n) => `${n.tipeAktivitas}|${n.nomorRegistrasi || ''}|${n.nomorSurat || ''}|${n.waktu}`)
            );
            const mappedNew = res.activityLogs!
              .map((raw) => mapRemoteLogToNotifikasi(raw))
              .filter((n) => {
                if (existingIds.has(n.id)) return false;
                const sig = `${n.tipeAktivitas}|${n.nomorRegistrasi || ''}|${n.nomorSurat || ''}|${n.waktu}`;
                if (existingSignatures.has(sig)) return false;
                existingIds.add(n.id);
                existingSignatures.add(sig);
                return true;
              });
            if (mappedNew.length > 0) {
              const combined = [...mappedNew, ...prevNotifs].slice(0, 100);
              try {
                localStorage.setItem(STORAGE_KEY_NOTIFIKASI, JSON.stringify(combined));
              } catch {}
              return combined;
            }
            return prevNotifs;
          });
        }
      } catch {
        // Fallback silently to cache
      } finally {
        if (isMounted && isInitial) setIsSyncing(false);
      }
    };

    performSync(true);

    const pollingTimer = setInterval(() => {
      performSync(false);
    }, intervalSec * 1000);

    return () => {
      isMounted = false;
      clearInterval(pollingTimer);
    };
  }, [
    config.appsScriptUrl,
    config.spreadsheetId,
    config.syncIntervalSeconds,
    currentUser?.id,
    currentUser?.username,
    currentUser?.role,
  ]);

  // Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => {
      setToastMessage(null);
    }, 3800);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  // Unified route navigation with role authorization check
  const handleNavigateTab = (tab: MainNavTab, subTab?: string) => {
    if (!currentUser) {
      window.location.hash = '#/login';
      return;
    }
    if (!checkTabPermission(tab, currentUser)) {
      showToast(`⚠ Menu ${tab.toUpperCase()} tidak dapat diakses oleh peran ${currentUser.jabatan}.`);
      setActiveTab('dashboard');
      navigateTo('dashboard');
      return;
    }
    setActiveTab(tab);
    if (tab === 'penomoran' && subTab && ['register', 'kosong', 'stats', 'form'].includes(subTab)) {
      const safeSubTab =
        subTab === 'form' && currentUser.role === 'VIEWER'
          ? 'register'
          : (subTab as 'register' | 'kosong' | 'stats' | 'form');
      setPenomoranSubTab(safeSubTab);
      navigateTo(tab, safeSubTab);
      return;
    }
    navigateTo(tab, subTab);
  };

  // URL Hash Synchronisation & Role Guard Listener
  useEffect(() => {
    const handleLocationChange = () => {
      const route = parseCurrentRoute();
      if (!currentUser) {
        if (!route.isLogin) {
          window.location.hash = '#/login';
        }
        return;
      }

      if (route.isLogin) {
        navigateTo('dashboard');
        setActiveTab('dashboard');
        return;
      }

      if (!checkTabPermission(route.tab, currentUser)) {
        showToast(`⚠ Akses ke halaman "${route.tab}" dibatasi untuk peran ${currentUser.jabatan}. Dialihkan ke Dashboard.`);
        navigateTo('dashboard');
        setActiveTab('dashboard');
        return;
      }

      setActiveTab(route.tab);
      if (route.tab === 'penomoran' && route.subTab && ['register', 'kosong', 'stats', 'form'].includes(route.subTab)) {
        if (route.subTab === 'form' && currentUser.role === 'VIEWER') {
          setPenomoranSubTab('register');
          navigateTo('penomoran', 'register');
        } else {
          setPenomoranSubTab(route.subTab as 'register' | 'kosong' | 'stats' | 'form');
        }
      }
    };

    handleLocationChange();
    window.addEventListener('hashchange', handleLocationChange);
    window.addEventListener('popstate', handleLocationChange);
    return () => {
      window.removeEventListener('hashchange', handleLocationChange);
      window.removeEventListener('popstate', handleLocationChange);
    };
  }, [currentUser]);

  // Ref to track latest userList so session expiry interval never gets starved by polling
  const userListRef = useRef<UserProfile[]>(userList);
  useEffect(() => {
    userListRef.current = userList;
  }, [userList]);

  // Pemantauan Kedaluwarsa Sesi (Idle 30 menit & Maksimal 8 jam) + Aktivitas Pengguna
  useEffect(() => {
    if (!currentUser) return;

    let lastTouchAt = Date.now();
    const handleActivity = () => {
      const now = Date.now();
      if (now - lastTouchAt < 15000) return;
      lastTouchAt = now;
      const status = touchSessionActivity(now);
      if (!status.active) {
        handleLogout(status.expiredReason || 'Sesi Anda telah berakhir. Silakan masuk kembali.');
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
    ];
    activityEvents.forEach((evt) => window.addEventListener(evt, handleActivity, { passive: true }));

    const expiryCheckInterval = window.setInterval(() => {
      const check = readValidSession(userListRef.current);
      if (!check.user) {
        handleLogout(check.expiredReason || 'Sesi login Anda telah kedaluwarsa. Silakan masuk kembali.');
      }
    }, 15000);

    return () => {
      activityEvents.forEach((evt) => window.removeEventListener(evt, handleActivity));
      window.clearInterval(expiryCheckInterval);
    };
  }, [currentUser?.id, currentUser?.username]);

  const resetSensitiveTransientState = () => {
    setSelectedForRevisi(null);
    setSelectedForFinal(null);
    setShowSettings(false);
    setShowSetupDatabase(false);
    setPrintReceiptData(null);
    setLastSubmittedSurat(null);
    setPreselectedKosong(null);
  };

  // Handle Login, Upgrade Password Hash & Logout
  const handleUpgradeUserPassword = async (user: UserProfile, plainPassword: string) => {
    const hashedPassword = await hashPassword(plainPassword);
    const upgradedUser: UserProfile = { ...user, password: hashedPassword };
    setUserList((prev) => {
      const nextList = updateUserItem(upgradedUser, prev);
      saveStoredUserList(nextList);
      return nextList;
    });
    if (config.appsScriptUrl) {
      syncSaveUser(upgradedUser, config).catch(() => {});
    }
  };

  const handleLoginSuccess = (user: UserProfile) => {
    previousNaskahMapRef.current = new Map();
    serverNextNomorRef.current = undefined;
    const safeUser = saveAuthSession(user).user;
    setSessionExpiredMessage(null);
    setCurrentUser(safeUser);
    const route = parseCurrentRoute();
    if (!route.isLogin && checkTabPermission(route.tab, safeUser)) {
      setActiveTab(route.tab);
      navigateTo(route.tab, route.subTab);
    } else {
      setActiveTab('dashboard');
      navigateTo('dashboard');
    }
    showToast(`✔ Berhasil masuk sebagai ${safeUser.nama} (${safeUser.jabatan})`);
  };

  const handleLogout = (expiredReason?: string | unknown) => {
    const reasonText = typeof expiredReason === 'string' && expiredReason.trim() ? expiredReason.trim() : null;
    previousNaskahMapRef.current = new Map();
    serverNextNomorRef.current = undefined;
    clearAuthSessionStorage();
    clearStoredPegawaiList();
    setPegawaiList([]);
    setSuratStatsSummary(null);
    resetSensitiveTransientState();
    setCurrentUser(null);
    setSessionExpiredMessage(reasonText);
    window.location.hash = '#/login';
    if (reasonText) {
      showToast(`⚠ ${reasonText}`);
    } else {
      showToast('✔ Anda telah keluar dari akun.');
    }
  };

  const handleSelectUserRole = (user: UserProfile) => {
    if (!currentUser || currentUser.role !== 'ADMIN') return;
    previousNaskahMapRef.current = new Map();
    serverNextNomorRef.current = undefined;
    resetSensitiveTransientState();
    const safeUser = saveAuthSession(user).user;
    setSessionExpiredMessage(null);
    setCurrentUser(safeUser);
    // If the active tab is not allowed for the new role, redirect to dashboard
    if (!safeUser.allowedTabs.includes(activeTab)) {
      setActiveTab('dashboard');
      navigateTo('dashboard');
    }
    showToast(`✔ Beralih peran ke ${safeUser.nama} (${safeUser.jabatan})`);
  };

  // Derived stats for Penomoran (rekap keseluruhan bagi semua role, termasuk Konseptor via agregat tanpa detail personal)
  const localStats = useMemo(() => computeStats(suratList, config), [suratList, config]);
  const localNextNomorBaru = useMemo(() => getNextNomorBaru(suratList, config), [suratList, config]);
  const stats = useMemo(
    () =>
      currentUser?.role === 'KONSEPTOR' && suratStatsSummary
        ? {
            total: suratStatsSummary.total,
            terisi: suratStatsSummary.terisi,
            kosong: suratStatsSummary.kosong,
            terakhir: suratStatsSummary.terakhir,
          }
        : localStats,
    [currentUser?.role, suratStatsSummary, localStats]
  );
  const nextNomorBaru = useMemo(
    () =>
      currentUser?.role === 'KONSEPTOR' && suratStatsSummary
        ? suratStatsSummary.nextNomor
        : localNextNomorBaru,
    [currentUser?.role, suratStatsSummary, localNextNomorBaru]
  );
  const emptyList = useMemo(() => suratList.filter((s) => s.status === 'KOSONG'), [suratList]);

  // Data pengajuan yang disaring ketat sesuai hak akses role & identitas akun login
  const visibleNaskahList = useMemo(
    () => filterNaskahForUser(naskahList, currentUser, config.pemetaanVerifikator),
    [naskahList, currentUser, config.pemetaanVerifikator]
  );

  // Pending count for active user role
  const pendingVerifCount = useMemo(() => {
    if (!currentUser) return 0;
    if (currentUser.role === 'ADMIN' || currentUser.role === 'ARSIPARIS') {
      return visibleNaskahList.filter(
        (n) =>
          n.status === 'MENUNGGU_VERIFIKASI' ||
          n.status === 'DRAF_DIAJUKAN' ||
          n.status === 'SEDANG_DIPERIKSA' ||
          n.status === 'MENUNGGU_PENOMORAN'
      ).length;
    }
    if (currentUser.role === 'KONSEPTOR') {
      return visibleNaskahList.filter(
        (n) =>
          isNaskahOwnedByKonseptor(n, currentUser) &&
          (n.status === 'PERLU_PERBAIKAN' ||
            n.status === 'NOMOR_DITERBITKAN' ||
            n.status === 'MENUNGGU_DOKUMEN_FINAL')
      ).length;
    }
    if (currentUser.role.startsWith('VERIFIKATOR_')) {
      return visibleNaskahList.filter(
        (n) =>
          isNaskahAssignedToVerifikator(n, currentUser, config.pemetaanVerifikator) &&
          (n.status === 'MENUNGGU_VERIFIKASI' || n.status === 'DRAF_DIAJUKAN')
      ).length;
    }
    return 0;
  }, [visibleNaskahList, currentUser, config.pemetaanVerifikator]);

  const isPrivilegedDriveRole =
    currentUser?.role === 'ADMIN' || currentUser?.role === 'ARSIPARIS';
  const canManageRegister = canManageRegisterRole(currentUser?.role);

  // Defense-in-depth RBAC scoping untuk Buku Register (selain filtering di backend GAS)
  const scopedSuratListForRegister = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.role === 'ADMIN' || currentUser.role.startsWith('VERIFIKATOR_')) {
      return suratList;
    }
    if (currentUser.role === 'KONSEPTOR') {
      const allowedNo = new Set<string>();
      const allowedUrut = new Set<string>();
      visibleNaskahList.forEach((n) => {
        if (n.nomorSuratDipesan) allowedNo.add(n.nomorSuratDipesan.trim().toLowerCase());
        if (n.dokumenFinal?.nomorSuratResmi) allowedNo.add(n.dokumenFinal.nomorSuratResmi.trim().toLowerCase());
        if (n.nomorUrutSurat) allowedUrut.add(String(n.nomorUrutSurat).trim());
      });
      const reqNameLower = (currentUser.nama || '').trim().toLowerCase();
      const reqUserLower = (currentUser.username || '').trim().toLowerCase();
      return suratList.filter((s) => {
        const noKey = (s.nomorSuratLengkap || '').trim().toLowerCase();
        const urutKey = String(s.nomorUrut ?? '').trim();
        const pegKey = (s.namaPegawai || '').trim().toLowerCase();
        if (noKey && allowedNo.has(noKey)) return true;
        if (urutKey && allowedUrut.has(urutKey) && s.status !== 'KOSONG') return true;
        if (pegKey && ((reqNameLower && pegKey === reqNameLower) || (reqUserLower && pegKey === reqUserLower))) {
          return true;
        }
        return false;
      });
    }
    return suratList;
  }, [currentUser, suratList, visibleNaskahList]);

  // Gabungkan NaskahDinas, Sheet ArsipDigital, dan Drive Archive Files agar Arsip Digital selalu sinkron dan lengkap
  // Tautan/ID Google Drive & driveFilesList hanya dibagikan ke ADMIN dan ARSIPARIS
  const { mergedNaskahForArsipView, totalArsipCount } = useMemo(() => {
    const matchedArsipIndices = new Set<number>();
    const matchedDriveIndices = new Set<number>();
    const activeDriveFiles = isPrivilegedDriveRole ? driveFilesList : [];

    const findMatchingDriveIndex = (
      driveFileId?: string,
      nomorSurat?: string,
      perihal?: string,
      unitKerja?: string
    ): number => {
      if (isRealDriveFileId(driveFileId)) {
        const idxById = driveFilesList.findIndex((f) => f.fileId === driveFileId);
        if (idxById >= 0) return idxById;
      }
      const normNomor = normalizeMatchToken(nomorSurat);
      const normPerihal = normalizeMatchToken(perihal);
      const normUnit = normalizeMatchToken(unitKerja);
      return driveFilesList.findIndex((f, idx) => {
        if (matchedDriveIndices.has(idx)) return false;
        const normFile = normalizeMatchToken(f.fileName);
        if (normNomor && normNomor.length >= 6 && normFile.includes(normNomor)) return true;
        if (normPerihal && normPerihal.length >= 6 && normFile.includes(normPerihal)) {
          const normFileUnit = normalizeMatchToken(f.timKerja || f.folderPath);
          if (!normUnit || !normFileUnit || normFileUnit.includes(normUnit)) return true;
        }
        return false;
      });
    };

    const enrichedList: NaskahDinas[] = visibleNaskahList.map((n) => {
      const isArchived = isNaskahArchived(n);
      if (!isArchived) return n;

      const nomorCandidate = n.dokumenFinal?.nomorSuratResmi || n.nomorSuratDipesan || n.nomorRegistrasi;
      const arsipIdx = arsipSheetList.findIndex((a, idx) => {
        if (matchedArsipIndices.has(idx)) return false;
        if (
          isRealDriveFileId(n.dokumenFinal?.driveFileId) &&
          a.driveFileId === n.dokumenFinal?.driveFileId
        ) {
          return true;
        }
        const aNo = normalizeMatchToken(a.nomorSuratResmi);
        const nNo = normalizeMatchToken(nomorCandidate);
        if (aNo && nNo && aNo === nNo) return true;
        return (
          normalizeMatchToken(a.perihal) === normalizeMatchToken(n.perihal) &&
          normalizeMatchToken(a.unitKerja) === normalizeMatchToken(n.unitKerja)
        );
      });
      const arsipRec = arsipIdx >= 0 ? arsipSheetList[arsipIdx] : undefined;
      if (arsipIdx >= 0) matchedArsipIndices.add(arsipIdx);

      const driveIdx = isPrivilegedDriveRole
        ? findMatchingDriveIndex(
            n.dokumenFinal?.driveFileId || arsipRec?.driveFileId,
            nomorCandidate,
            n.perihal,
            n.unitKerja
          )
        : -1;
      const driveFile = driveIdx >= 0 ? activeDriveFiles[driveIdx] : undefined;
      if (driveIdx >= 0) matchedDriveIndices.add(driveIdx);

      const existingDoc = n.dokumenFinal;
      const realDriveId = isPrivilegedDriveRole
        ? extractDriveFileId(existingDoc?.driveFileId || existingDoc?.driveUrl, config.googleDriveFolderId) ||
          extractDriveFileId(arsipRec?.driveFileId || arsipRec?.driveUrl, config.googleDriveFolderId) ||
          extractDriveFileId(driveFile?.fileId || driveFile?.fileUrl, config.googleDriveFolderId) ||
          undefined
        : undefined;

      const resolvedDriveUrl =
        isPrivilegedDriveRole && realDriveId
          ? getDriveFileUrl(realDriveId, config.googleDriveFolderId)
          : undefined;

      const tglPenetapan =
        existingDoc?.tanggalPenetapan ||
        arsipRec?.tanggalPenetapan ||
        n.tanggalSurat ||
        n.tanggalPengajuan ||
        '';

      const mergedDoc: DokumenFinal = {
        nomorSuratResmi:
          existingDoc?.nomorSuratResmi || arsipRec?.nomorSuratResmi || nomorCandidate,
        perihal: existingDoc?.perihal || arsipRec?.perihal || n.perihal,
        jenisNaskah: existingDoc?.jenisNaskah || arsipRec?.jenisNaskah || n.jenisNaskah,
        unitKerja: existingDoc?.unitKerja || arsipRec?.unitKerja || n.unitKerja,
        tanggalPenetapan: tglPenetapan,
        tipeTandaTangan: existingDoc?.tipeTandaTangan || arsipRec?.tipeTandaTangan || 'TTE',
        pejabatPenandatangan:
          existingDoc?.pejabatPenandatangan ||
          arsipRec?.pejabatPenandatangan ||
          'Kepala BPS Provinsi Kalimantan Barat',
        namaFile:
          existingDoc?.namaFile ||
          driveFile?.fileName ||
          arsipRec?.namaFile ||
          generateFinalArsipFileName(
            nomorCandidate,
            n.perihal,
            tglPenetapan || n.waktuUpdate || ''
          ),
        ukuranFile: existingDoc?.ukuranFile || driveFile?.size || 0,
        dataUrl: existingDoc?.dataUrl,
        waktuUnggah:
          existingDoc?.waktuUnggah ||
          arsipRec?.waktuUnggah ||
          n.waktuUpdate ||
          n.tanggalPengajuan ||
          '',
        klasifikasiArsip:
          existingDoc?.klasifikasiArsip || n.klasifikasiArsip || '-',
        kodeUnitArsip:
          existingDoc?.kodeUnitArsip || config.kodeUnit || '6100',
        tingkatKeamanan: existingDoc?.tingkatKeamanan || arsipRec?.tingkatKeamanan || 'Biasa',
        lokasiPenyimpanan: isPrivilegedDriveRole
          ? existingDoc?.lokasiPenyimpanan ||
            arsipRec?.lokasiPenyimpanan ||
            'Google Drive Arsip Digital'
          : 'Arsip Digital BPS',
        driveFileId: realDriveId,
        driveUrl: resolvedDriveUrl,
        driveFolderPath: isPrivilegedDriveRole
          ? existingDoc?.driveFolderPath || arsipRec?.driveFolderPath || driveFile?.folderPath
          : undefined,
      };

      return {
        ...n,
        dokumenFinal: mergedDoc,
      };
    });

    // Tambahkan entri Sheet ArsipDigital yang tidak memiliki pasangan langsung di NaskahDinas (hanya Admin/Arsiparis/Viewer)
    if (isPrivilegedDriveRole || currentUser?.role === 'VIEWER') {
    arsipSheetList.forEach((arsip, idx) => {
      if (matchedArsipIndices.has(idx)) return;
      const driveIdx = isPrivilegedDriveRole
        ? findMatchingDriveIndex(
            arsip.driveFileId,
            arsip.nomorSuratResmi,
            arsip.perihal,
            arsip.unitKerja
          )
        : -1;
      const driveFile = driveIdx >= 0 ? activeDriveFiles[driveIdx] : undefined;
      if (driveIdx >= 0) matchedDriveIndices.add(driveIdx);

      const realDriveId = isPrivilegedDriveRole
        ? extractDriveFileId(arsip.driveFileId || arsip.driveUrl, config.googleDriveFolderId) ||
          extractDriveFileId(driveFile?.fileId || driveFile?.fileUrl, config.googleDriveFolderId) ||
          undefined
        : undefined;

      const resolvedFileName = driveFile?.fileName || arsip.namaFile;

      enrichedList.push({
        id: `arsip-sheet-${idx}-${normalizeMatchToken(arsip.nomorSuratResmi) || 'item'}`,
        nomorRegistrasi: arsip.nomorRegistrasi || arsip.nomorSuratResmi,
        jenisNaskah: (arsip.jenisNaskah || 'Surat Dinas Biasa') as JenisNaskahDinas,
        perihal: arsip.perihal,
        unitKerja: arsip.unitKerja || driveFile?.timKerja || 'Umum dan Hubungan Masyarakat',
        namaKonseptor: 'Pegawai BPS Kalbar',
        tanggalPengajuan: arsip.tanggalPenetapan || arsip.waktuUnggah || '',
        tanggalSurat: arsip.tanggalPenetapan,
        verifikatorDitunjuk: 'Arsiparis BPS Kalbar',
        roleVerifikatorDitunjuk: 'ARSIPARIS',
        status: 'SELESAI_ARSIP',
        klasifikasiArsip: '-',
        nomorSuratDipesan: arsip.nomorSuratResmi,
        drafFile: {
          name: resolvedFileName,
          size: driveFile?.size || 0,
          type: 'application/pdf',
        },
        riwayatVersi: [],
        riwayatVerifikasi: [],
        waktuUpdate: arsip.waktuUnggah || arsip.tanggalPenetapan || '',
        dokumenFinal: {
          nomorSuratResmi: arsip.nomorSuratResmi,
          perihal: arsip.perihal,
          jenisNaskah: arsip.jenisNaskah || 'Surat Dinas Biasa',
          unitKerja: arsip.unitKerja || driveFile?.timKerja || 'Umum dan Hubungan Masyarakat',
          tanggalPenetapan: arsip.tanggalPenetapan,
          tipeTandaTangan: arsip.tipeTandaTangan || 'TTE',
          pejabatPenandatangan:
            arsip.pejabatPenandatangan || 'Kepala BPS Provinsi Kalimantan Barat',
          namaFile: resolvedFileName,
          ukuranFile: driveFile?.size || 0,
          waktuUnggah: arsip.waktuUnggah || arsip.tanggalPenetapan,
          klasifikasiArsip: '-',
          kodeUnitArsip: config.kodeUnit || '6100',
          tingkatKeamanan: arsip.tingkatKeamanan || 'Biasa',
          lokasiPenyimpanan: isPrivilegedDriveRole
            ? arsip.lokasiPenyimpanan || 'Google Drive Arsip Digital'
            : 'Arsip Digital BPS',
          driveFileId: realDriveId,
          driveUrl:
            isPrivilegedDriveRole && realDriveId
              ? getDriveFileUrl(realDriveId, config.googleDriveFolderId)
              : undefined,
          driveFolderPath: isPrivilegedDriveRole
            ? arsip.driveFolderPath || driveFile?.folderPath
            : undefined,
        },
      });
    });
    }

    // Tambahkan file Google Drive Arsip yang berdiri sendiri HANYA untuk ADMIN & ARSIPARIS
    activeDriveFiles.forEach((file, idx) => {
      if (matchedDriveIndices.has(idx)) return;
      const cleanedTitle = file.fileName.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
      const dateDisplay = file.updatedAt || '';

      enrichedList.push({
        id: `drive-only-${file.fileId}`,
        nomorRegistrasi: file.fileName,
        jenisNaskah: 'Surat Dinas Biasa',
        perihal: cleanedTitle || file.fileName,
        unitKerja: file.timKerja || 'Umum dan Hubungan Masyarakat',
        namaKonseptor: 'Arsip Google Drive',
        tanggalPengajuan: dateDisplay,
        tanggalSurat: dateDisplay,
        verifikatorDitunjuk: 'Arsiparis BPS Kalbar',
        roleVerifikatorDitunjuk: 'ARSIPARIS',
        status: 'SELESAI_ARSIP',
        klasifikasiArsip: '-',
        nomorSuratDipesan: cleanedTitle || file.fileName,
        drafFile: {
          name: file.fileName,
          size: file.size || 0,
          type: file.mimeType || 'application/pdf',
        },
        riwayatVersi: [],
        riwayatVerifikasi: [],
        waktuUpdate: dateDisplay,
        dokumenFinal: {
          nomorSuratResmi: cleanedTitle || file.fileName,
          perihal: cleanedTitle || file.fileName,
          jenisNaskah: 'Surat Dinas Biasa',
          unitKerja: file.timKerja || 'Umum dan Hubungan Masyarakat',
          tanggalPenetapan: dateDisplay,
          tipeTandaTangan: 'TTE',
          pejabatPenandatangan: 'Kepala BPS Provinsi Kalimantan Barat',
          namaFile: file.fileName,
          ukuranFile: file.size || 0,
          waktuUnggah: dateDisplay,
          klasifikasiArsip: '-',
          kodeUnitArsip: config.kodeUnit || '6100',
          tingkatKeamanan: 'Biasa',
          lokasiPenyimpanan: file.folderPath || 'Google Drive Arsip Digital',
          driveFileId: file.fileId,
          driveUrl: getDriveFileUrl(file.fileId, config.googleDriveFolderId) || file.fileUrl,
          driveFolderPath: file.folderPath,
        },
      });
    });

    const archivedCount = enrichedList.filter((n) => isNaskahArchived(n)).length;

    return {
      mergedNaskahForArsipView: enrichedList,
      totalArsipCount: archivedCount,
    };
  }, [visibleNaskahList, arsipSheetList, driveFilesList, config.kodeUnit, config.googleDriveFolderId, isPrivilegedDriveRole, currentUser?.role]);

  const visibleNaskahIdSet = useMemo(
    () => new Set(visibleNaskahList.map((n) => n.id)),
    [visibleNaskahList]
  );

  // Saring notifikasi yang relevan dengan peran dan penugasan pengguna saat ini
  const userFilteredNotifications = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.role === 'ADMIN' || currentUser.role === 'ARSIPARIS') {
      return notifications;
    }

    if (currentUser.role === 'KONSEPTOR') {
      const uId = String(currentUser.id || '').trim().toLowerCase();
      const uUser = String(currentUser.username || '').trim().toLowerCase();
      const uNama = String(currentUser.nama || '').trim().toLowerCase();
      return notifications.filter((notif) => {
        if (notif.naskahId && visibleNaskahIdSet.has(notif.naskahId)) {
          return true;
        }
        const nId = String(notif.targetKonseptorId || '').trim().toLowerCase();
        const nUser = String(notif.targetKonseptorUsername || '').trim().toLowerCase();
        if (nId || nUser) {
          return Boolean((nId && uId && nId === uId) || (nUser && uUser && nUser === uUser));
        }
        if (
          notif.targetKonseptor &&
          uNama &&
          notif.targetKonseptor.toLowerCase() === uNama
        ) {
          return true;
        }
        if (
          !notif.naskahId &&
          !notif.targetKonseptor &&
          notif.targetRoles &&
          notif.targetRoles.includes('KONSEPTOR')
        ) {
          return true;
        }
        return false;
      });
    }

    if (currentUser.role.startsWith('VERIFIKATOR_')) {
      return notifications.filter((notif) => {
        if (notif.naskahId && visibleNaskahIdSet.has(notif.naskahId)) {
          return true;
        }
        if (notif.targetRoles && notif.targetRoles.includes(currentUser.role)) {
          return true;
        }
        if (
          !notif.naskahId &&
          notif.pelaku &&
          notif.pelaku.toLowerCase() === currentUser.nama.toLowerCase()
        ) {
          return true;
        }
        return false;
      });
    }

    return notifications.filter(
      (notif) => notif.targetRoles && notif.targetRoles.includes(currentUser.role)
    );
  }, [notifications, currentUser, visibleNaskahIdSet]);

  // ══════════════════════════════════════════════════════════════════
  // NASKAH DINAS HANDLERS
  // ══════════════════════════════════════════════════════════════════
  const syncSavedNaskahToRemote = async (payloadNaskah: NaskahDinas) => {
    try {
      if (!config.appsScriptUrl) return;
      const res = await sendAppsScriptAction('saveNaskah', payloadNaskah, config);
      const assignedNomor = res?.data?.nomorRegistrasi;
      if (res?.success && assignedNomor && assignedNomor !== payloadNaskah.nomorRegistrasi) {
        serverNextNomorRef.current = undefined;
        setNaskahList((prev) => {
          const next = prev.map((item) =>
            item.id === payloadNaskah.id
              ? { ...item, nomorRegistrasi: assignedNomor }
              : item
          );
          saveStoredNaskahList(next);
          return next;
        });
      }
    } catch {
      // Abaikan kegagalan jaringan sementara
    } finally {
      markLocalNaskahSynced(payloadNaskah.id);
    }
  };

  const handlePengajuanDraf = (
    data: Omit<NaskahDinas, 'id' | 'nomorRegistrasi' | 'status' | 'riwayatVersi' | 'riwayatVerifikasi' | 'waktuUpdate'>
  ) => {
    if (!currentUser || !currentUser.allowedTabs.includes('pengajuan')) {
      showToast('✕ Anda tidak memiliki kewenangan mengajukan draf naskah dinas.');
      return;
    }
    const payloadWithCreator = {
      ...data,
      konseptorId: data.konseptorId || currentUser.id,
      konseptorUsername: data.konseptorUsername || currentUser.username,
    };
    const { updatedList, newNaskah } = addNaskahDinas(payloadWithCreator, naskahList, {
      minNextNomor: serverNextNomorRef.current,
    });
    markLocalNaskahPending(newNaskah.id, 'upsert', true);
    setNaskahList(updatedList);
    showToast(`✔ Draf ${newNaskah.nomorRegistrasi} berhasil diajukan dan diteruskan ke ${newNaskah.verifikatorDitunjuk}!`);

    // Catat notifikasi aktivitas real-time
    addActivityNotification({
      judul: `Draf Diajukan: ${newNaskah.nomorRegistrasi}`,
      deskripsi: `${newNaskah.namaKonseptor} (${newNaskah.unitKerja}) mengajukan draf "${newNaskah.perihal}" kepada ${newNaskah.verifikatorDitunjuk}.`,
      pelaku: newNaskah.namaKonseptor,
      rolePelaku: 'KONSEPTOR',
      naskahId: newNaskah.id,
      nomorRegistrasi: newNaskah.nomorRegistrasi,
      tipeAktivitas: 'PENGAJUAN_DRAF',
      targetRoles: ['ADMIN', newNaskah.roleVerifikatorDitunjuk].filter(Boolean),
      targetKonseptor: newNaskah.namaKonseptor,
      targetKonseptorId: newNaskah.konseptorId,
      targetKonseptorUsername: newNaskah.konseptorUsername,
    });

    if (currentUser?.allowedTabs.includes('verifikasi')) {
      handleNavigateTab('verifikasi');
    } else {
      handleNavigateTab('pengajuan');
    }

    // Upload draft to Google Drive structured hierarchy (Tahun > Tim Kerja > Bulan > Draft)
    uploadDraftToDriveSync(newNaskah, config, newNaskah.drafFile)
      .then((driveRes) => {
        if (driveRes.success && isRealDriveFileId(driveRes.fileId, config.googleDriveFolderId)) {
          const withDrive: NaskahDinas = {
            ...newNaskah,
            driveDraftFileId: driveRes.fileId,
            driveDraftUrl: driveRes.fileUrl,
            driveDraftFolderPath: driveRes.folderPath,
          };
          setNaskahList((prev) => {
            const next = prev.map((item) =>
              item.id === newNaskah.id
                ? {
                    ...item,
                    driveDraftFileId: driveRes.fileId,
                    driveDraftUrl: driveRes.fileUrl,
                    driveDraftFolderPath: driveRes.folderPath,
                  }
                : item
            );
            saveStoredNaskahList(next);
            return next;
          });
          syncSavedNaskahToRemote(withDrive);
        } else {
          syncSavedNaskahToRemote(newNaskah);
        }
      })
      .catch(() => {
        syncSavedNaskahToRemote(newNaskah);
      });
  };

  const handleVerifikasiKeputusan = (
    naskahId: string,
    keputusan: 'DISETUJUI' | 'PERLU_PERBAIKAN' | 'DITOLAK',
    catatan: string,
    checklist: ChecklistVerifikasi
  ) => {
    if (!currentUser) return;
    const targetNaskah = naskahList.find((n) => n.id === naskahId);
    const isAllowedVerifier =
      currentUser.role === 'ADMIN' ||
      currentUser.role === 'ARSIPARIS' ||
      (currentUser.role.startsWith('VERIFIKATOR_') &&
        Boolean(targetNaskah) &&
        isNaskahAssignedToVerifikator(targetNaskah!, currentUser, config.pemetaanVerifikator));
    if (!isAllowedVerifier) {
      showToast('✕ Anda tidak memiliki kewenangan memverifikasi naskah dinas ini.');
      return;
    }
    const { updatedList, updatedNaskah } = updateVerifikasiNaskah(
      naskahId,
      keputusan,
      {
        namaVerifikator: currentUser.nama,
        roleVerifikator: currentUser.role,
        catatan,
        checklist,
      },
      naskahList,
      { id: currentUser.id, username: currentUser.username }
    );
    setNaskahList(updatedList);

    const changedItem = updatedNaskah || updatedList.find((n) => n.id === naskahId);
    if (changedItem) {
      markLocalNaskahPending(changedItem.id, 'upsert', true);
      syncSavedNaskahToRemote(changedItem);
    }

    if (keputusan === 'DISETUJUI') {
      showToast(`✔ Draf ${changedItem?.nomorRegistrasi || ''} telah disetujui dan diteruskan ke permintaan nomor surat!`);
    } else if (keputusan === 'PERLU_PERBAIKAN') {
      showToast(`⚠ Draf ${changedItem?.nomorRegistrasi || ''} dikembalikan kepada konseptor untuk perbaikan.`);
    } else {
      showToast(`✕ Pengajuan draf ${changedItem?.nomorRegistrasi || ''} ditolak.`);
    }

    // Catat notifikasi aktivitas real-time
    let notifTipe: TipeAktivitas = 'VERIFIKASI_SETUJU';
    let notifJudul = `Draf Disetujui: ${changedItem?.nomorRegistrasi || ''}`;
    let notifDesc = `Draf "${changedItem?.perihal || ''}" disetujui oleh ${currentUser.nama}. Siap diterbitkan nomor surat.`;

    if (keputusan === 'PERLU_PERBAIKAN') {
      notifTipe = 'VERIFIKASI_PERBAIKAN';
      notifJudul = `Perlu Perbaikan: ${changedItem?.nomorRegistrasi || ''}`;
      notifDesc = `Draf "${changedItem?.perihal || ''}" dikembalikan oleh ${currentUser.nama}. Catatan: ${catatan || 'Perlu perbaikan tata naskah.'}`;
    } else if (keputusan === 'DITOLAK') {
      notifTipe = 'VERIFIKASI_TOLAK';
      notifJudul = `Draf Ditolak: ${changedItem?.nomorRegistrasi || ''}`;
      notifDesc = `Draf "${changedItem?.perihal || ''}" ditolak oleh ${currentUser.nama}. Alasan: ${catatan || 'Tidak memenuhi ketentuan dinas.'}`;
    }

    addActivityNotification({
      judul: notifJudul,
      deskripsi: notifDesc,
      pelaku: currentUser.nama,
      rolePelaku: currentUser.role,
      naskahId: changedItem?.id,
      nomorRegistrasi: changedItem?.nomorRegistrasi,
      tipeAktivitas: notifTipe,
      targetRoles: ['ADMIN', changedItem?.roleVerifikatorDitunjuk || ''].filter(Boolean),
      targetKonseptor: changedItem?.namaKonseptor,
      targetKonseptorId: changedItem?.konseptorId,
      targetKonseptorUsername: changedItem?.konseptorUsername,
    });
  };

  const handleTerbitkanNomorSurat = async (naskah: NaskahDinas, customKodeSurat?: 'B' | 'K' | 'R') => {
    if (!currentUser) return;

    // Kewenangan penerbitan nomor: Admin dan Verifikator yang bertugas
    const isAssignedVerifier =
      currentUser.role.startsWith('VERIFIKATOR_') &&
      isNaskahAssignedToVerifikator(naskah, currentUser, config.pemetaanVerifikator);

    if (currentUser.role !== 'ADMIN' && !isAssignedVerifier) {
      showToast('✕ Hanya Administrator dan Verifikator yang bertugas yang berwenang menerbitkan nomor surat.');
      return;
    }

    if (issuingNaskahIdsRef.current.has(naskah.id)) {
      showToast('⏳ Penerbitan nomor untuk naskah ini sedang diproses, harap tunggu...');
      return;
    }

    if (
      isNaskahNumberIssued(naskah) ||
      isNaskahArchived(naskah) ||
      (naskah.nomorSuratDipesan && naskah.status !== 'MENUNGGU_PENOMORAN')
    ) {
      showToast(`⚠ Naskah ini sudah memiliki nomor surat: ${naskah.nomorSuratDipesan || naskah.dokumenFinal?.nomorSuratResmi || '-'}`);
      return;
    }

    issuingNaskahIdsRef.current.add(naskah.id);
    try {
      const now = new Date();
      const tglHariIni = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;

      // Gunakan pilihan nomor kosong jika konseptor memilih slot nomor kosong
      const isKosongMode = !!(naskah.nomorUrutKosongDipilih && naskah.nomorUrutKosongDipilih > 0);

      const payload: SubmitSuratPayload = {
        kodeSurat: customKodeSurat || naskah.kodeSurat || 'B',
        kodeKlasifikasi: naskah.klasifikasiArsip || 'VS.100',
        perihal: naskah.perihal,
        tujuan: naskah.tujuan || 'Kepala BPS Kabupaten/Kota se-Provinsi Kalimantan Barat',
        tanggalSurat: naskah.tanggalSurat || tglHariIni,
        namaPegawai: naskah.namaKonseptor,
        timKerja: naskah.unitKerja,
        isKosongMode: isKosongMode,
        nomorUrutKosong: isKosongMode ? naskah.nomorUrutKosongDipilih : null,
      };

      const outcome = await submitSuratWithConflictResync(payload, config, suratList, false, {
        authUser: currentUser,
      });
      setSuratList(outcome.updatedSuratList);
      saveStoredSuratList(outcome.updatedSuratList);

      let latestNaskahList = naskahList;
      if (outcome.fetchedData?.naskahList) {
        latestNaskahList = mergeRemoteNaskahPreservingLocalFiles(
          outcome.fetchedData.naskahList,
          naskahList,
          config.googleDriveFolderId,
          pendingLocalNaskahRef.current,
          Date.now()
        );
        setNaskahList(latestNaskahList);
        saveStoredNaskahList(latestNaskahList);
      }
      if (outcome.fetchedData?.arsipList) {
        setArsipSheetList(outcome.fetchedData.arsipList);
      }

      if (outcome.ok && outcome.result.success && outcome.result.data) {
        try {
          markLocalNaskahPending(naskah.id, 'upsert', true);
          const { updatedList: newNaskahList, updatedNaskah } = terbitkanNomorSuratNaskah(
            naskah.id,
            outcome.result.data.nomorSuratLengkap,
            outcome.result.data.id,
            outcome.result.data.nomorUrut,
            currentUser.nama,
            currentUser.role,
            latestNaskahList
          );

          setNaskahList(newNaskahList);
          saveStoredNaskahList(newNaskahList);

          if (outcome.resynced && outcome.previousOccupiedNomor) {
            showToast(
              `✔ Nomor #${outcome.previousOccupiedNomor} sempat terpakai pengguna lain. Sinkronisasi otomatis menerbitkan #${outcome.result.data.nomorUrut} (${outcome.result.data.nomorSuratLengkap}) untuk ${naskah.nomorRegistrasi}!`
            );
          } else {
            showToast(
              `✔ Nomor surat #${outcome.result.data.nomorUrut} (${outcome.result.data.nomorSuratLengkap}) berhasil diterbitkan dan terhubung dengan ${naskah.nomorRegistrasi}!`
            );
          }

          // Catat notifikasi aktivitas real-time
          addActivityNotification({
            judul: `Nomor Surat Terbit: ${outcome.result.data.nomorSuratLengkap}`,
            deskripsi: `Nomor surat #${outcome.result.data.nomorUrut} (${outcome.result.data.nomorSuratLengkap}) resmi diterbitkan untuk ${naskah.namaKonseptor}. Silakan proses TTD & berkas final.`,
            pelaku: currentUser.nama,
            rolePelaku: currentUser.role,
            naskahId: naskah.id,
            nomorRegistrasi: naskah.nomorRegistrasi,
            nomorSurat: outcome.result.data.nomorSuratLengkap,
            tipeAktivitas: 'NOMOR_TERBIT',
            targetRoles: ['ADMIN', 'ARSIPARIS', naskah.roleVerifikatorDitunjuk].filter(Boolean),
            targetKonseptor: naskah.namaKonseptor,
            targetKonseptorId: naskah.konseptorId,
            targetKonseptorUsername: naskah.konseptorUsername,
          });

          // Sync update naskah ke Google Spreadsheet
          if (updatedNaskah) {
            syncSavedNaskahToRemote(updatedNaskah);
          } else {
            markLocalNaskahSynced(naskah.id);
          }
        } catch (err: any) {
          markLocalNaskahSynced(naskah.id);
          showToast(`✕ Gagal menerbitkan nomor: ${err.message}`);
        }
      } else {
        showToast(`✕ Gagal membuat nomor surat: ${outcome.result.error || outcome.error || 'Terjadi kesalahan'}`);
      }
    } finally {
      issuingNaskahIdsRef.current.delete(naskah.id);
    }
  };

  const handleBukaKembaliNaskah = (naskahId: string, alasan: string) => {
    if (!currentUser) return;
    if (currentUser.role !== 'ADMIN') {
      showToast('✕ Hanya Administrator yang berwenang membuka kembali pengajuan.');
      return;
    }

    try {
      const { updatedList, updatedNaskah } = bukaKembaliNaskahAdmin(
        naskahId,
        currentUser.nama,
        alasan,
        naskahList
      );
      setNaskahList(updatedList);
      saveStoredNaskahList(updatedList);
      showToast(`✔ Pengajuan ${updatedNaskah?.nomorRegistrasi || ''} berhasil dibuka kembali oleh Admin.`);

      addActivityNotification({
        judul: `Pengajuan Dibuka Kembali: ${updatedNaskah?.nomorRegistrasi || ''}`,
        deskripsi: `Pengajuan dibuka kembali oleh Administrator (${currentUser.nama}). Alasan: ${alasan}`,
        pelaku: currentUser.nama,
        rolePelaku: 'ADMIN',
        naskahId,
        nomorRegistrasi: updatedNaskah?.nomorRegistrasi,
        tipeAktivitas: 'BUKA_KEMBALI',
        targetRoles: ['ADMIN', updatedNaskah?.roleVerifikatorDitunjuk || ''].filter(Boolean),
        targetKonseptor: updatedNaskah?.namaKonseptor,
        targetKonseptorId: updatedNaskah?.konseptorId,
        targetKonseptorUsername: updatedNaskah?.konseptorUsername,
      });

      if (updatedNaskah) {
        markLocalNaskahPending(naskahId, 'upsert', true);
        syncSavedNaskahToRemote(updatedNaskah);
      }
    } catch (err: any) {
      showToast(`✕ Gagal membuka kembali: ${err.message}`);
    }
  };

  const handleSubmitRevisi = (
    naskahId: string,
    file: { name: string; size: number; type: string; dataUrl?: string },
    diunggahOleh: string,
    catatanPerbaikan: string
  ) => {
    if (!currentUser) return;
    const targetNaskah = naskahList.find((n) => n.id === naskahId);
    const canRevise =
      currentUser.role === 'ADMIN' ||
      (Boolean(targetNaskah) && isNaskahOwnedByKonseptor(targetNaskah!, currentUser));
    if (!canRevise) {
      showToast('✕ Anda tidak memiliki kewenangan mengunggah revisi untuk naskah ini.');
      return;
    }
    const { updatedList } = uploadRevisiNaskah(
      naskahId,
      file,
      diunggahOleh,
      catatanPerbaikan,
      naskahList
    );
    setNaskahList(updatedList);

    const changedItem = updatedList.find((n) => n.id === naskahId);
    if (changedItem) {
      markLocalNaskahPending(naskahId, 'upsert', true);
      addActivityNotification({
        judul: `Draf Direvisi: ${changedItem.nomorRegistrasi}`,
        deskripsi: `${diunggahOleh} mengunggah berkas revisi draf. Catatan: ${catatanPerbaikan || 'Sesuai arahan verifikator.'}`,
        pelaku: diunggahOleh,
        rolePelaku: 'KONSEPTOR',
        naskahId,
        nomorRegistrasi: changedItem.nomorRegistrasi,
        tipeAktivitas: 'PENGAJUAN_DRAF',
        targetRoles: ['ADMIN', changedItem.roleVerifikatorDitunjuk].filter(Boolean),
        targetKonseptor: changedItem.namaKonseptor,
        targetKonseptorId: changedItem.konseptorId,
        targetKonseptorUsername: changedItem.konseptorUsername,
      });

      // Re-upload/update draft in Google Drive without duplicate files
      uploadDraftToDriveSync(changedItem, config, file)
        .then((driveRes) => {
          if (driveRes.success && isRealDriveFileId(driveRes.fileId, config.googleDriveFolderId)) {
            const withDrive: NaskahDinas = {
              ...changedItem,
              driveDraftFileId: driveRes.fileId,
              driveDraftUrl: driveRes.fileUrl,
              driveDraftFolderPath: driveRes.folderPath,
            };
            setNaskahList((prev) => {
              const next = prev.map((item) =>
                item.id === naskahId
                  ? {
                      ...item,
                      driveDraftFileId: driveRes.fileId,
                      driveDraftUrl: driveRes.fileUrl,
                      driveDraftFolderPath: driveRes.folderPath,
                    }
                  : item
              );
              saveStoredNaskahList(next);
              return next;
            });
            syncSavedNaskahToRemote(withDrive);
          } else {
            syncSavedNaskahToRemote(changedItem);
          }
        })
        .catch(() => {
          syncSavedNaskahToRemote(changedItem);
        });
    }
  };

  const handleSubmitFinal = (naskahId: string, dokumenFinal: DokumenFinal) => {
    if (!currentUser) return;
    const targetNaskah = naskahList.find((n) => n.id === naskahId);
    const canUploadFinal =
      currentUser.role === 'ADMIN' ||
      currentUser.role === 'ARSIPARIS' ||
      (Boolean(targetNaskah) && isNaskahOwnedByKonseptor(targetNaskah!, currentUser));
    if (!canUploadFinal) {
      showToast('✕ Anda tidak memiliki kewenangan mengunggah dokumen final untuk naskah ini.');
      return;
    }

    const { updatedList, updatedNaskah: finalizedNaskah } = arsipkanNaskahFinal(
      naskahId,
      dokumenFinal,
      naskahList,
      currentUser ? { nama: currentUser.nama, role: currentUser.role } : undefined
    );
    setNaskahList(updatedList);
    saveStoredNaskahList(updatedList);
    handleNavigateTab('arsip');

    const changedItem = finalizedNaskah || updatedList.find((n) => n.id === naskahId);
    if (targetNaskah) {
      markLocalNaskahPending(naskahId, 'upsert', true);
    }
    if (changedItem && config.appsScriptUrl) {
      sendAppsScriptAction('saveNaskah', changedItem, config).catch(() => {});
    }
    showToast(`✔ Naskah dinas ${dokumenFinal.nomorSuratResmi} berhasil diarsipkan ke Arsip Digital BPS!`);

    addActivityNotification({
      judul: `Arsip Final Tersimpan: ${dokumenFinal.nomorSuratResmi}`,
      deskripsi: `Dokumen sah "${targetNaskah?.perihal || ''}" diarsipkan ke basis data & Google Drive.`,
      pelaku: currentUser?.nama || 'Petugas BPS',
      rolePelaku: currentUser?.role || 'KONSEPTOR',
      naskahId,
      nomorRegistrasi: targetNaskah?.nomorRegistrasi,
      nomorSurat: dokumenFinal.nomorSuratResmi,
      tipeAktivitas: 'UNGGAH_FINAL',
      targetRoles: ['ADMIN', 'ARSIPARIS', targetNaskah?.roleVerifikatorDitunjuk || ''].filter(Boolean),
      targetKonseptor: targetNaskah?.namaKonseptor,
      targetKonseptorId: targetNaskah?.konseptorId,
      targetKonseptorUsername: targetNaskah?.konseptorUsername,
    });

    // Upload & organize final document into Google Drive (Tahun > Tim Kerja > Bulan > Arsip)
    if (targetNaskah) {
      archiveFinalToDriveSync(targetNaskah, dokumenFinal, config)
        .then((driveRes) => {
          if (driveRes.success && isRealDriveFileId(driveRes.fileId, config.googleDriveFolderId)) {
            const driveUpdatedDoc: DokumenFinal = {
              ...dokumenFinal,
              driveFileId: driveRes.fileId,
              driveUrl: driveRes.fileUrl,
              driveFolderPath: driveRes.folderPath,
            };
            // Perbarui metadata Drive pada dokumenFinal di tempat tanpa menggandakan log riwayatAktivitas
            const remotePayload: NaskahDinas = {
              ...(changedItem || targetNaskah),
              status: 'SELESAI_ARSIP',
              dokumenFinal: driveUpdatedDoc,
            };
            setNaskahList((prev) => {
              const finalizedList = prev.map((item) =>
                item.id === naskahId
                  ? {
                      ...item,
                      status: 'SELESAI_ARSIP' as const,
                      dokumenFinal: driveUpdatedDoc,
                    }
                  : item
              );
              saveStoredNaskahList(finalizedList);
              return finalizedList;
            });

            syncSavedNaskahToRemote(remotePayload);
          } else {
            if (config.appsScriptUrl && driveRes.error) {
              showToast(`⚠ Arsip tersimpan lokal, namun unggah Google Drive belum berhasil: ${driveRes.error}`);
            }
            markLocalNaskahSynced(naskahId);
          }
        })
        .catch(() => {
          markLocalNaskahSynced(naskahId);
        });
    }
  };

  const handleUpdateNaskah = (updated: NaskahDinas) => {
    if (!currentUser) return;
    const existing = naskahList.find((n) => n.id === updated.id);
    const canEdit =
      currentUser.role === 'ADMIN' ||
      (Boolean(existing) && isNaskahOwnedByKonseptor(existing!, currentUser));
    if (!canEdit) {
      showToast('✕ Anda tidak memiliki kewenangan mengubah data naskah dinas ini.');
      return;
    }
    const { updatedList, updatedNaskah } = updateNaskahMetadata(updated.id, updated, naskahList);
    setNaskahList(updatedList);
    markLocalNaskahPending(updated.id, 'upsert', true);
    syncSavedNaskahToRemote(updatedNaskah || updated);
    showToast(`✔ Naskah ${updated.nomorRegistrasi} berhasil diperbarui.`);
  };

  const handleDeleteNaskah = async (naskah: NaskahDinas) => {
    if (!currentUser) return;

    // Validasi Hak Akses: Admin atau Konseptor pembuat draf (apabila belum diterbitkan nomor/diarsipkan)
    const isOwner = isNaskahOwnedByKonseptor(naskah, currentUser);
    const canDelete =
      currentUser.role === 'ADMIN' ||
      (isOwner &&
        ['DRAFT', 'DRAF_DIAJUKAN', 'MENUNGGU_VERIFIKASI', 'PERLU_PERBAIKAN'].includes(
          naskah.status
        ));

    if (!canDelete) {
      showToast('✕ Anda tidak memiliki kewenangan untuk menghapus naskah dinas ini.');
      return;
    }

    markLocalNaskahPending(naskah.id, 'delete', true);
    const nextList = deleteNaskahDinas(naskah.id, naskahList);
    setNaskahList(nextList);
    saveStoredNaskahList(nextList);

    // Kumpulkan seluruh file ID yang tersimpan di Google Drive (Folder Draft dan Arsip)
    const driveFileIds: (string | undefined)[] = [
      naskah.driveDraftFileId,
      ...(naskah.riwayatVersi || []).map((v) => v.driveFileId),
      naskah.dokumenFinal?.driveFileId,
    ].filter(Boolean);

    // Hapus di Google Spreadsheet Sheet NaskahDinas
    let sheetSuccess = false;
    if (config.appsScriptUrl) {
      try {
        const res = await syncDeleteNaskah(naskah.nomorRegistrasi, naskah.id, config);
        sheetSuccess = res.success;
      } catch {
        sheetSuccess = false;
      } finally {
        markLocalNaskahSynced(naskah.id);
      }
    } else {
      sheetSuccess = true;
      markLocalNaskahSynced(naskah.id);
    }

    // Hapus seluruh file terkait di Google Drive (Folder Draft & Arsip)
    const driveRes = await deleteDriveFilesSync(
      driveFileIds,
      {
        nomorIdentitas: naskah.nomorRegistrasi,
        tipe: 'DRAF',
        perihal: naskah.perihal,
      },
      config,
      {
        nama: currentUser.nama,
        role: currentUser.role,
      }
    );

    // Catat ke audit log penghapusan sistem
    setRiwayatPenghapusanAudit((prev) => {
      const next = [driveRes.auditRecord, ...prev].slice(0, 100);
      try {
        localStorage.setItem(STORAGE_KEY_AUDIT_PENGHAPUSAN, JSON.stringify(next));
      } catch {}
      return next;
    });

    // Catat notifikasi aktivitas penghapusan
    addActivityNotification({
      judul: `Naskah Dihapus: ${naskah.nomorRegistrasi}`,
      deskripsi: `Draf "${naskah.perihal}" dihapus oleh ${currentUser.nama}. ${driveRes.deletedCount} file Google Drive dibersihkan.`,
      pelaku: currentUser.nama,
      rolePelaku: currentUser.role,
      nomorRegistrasi: naskah.nomorRegistrasi,
      tipeAktivitas: 'HAPUS_NASKAH',
      targetRoles: ['ADMIN', naskah.roleVerifikatorDitunjuk].filter(Boolean),
      targetKonseptor: naskah.namaKonseptor,
      targetKonseptorId: naskah.konseptorId,
      targetKonseptorUsername: naskah.konseptorUsername,
    });

    if (!sheetSuccess) {
      showToast(
        `⚠ Naskah ${naskah.nomorRegistrasi} dihapus lokal, namun penghapusan di Database belum berhasil.`
      );
    } else if (!driveRes.success && driveFileIds.length > 0) {
      showToast(
        `⚠ Naskah dihapus dari database, namun pembersihan file Google Drive terkendala: ${driveRes.error || 'Periksa izin folder Drive'}`
      );
    } else {
      showToast(
        `✔ Draf naskah ${naskah.nomorRegistrasi} & file Google Drive (${driveRes.deletedCount} berkas) berhasil dihapus.`
      );
    }
  };

  const handleUpdateArsip = (naskahId: string, updatedDoc: DokumenFinal) => {
    if (!currentUser || (currentUser.role !== 'ADMIN' && currentUser.role !== 'ARSIPARIS')) {
      showToast('✕ Hanya Administrator dan Arsiparis yang berwenang memperbarui metadata arsip.');
      return;
    }
    const { updatedList } = updateArsipMetadata(naskahId, updatedDoc, naskahList);
    setNaskahList(updatedList);
    saveStoredNaskahList(updatedList);
    setArsipSheetList((prev) =>
      prev.map((a) =>
        a.nomorSuratResmi === updatedDoc.nomorSuratResmi ||
        (updatedDoc.driveFileId && a.driveFileId === updatedDoc.driveFileId)
          ? {
              ...a,
              tanggalPenetapan: updatedDoc.tanggalPenetapan,
              tipeTandaTangan: updatedDoc.tipeTandaTangan,
              pejabatPenandatangan: updatedDoc.pejabatPenandatangan,
              tingkatKeamanan: updatedDoc.tingkatKeamanan,
              lokasiPenyimpanan: updatedDoc.lokasiPenyimpanan,
            }
          : a
      )
    );
    const updatedItem = updatedList.find((n) => n.id === naskahId);
    if (updatedItem) {
      markLocalNaskahPending(naskahId, 'upsert', true);
    }
    if (config.appsScriptUrl) {
      syncUpdateArsip(updatedDoc.nomorSuratResmi, updatedDoc, config).catch(() => {});
      if (updatedItem) {
        syncSavedNaskahToRemote(updatedItem);
      }
    } else if (updatedItem) {
      markLocalNaskahSynced(naskahId);
    }
  };

  const handleDeleteArsip = async (naskah: NaskahDinas) => {
    if (!currentUser) return;

    if (currentUser.role !== 'ADMIN' && currentUser.role !== 'ARSIPARIS') {
      showToast('✕ Hanya Administrator dan Arsiparis yang berwenang menghapus dokumen arsip.');
      return;
    }

    const hadLocalNaskah = naskahList.some((n) => n.id === naskah.id);
    if (hadLocalNaskah) {
      markLocalNaskahPending(naskah.id, 'upsert', true);
    }

    const nomorResmi = naskah.dokumenFinal?.nomorSuratResmi || naskah.nomorRegistrasi;

    // Kumpulkan seluruh file ID yang tersimpan di Google Drive (Folder Arsip dan Draft) sebelum dibersihkan
    const driveFileIds: (string | undefined)[] = [
      naskah.dokumenFinal?.driveFileId,
      naskah.driveDraftFileId,
      ...(naskah.riwayatVersi || []).map((v) => v.driveFileId),
    ].filter(Boolean);

    const rawResetList = deleteArsipItem(naskah.id, naskahList);
    // Bersihkan referensi file Drive yang ikut dihapus agar tidak meninggalkan tautan mati pada naskah
    const cleanedResetList = rawResetList.map((item) => {
      if (item.id !== naskah.id) return item;
      return {
        ...item,
        driveDraftFileId: undefined,
        driveDraftUrl: undefined,
        driveDraftFolderPath: undefined,
        riwayatVersi: (item.riwayatVersi || []).map((v) => ({
          ...v,
          driveFileId: undefined,
          driveUrl: undefined,
        })),
      };
    });
    setNaskahList(cleanedResetList);
    saveStoredNaskahList(cleanedResetList);

    const targetDriveId = naskah.dokumenFinal?.driveFileId;
    setArsipSheetList((prev) =>
      prev.filter(
        (a) =>
          a.nomorSuratResmi !== nomorResmi &&
          (!targetDriveId || a.driveFileId !== targetDriveId)
      )
    );
    if (targetDriveId) {
      setDriveFilesList((prev) => prev.filter((f) => f.fileId !== targetDriveId));
    }

    // Hapus di Google Spreadsheet Sheet ArsipDigital
    if (config.appsScriptUrl) {
      try {
        await syncDeleteArsip(nomorResmi, config);
      } catch {}
    }

    // Hapus file terkait di Google Drive
    const driveRes = await deleteDriveFilesSync(
      driveFileIds,
      {
        nomorIdentitas: nomorResmi,
        tipe: 'ARSIP',
        perihal: naskah.dokumenFinal?.perihal || naskah.perihal,
      },
      config,
      {
        nama: currentUser.nama,
        role: currentUser.role,
      }
    );

    // Sinkronkan status NaskahDinas yang dikembalikan ke Sheet NaskahDinas agar arsip terhapus tidak muncul kembali saat polling
    if (hadLocalNaskah) {
      const resetItem = cleanedResetList.find((item) => item.id === naskah.id);
      if (resetItem) {
        await syncSavedNaskahToRemote(resetItem);
      } else {
        markLocalNaskahSynced(naskah.id);
      }
    }

    // Catat ke audit log
    setRiwayatPenghapusanAudit((prev) => {
      const next = [driveRes.auditRecord, ...prev].slice(0, 100);
      try {
        localStorage.setItem(STORAGE_KEY_AUDIT_PENGHAPUSAN, JSON.stringify(next));
      } catch {}
      return next;
    });

    // Catat notifikasi aktivitas
    addActivityNotification({
      judul: `Arsip Dihapus: ${nomorResmi}`,
      deskripsi: `Arsip "${naskah.dokumenFinal?.perihal || naskah.perihal}" dihapus oleh ${currentUser.nama}. ${driveRes.deletedCount} file Google Drive dibersihkan.`,
      pelaku: currentUser.nama,
      rolePelaku: currentUser.role,
      nomorSurat: nomorResmi,
      tipeAktivitas: 'HAPUS_ARSIP',
      targetRoles: ['ADMIN', 'ARSIPARIS'],
    });

    if (!driveRes.success && driveFileIds.length > 0) {
      showToast(
        `⚠ Arsip dihapus dari database, namun pembersihan file Google Drive terkendala: ${driveRes.error || 'Periksa izin folder Drive'}`
      );
    } else {
      showToast(
        `✔ Arsip surat ${nomorResmi} & dokumen Google Drive (${driveRes.deletedCount} berkas) berhasil dihapus.`
      );
    }
  };

  const handleManualSync = async () => {
    if (!config.appsScriptUrl && !config.spreadsheetId) {
      showToast('⚠ URL Google Apps Script belum dikonfigurasi.');
      return;
    }
    setIsSyncing(true);
    const syncStartedAt = Date.now();
    try {
      const res = await fetchSpreadsheetData(config, currentUser);
      if (res.success) {
        if (res.nextNomorRegistrasi) {
          serverNextNomorRef.current = res.nextNomorRegistrasi;
        }
        if (res.remoteConfig && Object.keys(res.remoteConfig).length > 0) {
          setConfig((prev) => {
            const safeRemote: Partial<AppConfig> = {};
            const rc = res.remoteConfig!;
            if (rc.appsScriptUrl && isValidAppsScriptUrl(rc.appsScriptUrl)) {
              safeRemote.appsScriptUrl = normalizeAppsScriptUrl(rc.appsScriptUrl);
            }
            if (rc.nomorBaruMulaiDari && rc.nomorBaruMulaiDari > 0) safeRemote.nomorBaruMulaiDari = rc.nomorBaruMulaiDari;
            if (rc.kodeUnit && rc.kodeUnit.trim()) safeRemote.kodeUnit = rc.kodeUnit.trim();
            if (rc.whatsappAdmin && rc.whatsappAdmin.trim()) safeRemote.whatsappAdmin = rc.whatsappAdmin.trim();
            if (rc.enableMondayRule !== undefined) safeRemote.enableMondayRule = rc.enableMondayRule;
            if (rc.googleDriveFolderId && rc.googleDriveFolderId.trim()) safeRemote.googleDriveFolderId = rc.googleDriveFolderId.trim();
            if (rc.syncIntervalSeconds && rc.syncIntervalSeconds >= 5) safeRemote.syncIntervalSeconds = rc.syncIntervalSeconds;
            if (Array.isArray(rc.daftarTimKerja) && rc.daftarTimKerja.length > 0) safeRemote.daftarTimKerja = rc.daftarTimKerja;
            if (rc.pemetaanVerifikator && Object.keys(rc.pemetaanVerifikator).length > 0) safeRemote.pemetaanVerifikator = rc.pemetaanVerifikator;
            if (rc.lastConfigUpdate) safeRemote.lastConfigUpdate = rc.lastConfigUpdate;
            if (rc.updatedBy) safeRemote.updatedBy = rc.updatedBy;
            const merged = { ...prev, ...safeRemote };
            saveStoredConfig(merged);
            return merged;
          });
        }
        if (Array.isArray(res.suratList)) {
          setSuratList(res.suratList);
          saveStoredSuratList(res.suratList);
        }
        if (Array.isArray(res.naskahList)) {
          setNaskahList((prev) => {
            const merged = mergeRemoteNaskahPreservingLocalFiles(
              res.naskahList!,
              prev,
              config.googleDriveFolderId,
              pendingLocalNaskahRef.current,
              syncStartedAt
            );
            saveStoredNaskahList(merged);
            const newMap = new Map<string, NaskahDinas>();
            merged.forEach((item) => newMap.set(item.id, item));
            previousNaskahMapRef.current = newMap;
            return merged;
          });
        }
        if (Array.isArray(res.arsipList)) {
          setArsipSheetList(res.arsipList);
        }
        if (Array.isArray(res.driveFiles)) {
          setDriveFilesList(res.driveFiles);
        }
        if (Array.isArray(res.pegawaiList)) {
          setPegawaiList(res.pegawaiList);
          saveStoredPegawaiList(res.pegawaiList);
        }
        if (res.suratStatsSummary) {
          setSuratStatsSummary(res.suratStatsSummary);
        }
        if (Array.isArray(res.userList) && res.userList.length > 0) {
          setUserList(res.userList);
          saveStoredUserList(res.userList);
          setCurrentUser((curr) => {
            if (!curr) return null;
            const fresh = res.userList!.find(
              (u) => u.id === curr.id || u.username.toLowerCase() === curr.username.toLowerCase()
            );
            if (!fresh) {
              if (curr.role !== 'ADMIN') {
                clearAuthSessionStorage();
                setSessionExpiredMessage('Akun Anda tidak lagi terdaftar di database pengguna.');
                window.location.hash = '#/login';
                return null;
              }
              return curr;
            }
            if (fresh.statusAktif === false) {
              clearAuthSessionStorage();
              setSessionExpiredMessage('Akun Anda telah dinonaktifkan oleh Administrator.');
              window.location.hash = '#/login';
              return null;
            }
            const nextSafe = sanitizeUserForSession(fresh);
            const isUnchanged =
              curr.id === nextSafe.id &&
              curr.username === nextSafe.username &&
              curr.nama === nextSafe.nama &&
              curr.jabatan === nextSafe.jabatan &&
              curr.unitKerja === nextSafe.unitKerja &&
              curr.role === nextSafe.role &&
              curr.nip === nextSafe.nip &&
              curr.lingkupVerifikasi === nextSafe.lingkupVerifikasi &&
              curr.statusAktif === nextSafe.statusAktif &&
              (curr.allowedTabs || []).join(',') === (nextSafe.allowedTabs || []).join(',');
            return isUnchanged ? curr : nextSafe;
          });
        }
        if (res.referensiData && Object.keys(res.referensiData).length > 0) {
          setReferensiData((prev) => {
            const merged = normalizeReferensiData({
              ...prev,
              ...res.referensiData,
            });
            saveStoredReferensiData(merged);
            return merged;
          });
        }
        if (Array.isArray(res.activityLogs) && res.activityLogs.length > 0) {
          setNotifications((prevNotifs) => {
            const existingIds = new Set(prevNotifs.map((n) => n.id));
            const existingSignatures = new Set(
              prevNotifs.map((n) => `${n.tipeAktivitas}|${n.nomorRegistrasi || ''}|${n.nomorSurat || ''}|${n.waktu}`)
            );
            const mappedNew = res.activityLogs!
              .map((raw) => mapRemoteLogToNotifikasi(raw))
              .filter((n) => {
                if (existingIds.has(n.id)) return false;
                const sig = `${n.tipeAktivitas}|${n.nomorRegistrasi || ''}|${n.nomorSurat || ''}|${n.waktu}`;
                if (existingSignatures.has(sig)) return false;
                existingIds.add(n.id);
                existingSignatures.add(sig);
                return true;
              });
            if (mappedNew.length > 0) {
              const combined = [...mappedNew, ...prevNotifs].slice(0, 100);
              try {
                localStorage.setItem(STORAGE_KEY_NOTIFIKASI, JSON.stringify(combined));
              } catch {}
              return combined;
            }
            return prevNotifs;
          });
        }
        const archivedSyncedCount =
          (res.naskahList || []).filter((n) => isNaskahArchived(n)).length || res.arsipList?.length || 0;
        showToast(
          `✔ Sinkronisasi berhasil! ${res.suratList?.length ?? 0} surat, ${res.naskahList?.length ?? 0} naskah (${archivedSyncedCount} arsip) & ${res.userList?.length ?? 0} akun diperbarui.`
        );
      } else {
        showToast(`✕ Sinkronisasi gagal: ${res.error || 'Respon database tidak valid'}`);
      }
    } catch (err: any) {
      showToast(`✕ Kesalahan sinkronisasi: ${err.message || 'Gagal tersambung'}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleManualSyncUsers = async () => {
    if (!config.appsScriptUrl) {
      showToast('⚠ URL Google Apps Script belum dikonfigurasi.');
      return;
    }
    setIsSyncingUsers(true);
    try {
      const res = await fetchSpreadsheetData(config, currentUser);
      if (res.success && Array.isArray(res.userList) && res.userList.length > 0) {
        setUserList(res.userList);
        saveStoredUserList(res.userList);
        showToast(`✔ Berhasil menyinkronkan ${res.userList.length} akun pengguna dari database.`);
      } else {
        showToast('ℹ Tidak ada pembaruan akun tambahan dari database.');
      }
    } catch (err: any) {
      showToast(`✕ Gagal memuat pengguna: ${err.message || 'Error jaringan'}`);
    } finally {
      setIsSyncingUsers(false);
    }
  };

  const handleSaveUser = async (userToSave: UserProfile): Promise<boolean> => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      showToast('✕ Hanya Administrator yang berwenang mengelola akun pengguna.');
      return false;
    }

    const activeAdmins = userList.filter((u) => u.role === 'ADMIN' && u.statusAktif !== false);
    const existingTarget = userList.find(
      (u) => u.id === userToSave.id || u.username.toLowerCase() === userToSave.username.toLowerCase()
    );
    if (
      existingTarget &&
      existingTarget.role === 'ADMIN' &&
      existingTarget.statusAktif !== false &&
      activeAdmins.length <= 1 &&
      (userToSave.role !== 'ADMIN' || userToSave.statusAktif === false)
    ) {
      showToast('✕ Sistem harus memiliki minimal satu akun Administrator yang aktif.');
      return false;
    }

    const updated = addUserItem(userToSave, userList);
    setUserList(updated);
    saveStoredUserList(updated);

    if (
      currentUser &&
      (currentUser.id === userToSave.id || currentUser.username.toLowerCase() === userToSave.username.toLowerCase())
    ) {
      const safeUser = saveAuthSession(userToSave).user;
      setCurrentUser(safeUser);
    }

    try {
      if (config.appsScriptUrl) {
        const res = await syncSaveUser(userToSave, config);
        if (res.success) {
          showToast(`✔ Akun "${userToSave.nama}" berhasil disimpan ke Database.`);
          return true;
        }
        showToast(
          `⚠ Akun "${userToSave.nama}" disimpan lokal, namun sinkronisasi Database gagal: ${res.error || 'Respon ditolak'}`
        );
        return true;
      }
      showToast(`✔ Akun "${userToSave.nama}" disimpan.`);
      return true;
    } catch {
      showToast(`⚠ Akun "${userToSave.nama}" disimpan lokal (Database sedang offline).`);
      return true;
    }
  };

  const handleDeleteUser = async (userId: string, username: string): Promise<boolean> => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      showToast('✕ Hanya Administrator yang berwenang menghapus akun pengguna.');
      return false;
    }
    if (userId === currentUser.id || username.toLowerCase() === currentUser.username.toLowerCase()) {
      showToast('✕ Anda tidak dapat menghapus akun Administrator yang sedang aktif digunakan.');
      return false;
    }
    const targetUser = userList.find(
      (u) => u.id === userId || u.username.toLowerCase() === username.toLowerCase()
    );
    const activeAdmins = userList.filter((u) => u.role === 'ADMIN' && u.statusAktif !== false);
    if (targetUser && targetUser.role === 'ADMIN' && targetUser.statusAktif !== false && activeAdmins.length <= 1) {
      showToast('✕ Tidak dapat menghapus satu-satunya akun Administrator aktif.');
      return false;
    }

    const updated = deleteUserItem(userId, userList);
    setUserList(updated);
    saveStoredUserList(updated);

    try {
      if (config.appsScriptUrl) {
        const res = await syncDeleteUser(userId, username, config);
        if (res.success) {
          showToast(`✔ Akun "${username}" berhasil dihapus dari Database.`);
          return true;
        }
        showToast(
          `⚠ Akun "${username}" dihapus lokal, namun sinkronisasi Database gagal: ${res.error || 'Respon ditolak'}`
        );
        return true;
      }
      showToast(`✔ Akun "${username}" telah dihapus.`);
      return true;
    } catch {
      showToast(`⚠ Akun "${username}" dihapus lokal (Database sedang offline).`);
      return true;
    }
  };

  // ══════════════════════════════════════════════════════════════════
  // PENOMORAN SURAT HANDLERS (CRUD)
  // ══════════════════════════════════════════════════════════════════
  const handleUpdateSurat = (updated: SuratKeluar) => {
    if (!canManageRegisterRole(currentUser?.role)) {
      showToast('✕ Hanya Administrator dan Verifikator yang berwenang mengubah data Buku Register.');
      return;
    }
    const nextList = updateSuratItem(updated, suratList);
    setSuratList(nextList);
    if (config.appsScriptUrl) {
      syncUpdateSurat(updated, config).catch(() => {});
    }
    showToast(`✔ Surat urut #${updated.nomorUrut} (${updated.nomorSuratLengkap}) berhasil diperbarui.`);
  };

  const handleDeleteSurat = (item: SuratKeluar) => {
    if (!canManageRegisterRole(currentUser?.role)) {
      showToast('✕ Hanya Administrator dan Verifikator yang berwenang menghapus data Buku Register.');
      return;
    }
    const nextList = deleteSuratItem(item.id, suratList);
    setSuratList(nextList);
    if (config.appsScriptUrl) {
      syncDeleteSurat(item.nomorUrut, item.nomorSuratLengkap, config).catch(() => {});
    }
    showToast(`✔ Nomor surat #${item.nomorUrut} (${item.nomorSuratLengkap}) berhasil dihapus.`);
  };
  const handleSubmitSurat = async (
    payload: SubmitSuratPayload,
    simulateMonday: boolean
  ): Promise<boolean> => {
    if (currentUser?.role === 'VIEWER') {
      showToast('✕ Akun Viewer tidak diizinkan mengambil nomor surat.');
      return false;
    }

    const outcome = await submitSuratWithConflictResync(payload, config, suratList, simulateMonday, {
      authUser: currentUser,
    });
    setSuratList(outcome.updatedSuratList);
    saveStoredSuratList(outcome.updatedSuratList);

    if (outcome.fetchedData?.naskahList) {
      const mergedNaskah = mergeRemoteNaskahPreservingLocalFiles(
        outcome.fetchedData.naskahList,
        naskahList,
        config.googleDriveFolderId,
        pendingLocalNaskahRef.current,
        Date.now()
      );
      setNaskahList(mergedNaskah);
      saveStoredNaskahList(mergedNaskah);
    }
    if (outcome.fetchedData?.arsipList) {
      setArsipSheetList(outcome.fetchedData.arsipList);
    }

    if (outcome.ok && outcome.result.success && outcome.result.data) {
      setLastSubmittedSurat(outcome.result);
      setPreselectedKosong(null);

      if (outcome.resynced && outcome.previousOccupiedNomor) {
        showToast(
          `✔ Nomor #${outcome.previousOccupiedNomor} sudah terpakai pengguna lain. Sinkronisasi otomatis menerbitkan ${outcome.result.data.nomorSuratLengkap}!`
        );
      } else if (outcome.offlineFallback) {
        showToast(
          `⚠ Nomor ${outcome.result.data.nomorSuratLengkap} tersimpan lokal (sinkronisasi Database tertunda).`
        );
      } else {
        showToast(`✔ Nomor surat ${outcome.result.data.nomorSuratLengkap} berhasil diterbitkan!`);
      }
      return true;
    } else {
      showToast(`✕ Gagal: ${outcome.result.error || outcome.error || 'Terjadi kesalahan sistem'}`);
      return false;
    }
  };

  const handleOpenPrintReceiptForNaskah = (naskah: NaskahDinas) => {
    const built = buildSuratReceiptFromNaskah(naskah, suratList, config);
    setPrintReceiptData({
      surat: built.surat,
      naskahMeta: built.meta,
    });
  };

  const handleResetPenomoran = () => {
    setLastSubmittedSurat(null);
    setPreselectedKosong(null);
  };

  const handleClaimKosong = (item: SuratKeluar) => {
    if (currentUser?.role === 'VIEWER') {
      showToast('✕ Akun Viewer hanya memiliki akses baca dan tidak dapat mengklaim nomor kosong.');
      return;
    }
    setPreselectedKosong(item);
    setLastSubmittedSurat(null);
    if (currentUser?.allowedTabs.includes('pengajuan')) {
      handleNavigateTab('pengajuan');
      showToast(`✔ Memilih slot nomor kosong #${item.nomorUrut} (${item.nomorSuratLengkap}) untuk draf pengajuan`);
    } else if (currentUser?.allowedTabs.includes('penomoran')) {
      handleNavigateTab('penomoran', 'form');
      showToast(`✔ Memilih slot nomor kosong #${item.nomorUrut} (${item.nomorSuratLengkap}) pada formulir penomoran`);
    } else {
      handleNavigateTab('dashboard');
    }
  };

  const handleSaveConfig = async (
    newConfig: AppConfig,
    options?: { syncRemote?: boolean; silentToast?: boolean }
  ): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      const msg = 'Hanya Administrator yang berwenang mengubah konfigurasi sistem.';
      if (!options?.silentToast) showToast(`✕ ${msg}`);
      return { success: false, error: msg };
    }
    lastConfigMutationAtRef.current = Date.now();
    const normalizedUrl = newConfig.appsScriptUrl?.trim()
      ? normalizeAppsScriptUrl(newConfig.appsScriptUrl)
      : '';
    const updated: AppConfig = {
      ...newConfig,
      appsScriptUrl: normalizedUrl,
      lastConfigUpdate: new Date().toISOString(),
      updatedBy: currentUser?.nama || 'Admin',
    };
    setConfig(updated);
    saveStoredConfig(updated);
    if (options?.syncRemote !== false && !options?.silentToast) {
      showToast('✔ Pengaturan aplikasi berhasil disimpan secara lokal.');
    }

    let remoteResult: { success: boolean; error?: string } = { success: true };

    // Simpan ke Database Pengaturan (termasuk URL Apps Script)
    if (options?.syncRemote !== false) {
      if (!updated.appsScriptUrl) {
        remoteResult = { success: false, error: 'URL Google Apps Script belum dikonfigurasi.' };
      } else {
        configSaveInFlightRef.current = true;
        try {
          const res = await syncSaveSpreadsheetConfig(
            updated,
            currentUser ? { nama: currentUser.nama, role: currentUser.role } : undefined
          );
          if (res.success) {
            remoteResult = { success: true };
            if (!options?.silentToast) {
              showToast('✔ Pengaturan & URL Apps Script berhasil disimpan ke Database!');
            }
          } else {
            remoteResult = { success: false, error: res.error || 'Respon ditolak' };
            if (!options?.silentToast) {
              showToast(`⚠ Pengaturan lokal tersimpan, namun sinkronisasi ke Database gagal: ${remoteResult.error}`);
            }
          }
        } catch (err: any) {
          remoteResult = { success: false, error: err.message || 'Gagal tersambung' };
          if (!options?.silentToast) {
            showToast(`⚠ Disimpan lokal (Database offline: ${remoteResult.error})`);
          }
        } finally {
          lastConfigMutationAtRef.current = Date.now();
          configSaveInFlightRef.current = false;
        }
      }
    }

    addActivityNotification({
      judul: 'Konfigurasi Sistem Diperbarui',
      deskripsi: `Pengaturan database & sistem diperbarui oleh ${currentUser?.nama || 'Admin'}.`,
      pelaku: currentUser?.nama || 'Admin',
      rolePelaku: currentUser?.role || 'ADMIN',
      tipeAktivitas: 'PENGATURAN_UPDATE',
      targetRoles: ['ADMIN'],
    });

    return remoteResult;
  };

  const handleSaveReferensiData = async (
    nextData: ReferensiPedomanData,
    actionDescription?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (currentUser?.role !== 'ADMIN') {
      const errMsg = 'Hanya pengguna dengan role Admin yang berwenang mengelola konten Referensi & Pedoman.';
      showToast(`✕ ${errMsg}`);
      return { success: false, error: errMsg };
    }

    lastReferensiMutationAtRef.current = Date.now();
    const normalized = normalizeReferensiData(nextData);
    setReferensiData(normalized);
    saveStoredReferensiData(normalized);

    if (config.appsScriptUrl) {
      try {
        const res = await syncSaveReferensiData(
          normalized,
          config,
          currentUser ? { nama: currentUser.nama, role: currentUser.role } : undefined
        );
        lastReferensiMutationAtRef.current = Date.now();
        if (!res.success) {
          const errMsg = res.error || 'Gagal menyimpan data ke Database.';
          showToast(`✕ Sinkronisasi Database gagal: ${errMsg}`);
          return { success: false, error: errMsg };
        }
      } catch (err: any) {
        lastReferensiMutationAtRef.current = Date.now();
        const errMsg = err?.message || 'Gagal menghubungi Database.';
        showToast(`✕ Sinkronisasi Database gagal: ${errMsg}`);
        return { success: false, error: errMsg };
      }
    }

    if (actionDescription) {
      addActivityNotification({
        judul: 'Referensi & Pedoman Diperbarui',
        deskripsi: `${actionDescription} oleh ${currentUser.nama}.`,
        pelaku: currentUser.nama,
        rolePelaku: currentUser.role,
        tipeAktivitas: 'PENGATURAN_UPDATE',
        targetRoles: ['ADMIN'],
      });
    }

    return { success: true };
  };

  const handleRestoreData = (newList: SuratKeluar[]) => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      showToast('✕ Hanya Administrator yang berwenang memulihkan data sistem.');
      return;
    }
    setSuratList(newList);
    saveStoredSuratList(newList);
  };

  const handleResetData = () => {
    if (!currentUser || currentUser.role !== 'ADMIN') {
      showToast('✕ Hanya Administrator yang berwenang mereset data sistem.');
      return;
    }
    setSuratList(INITIAL_SURAT_LIST);
    saveStoredSuratList(INITIAL_SURAT_LIST);
    setNaskahList(INITIAL_NASKAH_LIST);
    saveStoredNaskahList(INITIAL_NASKAH_LIST);
    setConfig(DEFAULT_CONFIG);
    saveStoredConfig(DEFAULT_CONFIG);
    setLastSubmittedSurat(null);
    setPreselectedKosong(null);
  };

  // If NOT logged in, show Login Screen
  if (!currentUser) {
    return (
      <>
        <LoginScreen
          userList={userList}
          onLoginSuccess={handleLoginSuccess}
          config={config}
          onSyncUsers={handleManualSyncUsers}
          isSyncingUsers={isSyncingUsers}
          onOpenSetupDatabase={() => setShowSetupDatabase(true)}
          onUpgradeUserPassword={handleUpgradeUserPassword}
          sessionExpiredMessage={sessionExpiredMessage}
        />
        {showSetupDatabase && (
          <SetupDatabaseModal
            config={config}
            currentUser={null}
            onClose={() => setShowSetupDatabase(false)}
            onSyncComplete={(syncedSurat, syncedNaskah, syncedUsers) => {
              setSuratList(syncedSurat);
              saveStoredSuratList(syncedSurat);
              setNaskahList(syncedNaskah);
              saveStoredNaskahList(syncedNaskah);
              if (syncedUsers && syncedUsers.length > 0) {
                setUserList(syncedUsers);
                saveStoredUserList(syncedUsers);
              }
            }}
            onToast={showToast}
          />
        )}
      </>
    );
  }

  // Check if current user is permitted to view the activeTab
  const isTabPermitted = currentUser.allowedTabs.includes(activeTab);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 selection:bg-blue-100 selection:text-blue-900 font-sans">
      
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 transform -translate-x-1/2 z-[100] max-w-[calc(100vw-2rem)] bg-slate-950/95 text-white backdrop-blur-md px-4 sm:px-5 py-2.5 rounded-2xl shadow-2xl text-xs sm:text-sm font-semibold flex items-center gap-2.5 border border-white/10 animate-in fade-in slide-in-from-top-4 duration-200">
          <span
            className={`w-2 h-2 rounded-full animate-pulse shrink-0 ${
              toastMessage.startsWith('✕')
                ? 'bg-rose-400'
                : toastMessage.startsWith('⚠')
                ? 'bg-amber-400'
                : toastMessage.startsWith('ℹ')
                ? 'bg-blue-400'
                : 'bg-emerald-400'
            }`}
          />
          <span className="leading-snug">{toastMessage}</span>
        </div>
      )}

      {/* Main Header with Role Indicator & Switcher */}
      <Header
        activeTab={activeTab}
        setActiveTab={handleNavigateTab}
        onOpenSettings={currentUser.role === 'ADMIN' ? () => setShowSettings(true) : () => {}}
        onOpenSetupDatabase={currentUser.role === 'ADMIN' ? () => setShowSetupDatabase(true) : undefined}
        currentUser={currentUser}
        userList={userList}
        onSelectUser={handleSelectUserRole}
        onLogout={handleLogout}
        pendingVerifCount={pendingVerifCount}
        totalArsipCount={totalArsipCount}
        onSyncDatabase={handleManualSync}
        isSyncing={isSyncing}
        notifications={userFilteredNotifications}
        onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
        onMarkNotificationRead={handleMarkNotificationRead}
        onSelectNotification={(notif) => {
          if (notif.tipeAktivitas === 'UNGGAH_FINAL' || notif.tipeAktivitas === 'HAPUS_ARSIP') {
            if (currentUser.allowedTabs.includes('arsip')) {
              handleNavigateTab('arsip');
            }
          } else if (
            notif.tipeAktivitas === 'PENGAJUAN_DRAF' ||
            notif.tipeAktivitas === 'VERIFIKASI_SETUJU' ||
            notif.tipeAktivitas === 'VERIFIKASI_PERBAIKAN' ||
            notif.tipeAktivitas === 'VERIFIKASI_TOLAK' ||
            notif.tipeAktivitas === 'HAPUS_NASKAH'
          ) {
            if (currentUser.allowedTabs.includes('verifikasi')) {
              handleNavigateTab('verifikasi');
            } else if (currentUser.allowedTabs.includes('pengajuan')) {
              handleNavigateTab('pengajuan');
            }
          } else if (notif.tipeAktivitas === 'NOMOR_TERBIT') {
            if (currentUser.allowedTabs.includes('penomoran')) {
              handleNavigateTab('penomoran', 'register');
            }
          }
        }}
        syncIntervalSeconds={config.syncIntervalSeconds || 10}
      />

      {/* Main Content Area with Permission Guards */}
      <main className="flex-1 w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 xl:px-8 py-4 sm:py-5 lg:py-6">
        
        {/* Permission Guard Alert if User accesses unauthorized tab */}
        {!isTabPermitted && (
          <div className="bg-white p-8 rounded-2xl border border-red-200 shadow-sm text-center max-w-xl mx-auto space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Akses Dibatasi untuk Peran Ini</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Akun Anda sebagai <strong>{currentUser.jabatan}</strong> ({currentUser.nama}) tidak memiliki kewenangan untuk mengakses menu ini. Fitur ini dikhususkan bagi peran lain sesuai tata kelola SOP persuratan BPS.
            </p>
            <div className="pt-2">
              <button
                onClick={() => handleNavigateTab('dashboard')}
                className="px-4 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white text-xs font-bold cursor-pointer"
              >
                Kembali ke Dashboard
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: DASHBOARD MONITORING (Accessible by all roles) */}
        {isTabPermitted && activeTab === 'dashboard' && (
          <NaskahDashboard
            naskahList={visibleNaskahList}
            currentUser={currentUser}
            config={config}
            onNavigateTab={(tab) => handleNavigateTab(tab)}
            onSelectNaskahDetail={(item) => {
              if (
                item.status === 'PERLU_PERBAIKAN' &&
                (currentUser.role === 'ADMIN' ||
                  isNaskahOwnedByKonseptor(item, currentUser))
              ) {
                setSelectedForRevisi(item);
              } else if (currentUser.allowedTabs.includes('verifikasi')) {
                handleNavigateTab('verifikasi');
              } else if (currentUser.allowedTabs.includes('pengajuan')) {
                handleNavigateTab('pengajuan');
              } else {
                handleNavigateTab('dashboard');
              }
            }}
            onOpenSettings={currentUser.role === 'ADMIN' ? () => setShowSettings(true) : undefined}
            onOpenSetupDatabase={currentUser.role === 'ADMIN' ? () => setShowSetupDatabase(true) : undefined}
          />
        )}

        {/* TAB 2: PENGAJUAN DRAF NASKAH & TIMELINE PROGRES (Konseptor & Admin) */}
        {isTabPermitted && activeTab === 'pengajuan' && (
          <PengajuanDrafView
            currentUser={currentUser}
            suratList={suratList}
            naskahList={visibleNaskahList}
            pegawaiList={pegawaiList}
            preselectedKosong={preselectedKosong}
            config={config}
            onClearPreselectedKosong={() => setPreselectedKosong(null)}
            onSubmitDraf={handlePengajuanDraf}
            onNavigateToPedoman={() => handleNavigateTab('pedoman')}
            onOpenRevisiModal={(naskah) => setSelectedForRevisi(naskah)}
            onOpenUnggahFinalModal={(naskah) => setSelectedForFinal(naskah)}
            onTerbitkanNomorSurat={handleTerbitkanNomorSurat}
            onOpenPrintReceipt={handleOpenPrintReceiptForNaskah}
            onVerifikasiKeputusan={handleVerifikasiKeputusan}
            onBukaKembaliNaskah={handleBukaKembaliNaskah}
            onToast={showToast}
          />
        )}

        {/* TAB 3: MEJA VERIFIKASI (Verifikator Yun/Amanda/Rania/Vivi/Agus, Arsiparis, Admin) */}
        {isTabPermitted && activeTab === 'verifikasi' && (
          <VerifikasiView
            naskahList={visibleNaskahList}
            currentUser={currentUser}
            config={config}
            onVerifikasiKeputusan={handleVerifikasiKeputusan}
            onTerbitkanNomorSurat={handleTerbitkanNomorSurat}
            onOpenPrintReceipt={handleOpenPrintReceiptForNaskah}
            onBukaKembaliNaskah={handleBukaKembaliNaskah}
            onOpenRevisiModal={(naskah) => setSelectedForRevisi(naskah)}
            onOpenUnggahFinalModal={(naskah) => setSelectedForFinal(naskah)}
            onUpdateNaskah={handleUpdateNaskah}
            onDeleteNaskah={handleDeleteNaskah}
            onNavigateToPengajuan={currentUser.allowedTabs.includes('pengajuan') ? () => handleNavigateTab('pengajuan') : undefined}
            onOpenSetupDatabase={currentUser.role === 'ADMIN' ? () => setShowSetupDatabase(true) : undefined}
            onToast={showToast}
          />
        )}

        {/* TAB 4: ARSIP DIGITAL (All roles) */}
        {isTabPermitted && activeTab === 'arsip' && (
          <ArsipDigitalView
            naskahList={mergedNaskahForArsipView}
            arsipSheetRecords={isPrivilegedDriveRole ? arsipSheetList : []}
            driveFiles={isPrivilegedDriveRole ? driveFilesList : []}
            currentUser={currentUser}
            config={config}
            onUpdateArsip={handleUpdateArsip}
            onDeleteArsip={handleDeleteArsip}
            onOpenUnggahFinalModal={
              currentUser.role === 'ADMIN' ||
              currentUser.role === 'ARSIPARIS' ||
              currentUser.role === 'KONSEPTOR'
                ? (naskah) => setSelectedForFinal(naskah)
                : undefined
            }
            onBukaKembaliNaskah={handleBukaKembaliNaskah}
            onSyncArchive={handleManualSync}
            isSyncing={isSyncing}
            onToast={showToast}
          />
        )}

        {/* TAB 5: REFERENSI & PEDOMAN (All roles, Admin CRUD) */}
        {isTabPermitted && activeTab === 'pedoman' && (
          <PedomanReferensiView
            currentUser={currentUser}
            config={config}
            referensiData={referensiData}
            onSaveReferensiData={handleSaveReferensiData}
            onToast={showToast}
          />
        )}

        {/* TAB 6: PENOMORAN SURAT KELUAR (Konseptor, Arsiparis, Admin) */}
        {isTabPermitted && activeTab === 'penomoran' && (
          <div className="space-y-6">
            
            {/* Sub-Navigation for Penomoran Module */}
            <div className="bg-white p-2.5 sm:p-3 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
                <button
                  onClick={() => handleNavigateTab('penomoran', 'register')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    penomoranSubTab === 'register'
                      ? 'bg-[#0f4c82] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Buku Register</span>
                  <span className="px-1.5 py-0.2 rounded text-[10px] bg-slate-200 text-slate-700">
                    {suratList.length}
                  </span>
                </button>

                <button
                  onClick={() => handleNavigateTab('penomoran', 'kosong')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    penomoranSubTab === 'kosong'
                      ? 'bg-[#0f4c82] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>Nomor Kosong</span>
                  {emptyList.length > 0 && (
                    <span className="px-1.5 py-0.2 rounded text-[10px] bg-amber-500 text-white font-bold">
                      {emptyList.length}
                    </span>
                  )}
                </button>

                {currentUser.role !== 'VIEWER' && (
                  <button
                    onClick={() => handleNavigateTab('penomoran', 'form')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      penomoranSubTab === 'form'
                        ? 'bg-[#0f4c82] text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>Formulir Langsung</span>
                  </button>
                )}

                <button
                  onClick={() => handleNavigateTab('penomoran', 'stats')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    penomoranSubTab === 'stats'
                      ? 'bg-[#0f4c82] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>Statistik Nomor</span>
                </button>
              </div>

              <div className="text-[11px] text-slate-500 font-mono-tabular whitespace-nowrap">
                Unit: <strong>{!config.kodeUnit || config.kodeUnit.trim() === '6100' ? '61000' : config.kodeUnit.trim()}</strong>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <StatsBar
              stats={stats}
              nextNomor={nextNomorBaru}
              onFilterKosong={() => handleNavigateTab('penomoran', 'kosong')}
            />

            {/* Penomoran Sub-Views */}
            {penomoranSubTab === 'register' && (
              <RegisterTable
                suratList={scopedSuratListForRegister}
                config={config}
                currentUser={currentUser}
                onClaimKosong={canManageRegister ? handleClaimKosong : undefined}
                onUpdateSurat={canManageRegister ? handleUpdateSurat : undefined}
                onDeleteSurat={canManageRegister ? handleDeleteSurat : undefined}
                onToast={showToast}
              />
            )}

            {penomoranSubTab === 'kosong' && (
              <EmptyNumbersView
                emptyList={emptyList}
                onClaim={currentUser.role !== 'VIEWER' ? handleClaimKosong : undefined}
                onNavigateToForm={
                  currentUser.role !== 'VIEWER'
                    ? () => {
                        setLastSubmittedSurat(null);
                        setPreselectedKosong(null);
                        handleNavigateTab('penomoran', 'form');
                      }
                    : undefined
                }
              />
            )}

            {penomoranSubTab === 'form' && currentUser.role !== 'VIEWER' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8">
                  <LetterForm
                    onSubmit={handleSubmitSurat}
                    emptyList={emptyList}
                    preselectedKosong={preselectedKosong}
                    onClearPreselectedKosong={() => setPreselectedKosong(null)}
                    nextNomorBaru={nextNomorBaru}
                    currentUser={currentUser}
                    config={config}
                    pegawaiList={pegawaiList}
                  />
                </div>
                <div className="lg:col-span-4">
                  {lastSubmittedSurat?.data ? (
                    <ResultCard
                      surat={lastSubmittedSurat.data}
                      rootFolderId={config.googleDriveFolderId}
                      wasMondayPlaceholderCreated={lastSubmittedSurat.wasMondayPlaceholderCreated}
                      mondayPlaceholderNomor={lastSubmittedSurat.mondayPlaceholderNomor}
                      onReset={handleResetPenomoran}
                      onOpenPrint={() =>
                        lastSubmittedSurat?.data &&
                        setPrintReceiptData({
                          surat: lastSubmittedSurat.data,
                          naskahMeta: { sumber: 'LANGSUNG' },
                        })
                      }
                      onToast={showToast}
                    />
                  ) : (
                    <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#0f4c82] flex items-center justify-center mx-auto">
                        <FileText className="w-6 h-6" />
                      </div>
                      <h4 className="font-bold text-slate-800 text-sm">Formulir Nomor Surat Langsung</h4>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Gunakan formulir ini untuk penomoran langsung surat keluar. Untuk alur telaah resmi, gunakan menu <strong>Pengajuan Draf</strong>.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {penomoranSubTab === 'stats' && (
              <StatsAnalyticsView
                suratList={suratList}
                statsSummary={currentUser.role === 'KONSEPTOR' ? suratStatsSummary : null}
              />
            )}

          </div>
        )}

        {/* TAB 7: PENGELOLAAN PENGGUNA (Admin - Google Spreadsheet Sheet Pengguna) */}
        {isTabPermitted && activeTab === 'pengguna' && (
          <UserManagementView
            userList={userList}
            currentUser={currentUser}
            onSaveUser={handleSaveUser}
            onDeleteUser={handleDeleteUser}
            onSyncSpreadsheet={handleManualSyncUsers}
            isSyncing={isSyncingUsers}
          />
        )}

      </main>

      {/* Institutional Footer */}
      <footer className="mt-auto bg-white border-t border-slate-200 py-3.5 sm:py-4 pb-14 sm:pb-4 text-center text-xs text-slate-500">
        <div className="w-full max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 xl:px-8 flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:pr-44">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-0.5">
            <span className="font-semibold text-slate-700">Badan Pusat Statistik Provinsi Kalimantan Barat</span>
            <span className="text-slate-300">·</span>
            <span>Sekretariat TU Kepala</span>
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <span>Login: <strong>{currentUser.nama}</strong> ({currentUser.role})</span>
            <span className="text-slate-300">·</span>
            <span>Unit: {config.kodeUnit}</span>
            {currentUser.role === 'ADMIN' ? (
              <>
                <span className="text-slate-300">·</span>
                <a
                  href={`https://docs.google.com/spreadsheets/d/${config.spreadsheetId}/edit`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#1a6bb5] hover:underline flex items-center gap-1 font-medium whitespace-nowrap"
                >
                  <span>Buka Google Sheets</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            ) : (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-slate-500 font-medium">Tata Kelola Naskah Dinas Terpadu</span>
              </>
            )}
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Help */}
      <HelpFloatingButton whatsappPhone={config.whatsappAdmin} />

      {/* Modal Revisi Draf */}
      {selectedForRevisi && (
        <RevisiModal
          naskah={selectedForRevisi}
          onClose={() => setSelectedForRevisi(null)}
          onSubmitRevisi={handleSubmitRevisi}
          onToast={showToast}
        />
      )}

      {/* Modal Unggah Final PDF */}
      {selectedForFinal && (
        <UnggahFinalModal
          naskah={selectedForFinal}
          config={config}
          onClose={() => setSelectedForFinal(null)}
          onSubmitFinal={handleSubmitFinal}
          onToast={showToast}
        />
      )}

      {/* Settings Modal (Admin only) */}
      {showSettings && currentUser.role === 'ADMIN' && (
        <SettingsModal
          config={config}
          onSaveConfig={handleSaveConfig}
          onClose={() => setShowSettings(false)}
          onOpenSetupDatabase={() => {
            setShowSettings(false);
            setShowSetupDatabase(true);
          }}
          suratList={suratList}
          onRestoreData={handleRestoreData}
          onResetData={handleResetData}
          onToast={showToast}
          currentUser={currentUser}
          riwayatPenghapusanAudit={riwayatPenghapusanAudit}
        />
      )}

      {/* Setup Database Google Spreadsheet Modal (Admin only) */}
      {showSetupDatabase && currentUser.role === 'ADMIN' && (
        <SetupDatabaseModal
          config={config}
          currentUser={currentUser}
          onClose={() => setShowSetupDatabase(false)}
          onSyncComplete={(syncedSurat, syncedNaskah, syncedUsers) => {
            setSuratList(syncedSurat);
            saveStoredSuratList(syncedSurat);
            setNaskahList(syncedNaskah);
            saveStoredNaskahList(syncedNaskah);
            if (syncedUsers && syncedUsers.length > 0) {
              setUserList(syncedUsers);
              saveStoredUserList(syncedUsers);
            }
          }}
          onToast={showToast}
        />
      )}

      {/* Print Receipt Modal for Penomoran & Pengajuan Draf */}
      {printReceiptData && (
        <PrintReceiptModal
          surat={printReceiptData.surat}
          config={config}
          naskahMeta={printReceiptData.naskahMeta}
          onClose={() => setPrintReceiptData(null)}
          onToast={showToast}
        />
      )}

    </div>
  );
}
