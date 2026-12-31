import React, { useState, useMemo, useEffect } from 'react';
import {
  Archive,
  Search,
  Filter,
  Download,
  FileText,
  Calendar,
  Building,
  ShieldCheck,
  Eye,
  CheckCircle2,
  ExternalLink,
  Layers,
  Sparkles,
  Edit3,
  Trash2,
  X,
  Save,
  AlertTriangle,
  Upload,
  Copy,
  Check,
  Folder,
  RefreshCw,
} from 'lucide-react';
import { AppConfig, ArsipDigitalRecord, DokumenFinal, DriveArchiveFile, NaskahDinas, UserProfile } from '../types';
import { TIM_KERJA_OPTIONS } from '../data/bpsClassifications';
import { formatTanggalIndo, localDateInputValue } from '../utils/storage';
import {
  getDriveFolderUrl,
  generateFinalArsipFileName,
  extractTahun,
  extractBulanFolder,
  DirectFileInput,
  resolveDirectFileAccess,
  triggerDirectDownload,
} from '../utils/googleDriveSync';
import { FilePreviewModal } from './FilePreviewModal';
import { PaginationControls, paginateItems } from './PaginationControls';
import {
  isNaskahArchived,
  isNaskahNumberIssued,
  isNaskahOwnedByKonseptor,
} from '../utils/naskahStorage';
import { escapeCsvCell } from '../utils/securityHelpers';

interface ArsipDigitalViewProps {
  naskahList: NaskahDinas[];
  arsipSheetRecords?: ArsipDigitalRecord[];
  driveFiles?: DriveArchiveFile[];
  currentUser?: UserProfile | null;
  config?: AppConfig;
  onUpdateArsip?: (naskahId: string, updatedDoc: DokumenFinal) => void;
  onDeleteArsip?: (naskah: NaskahDinas) => void;
  onOpenUnggahFinalModal?: (naskah: NaskahDinas) => void;
  onBukaKembaliNaskah?: (naskahId: string, alasan: string) => void;
  onSyncArchive?: () => void;
  isSyncing?: boolean;
  onToast: (msg: string) => void;
}

export const ArsipDigitalView: React.FC<ArsipDigitalViewProps> = ({
  naskahList,
  currentUser,
  config,
  onUpdateArsip,
  onDeleteArsip,
  onOpenUnggahFinalModal,
  onSyncArchive,
  isSyncing,
  onToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterUnit, setFilterUnit] = useState('all');
  const [filterTipeTtd, setFilterTipeTtd] = useState('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [selectedDoc, setSelectedDoc] = useState<NaskahDinas | null>(null);
  const [previewFile, setPreviewFile] = useState<DirectFileInput | null>(null);
  const [showSelectNaskahModal, setShowSelectNaskahModal] = useState(false);

  // CRUD Modals State
  const [editingDoc, setEditingDoc] = useState<NaskahDinas | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<NaskahDinas | null>(null);

  // Edit form state
  const [editPejabat, setEditPejabat] = useState('');
  const [editTanggal, setEditTanggal] = useState('');
  const [editTipeTtd, setEditTipeTtd] = useState<'TTE' | 'KONVENSIONAL'>('TTE');
  const [editKeamanan, setEditKeamanan] = useState<'Biasa' | 'Terbatas' | 'Rahasia' | 'Sangat Rahasia'>('Biasa');
  const [editLokasi, setEditLokasi] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyNomorSurat = async (nomorSurat: string, id: string) => {
    if (!nomorSurat) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(nomorSurat);
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2500);
        onToast('Nomor surat berhasil disalin');
      } else {
        onToast('⚠ Clipboard tidak tersedia di browser ini.');
      }
    } catch {
      onToast('⚠ Gagal menyalin nomor surat ke clipboard.');
    }
  };

  // Submissions ready for final archive upload
  const readyForArchiveList = useMemo(() => {
    return naskahList.filter((n) => {
      const isIssued = isNaskahNumberIssued(n);
      if (!isIssued) return false;
      if (currentUser?.role === 'ADMIN' || currentUser?.role === 'ARSIPARIS') return true;
      if (currentUser?.role === 'KONSEPTOR') {
        return isNaskahOwnedByKonseptor(n, currentUser);
      }
      return false;
    });
  }, [naskahList, currentUser]);

  const handleOpenUploadFlow = () => {
    if (!onOpenUnggahFinalModal) return;
    if (readyForArchiveList.length === 0) {
      onToast('ℹ Tidak ada pengajuan yang siap diarsipkan. Pastikan draf telah diverifikasi dan nomor surat telah diterbitkan.');
      return;
    }
    if (readyForArchiveList.length === 1) {
      onOpenUnggahFinalModal(readyForArchiveList[0]);
      return;
    }
    setShowSelectNaskahModal(true);
  };

  // Documents with SELESAI_ARSIP or FINAL_DIARSIPKAN status (defensively build fallback dokumenFinal if omitted by Sheets cell size limit)
  const allArchivedItems = useMemo(() => {
    return naskahList
      .filter((n) => isNaskahArchived(n))
      .map((n) => {
        if (n.dokumenFinal) return n;
        const nomorResmi = n.nomorSuratDipesan || n.nomorRegistrasi;
        const tglPenetapan = n.tanggalSurat || n.tanggalPengajuan || '';
        return {
          ...n,
          dokumenFinal: {
            nomorSuratResmi: nomorResmi,
            perihal: n.perihal,
            jenisNaskah: n.jenisNaskah,
            unitKerja: n.unitKerja,
            tanggalPenetapan: tglPenetapan,
            tipeTandaTangan: 'TTE' as const,
            pejabatPenandatangan: 'Kepala BPS Provinsi Kalimantan Barat',
            namaFile: generateFinalArsipFileName(nomorResmi, n.perihal, tglPenetapan || n.waktuUpdate || ''),
            ukuranFile: 0,
            waktuUnggah: n.waktuUpdate || n.tanggalPengajuan || '',
            klasifikasiArsip: n.klasifikasiArsip || '-',
            kodeUnitArsip: config?.kodeUnit || '6100',
            tingkatKeamanan: 'Biasa' as const,
            lokasiPenyimpanan: 'Google Drive Arsip Digital',
          },
        };
      });
  }, [naskahList, config?.kodeUnit]);

  const unitFilterOptions = useMemo(() => {
    const base =
      config?.daftarTimKerja && config.daftarTimKerja.length > 0
        ? config.daftarTimKerja
        : TIM_KERJA_OPTIONS;
    const set = new Set<string>(base);
    allArchivedItems.forEach((item) => {
      if (item.unitKerja && item.unitKerja.trim()) {
        set.add(item.unitKerja.trim());
      }
    });
    return Array.from(set);
  }, [config?.daftarTimKerja, allArchivedItems]);

  const arsipList = useMemo(() => {
    return allArchivedItems.filter((n) => {
      if (filterUnit !== 'all' && n.unitKerja !== filterUnit) return false;
      if (filterTipeTtd !== 'all' && n.dokumenFinal?.tipeTandaTangan !== filterTipeTtd) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchNo = (n.dokumenFinal?.nomorSuratResmi || '').toLowerCase().includes(q);
        const matchReg = (n.nomorRegistrasi || '').toLowerCase().includes(q);
        const matchPerihal = (n.perihal || '').toLowerCase().includes(q);
        const matchPejabat = (n.dokumenFinal?.pejabatPenandatangan || '').toLowerCase().includes(q);
        const matchKonseptor = (n.namaKonseptor || '').toLowerCase().includes(q);
        const matchKlasif = (n.klasifikasiArsip || '').toLowerCase().includes(q);
        const matchFile = (n.dokumenFinal?.namaFile || '').toLowerCase().includes(q);
        return matchNo || matchReg || matchPerihal || matchPejabat || matchKonseptor || matchKlasif || matchFile;
      }

      return true;
    });
  }, [allArchivedItems, filterUnit, filterTipeTtd, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filterUnit, filterTipeTtd, searchQuery, pageSize]);

  const { pagedItems: paginatedArsip, safePage } = useMemo(
    () => paginateItems(arsipList, currentPage, pageSize),
    [arsipList, currentPage, pageSize]
  );

  const countTTE = arsipList.filter((a) => a.dokumenFinal?.tipeTandaTangan === 'TTE').length;
  const countManual = arsipList.filter((a) => a.dokumenFinal?.tipeTandaTangan === 'KONVENSIONAL').length;

  const canAccessDriveArchive =
    currentUser?.role === 'ADMIN' || currentUser?.role === 'ARSIPARIS';

  const buildDirectFile = (doc: DokumenFinal): DirectFileInput => ({
    name: doc.namaFile || 'dokumen-arsip.pdf',
    type: 'application/pdf',
    size: doc.ukuranFile,
    dataUrl: doc.dataUrl,
    ...(canAccessDriveArchive
      ? {
          driveFileId: doc.driveFileId,
          driveUrl: doc.driveUrl,
        }
      : {}),
  });

  const handleOpenArchiveFile = (doc: DokumenFinal) => {
    if (!canAccessDriveArchive && !doc.dataUrl) {
      onToast(
        '⚠ Akses langsung ke berkas arsip internal dibatasi untuk peran ini. Hubungi Administrator atau Arsiparis.'
      );
      return;
    }
    const fileInput = buildDirectFile(doc);
    const access = resolveDirectFileAccess(fileInput, config?.googleDriveFolderId);
    if (!access.hasAnyAccess) {
      onToast(
        '⚠ Berkas file arsip belum tersinkronisasi ke Google Drive (ID File tidak ditemukan). Silakan klik "Segarkan Arsip" atau pastikan Web App Apps Script terbaru sudah di-deploy.'
      );
      return;
    }
    setPreviewFile(fileInput);
  };

  const handleDownloadArchiveFile = (doc: DokumenFinal) => {
    if (!canAccessDriveArchive && !doc.dataUrl) {
      onToast(
        '⚠ Unduhan langsung berkas arsip internal dibatasi untuk peran ini. Hubungi Administrator atau Arsiparis.'
      );
      return;
    }
    const fileInput = buildDirectFile(doc);
    const result = triggerDirectDownload(fileInput, config?.googleDriveFolderId);
    if (result.ok) {
      onToast(`✔ Mengunduh berkas ${fileInput.name}`);
    } else {
      onToast(
        '⚠ File tidak dapat diunduh karena berkas lokal maupun File ID Google Drive belum tersedia.'
      );
    }
  };

  const canManage = (_item: NaskahDinas): boolean => {
    if (!currentUser) return false;
    return currentUser.role === 'ADMIN' || currentUser.role === 'ARSIPARIS';
  };

  const handleStartEdit = (item: NaskahDinas) => {
    if (!item.dokumenFinal) return;
    setEditingDoc(item);
    setEditPejabat(item.dokumenFinal.pejabatPenandatangan || '');
    setEditTanggal(item.dokumenFinal.tanggalPenetapan || '');
    setEditTipeTtd(item.dokumenFinal.tipeTandaTangan || 'TTE');
    setEditKeamanan(item.dokumenFinal.tingkatKeamanan || 'Biasa');
    setEditLokasi(item.dokumenFinal.lokasiPenyimpanan || 'Cloud Repository BPS');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc || !editingDoc.dokumenFinal) return;

    const updatedDoc: DokumenFinal = {
      ...editingDoc.dokumenFinal,
      pejabatPenandatangan: editPejabat.trim() || editingDoc.dokumenFinal.pejabatPenandatangan,
      tanggalPenetapan: editTanggal.trim() || editingDoc.dokumenFinal.tanggalPenetapan,
      tipeTandaTangan: editTipeTtd,
      tingkatKeamanan: editKeamanan,
      lokasiPenyimpanan: editLokasi.trim() || 'Cloud Repository BPS',
    };

    if (onUpdateArsip) {
      onUpdateArsip(editingDoc.id, updatedDoc);
    }

    if (selectedDoc?.id === editingDoc.id) {
      setSelectedDoc({
        ...editingDoc,
        dokumenFinal: updatedDoc,
      });
    }

    setEditingDoc(null);
    onToast(`✔ Metadata arsip ${updatedDoc.nomorSuratResmi} berhasil diperbarui!`);
  };

  const handleConfirmDelete = () => {
    if (!deletingDoc) return;
    if (onDeleteArsip) {
      onDeleteArsip(deletingDoc);
    }
    if (selectedDoc?.id === deletingDoc.id) {
      setSelectedDoc(null);
    }
    setDeletingDoc(null);
  };

  const exportArsipCSV = () => {
    const headers = [
      'Nomor Surat Resmi',
      'Jenis Naskah',
      'Perihal',
      'Unit Kerja',
      'Tanggal Penetapan',
      'Metode TTD',
      'Pejabat Penandatangan',
      'Klasifikasi Arsip',
      'Nama Berkas PDF',
    ];

    const rows = arsipList.map((item) => [
      escapeCsvCell(item.dokumenFinal?.nomorSuratResmi || ''),
      escapeCsvCell(item.jenisNaskah),
      escapeCsvCell(item.perihal),
      escapeCsvCell(item.unitKerja),
      escapeCsvCell(item.dokumenFinal?.tanggalPenetapan || ''),
      escapeCsvCell(item.dokumenFinal?.tipeTandaTangan || ''),
      escapeCsvCell(item.dokumenFinal?.pejabatPenandatangan || ''),
      escapeCsvCell(item.klasifikasiArsip),
      escapeCsvCell(item.dokumenFinal?.namaFile || ''),
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Daftar_Arsip_Digital_BPS_Kalbar_${localDateInputValue()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    onToast('✔ Daftar arsip digital berhasil diekspor ke CSV!');
  };

  return (
    <div className="space-y-5">
      
      {/* Top Banner */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-sm flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3.5">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#0f4c82] text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
            <Archive className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 font-heading">
                Pusat Penyimpanan Arsip Digital Naskah Dinas
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-50 text-teal-800 border border-teal-200 font-mono-tabular whitespace-nowrap">
                {arsipList.length} Dokumen Sah
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 max-w-2xl leading-relaxed">
              Repositori permanen naskah dinas resmi BPS Provinsi Kalimantan Barat tersimpan terorganisir di Google Drive & tercatat di Database.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full xl:w-auto xl:justify-end shrink-0">
          {onSyncArchive && (
            <button
              type="button"
              onClick={onSyncArchive}
              disabled={isSyncing}
              className="flex-1 sm:flex-none justify-center px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap transition-colors disabled:opacity-50"
              title="Muat ulang daftar arsip dari Database"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#0f4c82] shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Menyinkronkan...' : 'Segarkan Arsip'}</span>
            </button>
          )}

          {canAccessDriveArchive && (
            <a
              href={getDriveFolderUrl(config?.googleDriveFolderId)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 sm:flex-none justify-center px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#0f4c82] border border-blue-200 font-semibold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap transition-colors"
              title="Buka Folder Induk Google Drive"
            >
              <Folder className="w-3.5 h-3.5 text-[#0f4c82] shrink-0" />
              <span>Folder Google Drive</span>
              <ExternalLink className="w-3 h-3 text-[#0f4c82] shrink-0" />
            </a>
          )}

          {onOpenUnggahFinalModal && (
            <button
              onClick={handleOpenUploadFlow}
              className="flex-1 sm:flex-none justify-center px-3 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#0a335a] text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap transition-colors"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>Unggah Dokumen Final ke Arsip</span>
            </button>
          )}

          <button
            onClick={exportArsipCSV}
            className="flex-1 sm:flex-none px-3 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 text-white font-semibold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap justify-center transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Ekspor CSV</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs min-w-0">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">Total Arsip Digital</div>
          <div className="text-lg sm:text-xl xl:text-2xl font-black text-slate-900 font-mono-tabular mt-1">{arsipList.length} Berkas</div>
        </div>
        <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 shadow-xs min-w-0">
          <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider truncate">Tanda Tangan TTE</div>
          <div className="text-lg sm:text-xl xl:text-2xl font-black text-emerald-900 font-mono-tabular mt-1">{countTTE} Dokumen</div>
        </div>
        <div className="p-3.5 sm:p-4 rounded-2xl bg-blue-50/70 border border-blue-200 shadow-xs min-w-0">
          <div className="text-[11px] font-bold text-blue-800 uppercase tracking-wider truncate">Tanda Tangan Basah / Scan</div>
          <div className="text-lg sm:text-xl xl:text-2xl font-black text-blue-900 font-mono-tabular mt-1">{countManual} Dokumen</div>
        </div>
        <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/90 shadow-xs min-w-0">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">Format Standar</div>
          <div className="text-lg sm:text-xl xl:text-2xl font-black text-slate-900 font-mono-tabular mt-1">PDF Standar</div>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Cari nomor naskah, perihal, pejabat, konseptor, klasifikasi arsip..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-10 pr-4 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white text-slate-800 placeholder:text-slate-400 focus:border-[#0f4c82] focus:ring-2 focus:ring-[#0f4c82]/20 outline-none transition-all"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <select
            value={filterUnit}
            onChange={(e) => setFilterUnit(e.target.value)}
            className="h-10 px-3.5 text-xs font-medium rounded-xl border border-slate-300 bg-white text-slate-700 outline-none focus:border-[#0f4c82] focus:ring-2 focus:ring-[#0f4c82]/20 transition-all cursor-pointer flex-1 sm:flex-none"
          >
            <option value="all">Semua Unit Kerja</option>
            {unitFilterOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={filterTipeTtd}
            onChange={(e) => setFilterTipeTtd(e.target.value)}
            className="h-10 px-3.5 text-xs font-medium rounded-xl border border-slate-300 bg-white text-slate-700 outline-none focus:border-[#0f4c82] focus:ring-2 focus:ring-[#0f4c82]/20 transition-all cursor-pointer flex-1 sm:flex-none"
          >
            <option value="all">Semua Jenis TTD</option>
            <option value="TTE">TTE Elektronik BSrE</option>
            <option value="KONVENSIONAL">Konvensional Basah</option>
          </select>
        </div>
      </div>

      {/* Grid of Archive Cards */}
      {arsipList.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
          <Archive className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-800">Belum Ada Dokumen dalam Arsip Digital</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Naskah dinas yang telah disetujui verifikator dan ditandatangani pimpinan dapat diunggah softcopy PDF-nya untuk diarsipkan di sini.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginatedArsip.map((item) => {
            const doc = item.dokumenFinal!;
            const isTte = doc.tipeTandaTangan === 'TTE';
            const userCanManage = canManage(item);

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4 relative overflow-hidden"
              >
                <div className={`absolute top-0 left-0 right-0 h-1 ${
                  isTte ? 'bg-gradient-to-r from-emerald-500 to-teal-500' : 'bg-gradient-to-r from-blue-500 to-indigo-500'
                }`} />

                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono-tabular font-bold text-sm text-[#0f4c82] break-all">
                        {doc.nomorSuratResmi}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCopyNomorSurat(doc.nomorSuratResmi, item.id);
                        }}
                        className="px-1.5 py-0.5 bg-blue-50 hover:bg-blue-100 text-[#0f4c82] border border-blue-200 rounded text-[10px] font-sans font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        title="Salin Nomor Surat ke Clipboard"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Salin</span>
                          </>
                        )}
                      </button>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                      isTte ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                    }`}>
                      {isTte ? 'TTE BSrE' : 'TTD Basah'}
                    </span>
                  </div>

                  <div className="text-[11px] font-semibold text-slate-500 mt-1">
                    {item.jenisNaskah} · {item.unitKerja}
                  </div>

                  <h4 className="text-xs font-bold text-slate-900 mt-2 line-clamp-2 leading-snug">
                    {item.perihal}
                  </h4>

                  <div className="mt-3 p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1 text-[11px] text-slate-600">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Tanggal Penetapan:</span>
                      <strong className="text-slate-800 font-mono-tabular">{formatTanggalIndo(doc.tanggalPenetapan)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Penandatangan:</span>
                      <span className="text-slate-800 font-medium truncate max-w-[160px] text-right">{doc.pejabatPenandatangan}</span>
                    </div>
                    {canAccessDriveArchive ? (
                      <div className="flex justify-between items-center text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                        <span
                          className="flex items-center gap-1 font-semibold text-[#0f4c82] truncate"
                          title={
                            doc.driveFolderPath ||
                            `${extractTahun(doc.tanggalPenetapan)} / ${item.unitKerja} / ${extractBulanFolder(doc.tanggalPenetapan)} / Arsip`
                          }
                        >
                          <Folder className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            Drive: {extractTahun(doc.tanggalPenetapan)} / {item.unitKerja} / {extractBulanFolder(doc.tanggalPenetapan)} / Arsip
                          </span>
                        </span>
                        {(() => {
                          const fileAccess = resolveDirectFileAccess(buildDirectFile(doc), config?.googleDriveFolderId);
                          return fileAccess.fileId ? (
                            <span className="text-[10px] text-emerald-700 font-bold shrink-0 ml-1">
                              Terhubung
                            </span>
                          ) : null;
                        })()}
                      </div>
                    ) : (
                      <div className="flex justify-between items-center text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                        <span className="text-slate-400">Status Arsip:</span>
                        <span className="font-semibold text-emerald-700">Tersimpan</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-col gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedDoc(item)}
                      className="py-1.5 px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1 cursor-pointer"
                      title="Lihat detail metadata arsip"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-500" />
                      <span>Detail</span>
                    </button>

                    {(canAccessDriveArchive || doc.dataUrl) && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenArchiveFile(doc)}
                          className="flex-1 py-1.5 px-2.5 rounded-lg border border-blue-200 bg-blue-50/80 hover:bg-blue-100 text-[#0f4c82] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          title={`Buka langsung berkas ${doc.namaFile}`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Buka</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDownloadArchiveFile(doc)}
                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#0f4c82] hover:bg-[#1a6bb5] text-white text-xs font-bold flex items-center justify-center gap-1 shadow-xs cursor-pointer transition-colors"
                          title={`Unduh langsung berkas ${doc.namaFile}`}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh</span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Actions: Edit & Delete for Admin / Konseptor */}
                  {userCanManage && (
                    <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                      <button
                        onClick={() => handleStartEdit(item)}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold text-slate-600 hover:text-[#0f4c82] hover:bg-blue-50 flex items-center gap-1 transition-colors cursor-pointer"
                        title="Ubah metadata arsip"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Ubah Metadata</span>
                      </button>

                      <button
                        onClick={() => setDeletingDoc(item)}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold text-red-600 hover:text-red-700 hover:bg-red-50 flex items-center gap-1 transition-colors cursor-pointer"
                        title="Hapus arsip digital"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  )}
                </div>

              </div>
            );
          })}
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <PaginationControls
            totalItems={arsipList.length}
            currentPage={safePage}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
            onPageSizeChange={setPageSize}
            itemLabel="arsip digital"
          />
        </div>
        </div>
      )}

      {/* Detail Modal */}
      {selectedDoc && selectedDoc.dokumenFinal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto text-slate-900 text-xs">
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Archive className="w-5 h-5 text-emerald-700" />
                <h3 className="text-base font-bold text-slate-900">Metadata Arsip Digital</h3>
              </div>
              <button onClick={() => setSelectedDoc(null)} className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer">
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold text-emerald-800 uppercase">Nomor Surat Resmi</span>
                  <div className="text-base font-black font-mono-tabular text-slate-900 mt-0.5 select-all">
                    {selectedDoc.dokumenFinal.nomorSuratResmi}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyNomorSurat(selectedDoc.dokumenFinal!.nomorSuratResmi, selectedDoc.id)
                  }
                  className="px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs transition-colors shrink-0"
                  title="Salin Nomor Surat ke Clipboard"
                >
                  {copiedId === selectedDoc.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Nomor Surat</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-slate-400 font-medium">Jenis Naskah</span>
                  <div className="font-bold text-slate-900">{selectedDoc.jenisNaskah}</div>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-slate-400 font-medium">Unit Kerja</span>
                  <div className="font-bold text-slate-900">{selectedDoc.unitKerja}</div>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-slate-400 font-medium">Tanggal Penetapan</span>
                  <div className="font-bold text-slate-900 font-mono-tabular">{formatTanggalIndo(selectedDoc.dokumenFinal.tanggalPenetapan)}</div>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-slate-400 font-medium">Metode Tanda Tangan</span>
                  <div className="font-bold text-emerald-700">{selectedDoc.dokumenFinal.tipeTandaTangan === 'TTE' ? 'TTE Elektronik BSrE' : 'Tanda Tangan Basah / Scan'}</div>
                </div>
              </div>

              <div className="p-2.5 bg-slate-50 rounded-lg">
                <span className="text-slate-400 font-medium">Perihal Naskah Dinas</span>
                <div className="font-medium text-slate-900 mt-0.5">{selectedDoc.perihal}</div>
              </div>

              <div className="p-2.5 bg-slate-50 rounded-lg">
                <span className="text-slate-400 font-medium">Pejabat Penandatangan</span>
                <div className="font-bold text-slate-900 mt-0.5">{selectedDoc.dokumenFinal.pejabatPenandatangan}</div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-slate-400 font-medium">Tingkat Keamanan</span>
                  <div className="font-bold text-slate-900">{selectedDoc.dokumenFinal.tingkatKeamanan}</div>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-lg">
                  <span className="text-slate-400 font-medium">Lokasi Penyimpanan</span>
                  <div className="font-medium text-slate-900">
                    {canAccessDriveArchive
                      ? selectedDoc.dokumenFinal.lokasiPenyimpanan || 'Cloud Repository BPS'
                      : 'Arsip Digital BPS'}
                  </div>
                </div>
              </div>

              <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <FileText className="w-5 h-5 text-[#0f4c82] shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{selectedDoc.dokumenFinal.namaFile}</div>
                    <div className="text-[10px] text-slate-500 font-mono-tabular">
                      {selectedDoc.dokumenFinal.ukuranFile > 0
                        ? `${(selectedDoc.dokumenFinal.ukuranFile / 1024).toFixed(1)} KB · Format PDF`
                        : 'Format PDF · Arsip Digital'}
                    </div>
                  </div>
                </div>
                {canAccessDriveArchive || selectedDoc.dokumenFinal.dataUrl ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenArchiveFile(selectedDoc.dokumenFinal!)}
                      className="px-3 py-1.5 rounded-lg border border-blue-300 bg-white hover:bg-blue-50 text-[#0f4c82] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Buka</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadArchiveFile(selectedDoc.dokumenFinal!)}
                      className="px-3 py-1.5 rounded-lg bg-[#0f4c82] text-white font-bold text-xs shrink-0 hover:bg-[#1a6bb5] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                    Akses berkas dibatasi
                  </span>
                )}
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
              {canManage(selectedDoc) && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const docToEdit = selectedDoc;
                      setSelectedDoc(null);
                      handleStartEdit(docToEdit);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-blue-50 text-[#0f4c82] hover:bg-blue-100 font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Ubah Metadata</span>
                  </button>

                  <button
                    onClick={() => {
                      const docToDelete = selectedDoc;
                      setSelectedDoc(null);
                      setDeletingDoc(docToDelete);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Arsip</span>
                  </button>
                </div>
              )}

              <button
                onClick={() => setSelectedDoc(null)}
                className="px-4 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-semibold cursor-pointer ml-auto transition-colors"
              >
                Tutup
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editingDoc && editingDoc.dokumenFinal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto text-slate-900 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-[#0f4c82]" />
                <h3 className="text-base font-bold text-slate-900">Ubah Metadata Arsip Digital</h3>
              </div>
              <button
                onClick={() => setEditingDoc(null)}
                className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Nomor Surat Resmi (Tetap)</span>
                <div className="text-sm font-black font-mono-tabular text-[#0f4c82] mt-0.5">
                  {editingDoc.dokumenFinal.nomorSuratResmi}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 truncate">
                  {editingDoc.perihal}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Pejabat Penandatangan <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editPejabat}
                  onChange={(e) => setEditPejabat(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:border-[#0f4c82] outline-none"
                  placeholder="Contoh: Kepala BPS Provinsi Kalimantan Barat"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tanggal Penetapan <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editTanggal}
                    onChange={(e) => setEditTanggal(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:border-[#0f4c82] outline-none font-mono-tabular"
                    placeholder="Contoh: 10/11/2026"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Metode Tanda Tangan
                  </label>
                  <select
                    value={editTipeTtd}
                    onChange={(e) => setEditTipeTtd(e.target.value as 'TTE' | 'KONVENSIONAL')}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:border-[#0f4c82] outline-none bg-white"
                  >
                    <option value="TTE">TTE Elektronik (BSrE)</option>
                    <option value="KONVENSIONAL">Konvensional Basah / Cap</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tingkat Keamanan
                  </label>
                  <select
                    value={editKeamanan}
                    onChange={(e) => setEditKeamanan(e.target.value as 'Biasa' | 'Terbatas' | 'Rahasia' | 'Sangat Rahasia')}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:border-[#0f4c82] outline-none bg-white"
                  >
                    <option value="Biasa">Biasa / Terbuka</option>
                    <option value="Terbatas">Terbatas</option>
                    <option value="Rahasia">Rahasia</option>
                    <option value="Sangat Rahasia">Sangat Rahasia</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Lokasi Penyimpanan
                  </label>
                  <input
                    type="text"
                    value={editLokasi}
                    onChange={(e) => setEditLokasi(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:border-[#0f4c82] outline-none"
                    placeholder="Contoh: Lemari Arsip TU / Google Drive"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingDoc(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingDoc && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 text-slate-900 text-xs">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Konfirmasi Hapus Arsip</h3>
                <p className="text-[11px] text-slate-500">Tindakan ini akan menghapus arsip digital dari database.</p>
              </div>
            </div>

            <div className="p-3 bg-red-50/60 rounded-xl border border-red-200 text-slate-700 space-y-1 mb-4">
              <div className="text-[11px] font-bold text-slate-500 uppercase">Nomor Surat Resmi:</div>
              <div className="font-mono-tabular font-bold text-red-800 text-sm">
                {deletingDoc.dokumenFinal?.nomorSuratResmi || deletingDoc.nomorRegistrasi}
              </div>
              <div className="text-[11px] text-slate-600 mt-1 line-clamp-2">
                {deletingDoc.perihal}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeletingDoc(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Arsip</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Dialog: Pilih Naskah yang Siap Diarsipkan */}
      {showSelectNaskahModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Pilih Pengajuan untuk Diunggah ke Arsip
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pengajuan di bawah telah memiliki nomor surat resmi dan menunggu unggah dokumen bertanda tangan (sah).
                </p>
              </div>
              <button
                onClick={() => setShowSelectNaskahModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-2.5 flex-1 pr-1">
              {readyForArchiveList.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 transition-all flex items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#0f4c82]">
                        {item.nomorRegistrasi}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        No: {item.nomorSuratDipesan}
                      </span>
                    </div>
                    <div className="font-bold text-slate-800 line-clamp-1">{item.perihal}</div>
                    <div className="text-[11px] text-slate-500">
                      Konseptor: {item.namaKonseptor} ({item.unitKerja})
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setShowSelectNaskahModal(false);
                      if (onOpenUnggahFinalModal) onOpenUnggahFinalModal(item);
                    }}
                    className="px-3.5 py-1.5 bg-[#0f4c82] hover:bg-[#0a335a] text-white rounded-lg font-bold text-xs shrink-0 cursor-pointer transition-colors shadow-xs"
                  >
                    Unggah PDF
                  </button>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setShowSelectNaskahModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Pratinjau Berkas Langsung (Buka File) */}
      <FilePreviewModal
        file={previewFile}
        rootFolderId={config?.googleDriveFolderId}
        allowExternalDriveAccess={canAccessDriveArchive}
        onClose={() => setPreviewFile(null)}
        onToast={onToast}
      />

    </div>
  );
};

