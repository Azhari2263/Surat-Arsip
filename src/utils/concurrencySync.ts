import { AppConfig, SubmitResult, SubmitSuratPayload, SuratKeluar, UserProfile } from '../types';
import {
  fetchSpreadsheetData,
  syncSubmitSurat,
  SyncSubmitSuratResult,
} from './apiSync';
import { extractYearFromSurat, processSubmitSurat, saveStoredSuratList } from './storage';

export interface ConcurrentSubmitOutcome {
  ok: boolean;
  conflict?: boolean;
  resynced?: boolean;
  syncedRemote?: boolean;
  offlineFallback?: boolean;
  previousOccupiedNomor?: number;
  updatedSuratList: SuratKeluar[];
  result: SubmitResult;
  fetchedData?: Awaited<ReturnType<typeof fetchSpreadsheetData>>;
  warning?: string;
  error?: string;
}

export interface ConcurrentSubmitDeps {
  syncSubmitSuratFn?: typeof syncSubmitSurat;
  fetchSpreadsheetDataFn?: typeof fetchSpreadsheetData;
  processSubmitFn?: typeof processSubmitSurat;
  saveListFn?: typeof saveStoredSuratList;
  authUser?: UserProfile | null;
}

/**
 * Mengajukan penerbitan nomor surat dengan proteksi anti-race condition:
 * - Mengirim expectedNomorUrut ke GAS Web App (yang memakai LockService.getScriptLock())
 * - Jika server mendeteksi nomor sudah terpakai/diklaim sesaat sebelum penyimpanan (`conflict` / `busy`),
 *   frontend otomatis melakukan sinkronisasi ulang dari Spreadsheet (`fetchSpreadsheetData`).
 * - Untuk mode `baru`, sistem otomatis mencoba ulang sekali dengan nomor urut baru yang bebas tabrakan.
 * - Untuk mode `kosong`, sistem membatalkan klaim ganda dan memperbarui daftar slot kosong.
 */
export async function submitSuratWithConflictResync(
  payload: SubmitSuratPayload,
  config: AppConfig,
  currentSuratList: SuratKeluar[],
  simulateMonday: boolean = false,
  deps?: ConcurrentSubmitDeps
): Promise<ConcurrentSubmitOutcome> {
  const syncSubmitFn = deps?.syncSubmitSuratFn || syncSubmitSurat;
  const fetchFn = deps?.fetchSpreadsheetDataFn || fetchSpreadsheetData;
  const processFn = deps?.processSubmitFn || processSubmitSurat;
  const saveFn = deps?.saveListFn || saveStoredSuratList;

  const firstAttempt = processFn(payload, config, currentSuratList, simulateMonday);
  if (!firstAttempt.result.success || !firstAttempt.result.data) {
    return {
      ok: false,
      updatedSuratList: currentSuratList,
      result: firstAttempt.result,
      error: firstAttempt.result.error,
    };
  }

  // Jika mode offline / Apps Script belum dikonfigurasi
  if (!config.appsScriptUrl) {
    return {
      ok: true,
      syncedRemote: false,
      resynced: false,
      updatedSuratList: firstAttempt.updatedList,
      result: firstAttempt.result,
    };
  }

  const expectedNomor = firstAttempt.result.data.nomorUrut;
  const remoteRes: SyncSubmitSuratResult = await syncSubmitFn(firstAttempt.result.data, config, {
    isKosongMode: payload.isKosongMode,
    nomorUrutKosong: payload.nomorUrutKosong,
    expectedNomorUrut: expectedNomor,
  });

  if (remoteRes.success) {
    return {
      ok: true,
      syncedRemote: true,
      resynced: false,
      updatedSuratList: firstAttempt.updatedList,
      result: firstAttempt.result,
    };
  }

  // Jika terjadi tabrakan nomor urut atau antrean lock sibuk di server -> Resync otomatis!
  if (remoteRes.conflict || remoteRes.busy) {
    const pullRes = await fetchFn(config, deps?.authUser);
    let syncedList: SuratKeluar[] =
      pullRes.success && Array.isArray(pullRes.suratList)
        ? [...pullRes.suratList]
        : [...currentSuratList];

    // Guard tambahan jika data tarikan belum memuat baris occupiedNomor atau masih menandai slot kosong (terpisah per tahun)
    const occupied = remoteRes.occupiedNomor ?? expectedNomor;
    const targetYear = extractYearFromSurat(firstAttempt.result.data);
    if (payload.isKosongMode && payload.nomorUrutKosong) {
      syncedList = syncedList.map((s) => {
        if (Number(s.nomorUrut) !== Number(payload.nomorUrutKosong) || s.status !== 'KOSONG') {
          return s;
        }
        const sYear = extractYearFromSurat(s);
        if (targetYear !== null && sYear !== null && sYear !== targetYear) return s;
        return { ...s, status: 'LENGKAP', perihal: s.perihal || '(Sudah diklaim pengguna lain)' };
      });
      saveFn(syncedList);
      return {
        ok: false,
        conflict: true,
        resynced: true,
        updatedSuratList: syncedList,
        fetchedData: pullRes.success ? pullRes : undefined,
        result: {
          success: false,
          error:
            remoteRes.error ||
            `Slot nomor kosong #${payload.nomorUrutKosong} baru saja diklaim pengguna lain. Data telah disinkronkan ulang.`,
        },
        error: remoteRes.error,
      };
    }

    const existsInTargetYear = (no: number) =>
      syncedList.some(
        (s) =>
          Number(s.nomorUrut) === no &&
          (targetYear === null || extractYearFromSurat(s) === targetYear)
      );

    if (occupied && !existsInTargetYear(occupied)) {
      syncedList.push({
        ...firstAttempt.result.data,
        id: `sync-occupied-${targetYear ?? 'x'}-${occupied}-${Date.now()}`,
        nomorUrut: occupied,
        perihal: '(Terpakai pengguna lain)',
      });
    }
    if (
      remoteRes.serverNextNomor &&
      remoteRes.serverNextNomor > 1 &&
      !syncedList.some(
        (s) =>
          Number(s.nomorUrut) >= remoteRes.serverNextNomor! - 1 &&
          (targetYear === null || extractYearFromSurat(s) === targetYear)
      )
    ) {
      const prevNo = remoteRes.serverNextNomor - 1;
      syncedList.push({
        ...firstAttempt.result.data,
        id: `sync-prev-${targetYear ?? 'x'}-${prevNo}-${Date.now()}`,
        nomorUrut: prevNo,
        perihal: '(Terpakai pengguna lain)',
      });
    }

    const retryAttempt = processFn(payload, config, syncedList, simulateMonday);
    if (!retryAttempt.result.success || !retryAttempt.result.data) {
      saveFn(syncedList);
      return {
        ok: false,
        conflict: true,
        resynced: true,
        updatedSuratList: syncedList,
        fetchedData: pullRes.success ? pullRes : undefined,
        result: retryAttempt.result,
        error: retryAttempt.result.error,
      };
    }

    const retryRemoteRes = await syncSubmitFn(retryAttempt.result.data, config, {
      isKosongMode: false,
      nomorUrutKosong: null,
      expectedNomorUrut: retryAttempt.result.data.nomorUrut,
    });

    if (retryRemoteRes.success) {
      return {
        ok: true,
        resynced: true,
        syncedRemote: true,
        previousOccupiedNomor: occupied,
        updatedSuratList: retryAttempt.updatedList,
        fetchedData: pullRes.success ? pullRes : undefined,
        result: retryAttempt.result,
      };
    }

    if (retryRemoteRes.conflict || retryRemoteRes.busy) {
      // Rollback ke list hasil sinkronisasi terakhir agar tidak terjadi nomor ganda di UI
      saveFn(syncedList);
      return {
        ok: false,
        conflict: true,
        resynced: true,
        updatedSuratList: syncedList,
        fetchedData: pullRes.success ? pullRes : undefined,
        result: {
          success: false,
          error:
            retryRemoteRes.error ||
            'Antrean penomoran sedang padat. Daftar nomor sudah disinkronkan ulang, silakan kirim ulang.',
        },
        error: retryRemoteRes.error,
      };
    }

    return {
      ok: true,
      resynced: true,
      syncedRemote: false,
      offlineFallback: true,
      previousOccupiedNomor: occupied,
      updatedSuratList: retryAttempt.updatedList,
      fetchedData: pullRes.success ? pullRes : undefined,
      result: retryAttempt.result,
      warning: retryRemoteRes.error,
    };
  }

  // Error jaringan non-konflik: pertahankan fallback lokal yang sudah tersimpan oleh processSubmitFn
  return {
    ok: true,
    syncedRemote: false,
    offlineFallback: true,
    updatedSuratList: firstAttempt.updatedList,
    result: firstAttempt.result,
    warning: remoteRes.error,
  };
}
