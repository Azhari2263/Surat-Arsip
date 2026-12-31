import React, { useState } from 'react';
import {
  BookOpen,
  FileText,
  Download,
  Scale,
  CheckCircle2,
  Copy,
  Search,
  ExternalLink,
  Layers,
  Info,
  Eye,
  Plus,
  Pencil,
  Trash2,
  Upload,
  X,
  AlertCircle,
  Loader2,
  FolderOpen,
} from 'lucide-react';
import {
  AppConfig,
  KlasifikasiReferensiItem,
  PedomanHukum,
  ReferensiPedomanData,
  StandarAnatomiItem,
  StandarTataNaskahData,
  TemplateNaskah,
  UserProfile,
} from '../types';
import {
  downloadWordTemplate,
  generateWordTemplateHtml,
  getWordTemplateFileName,
} from '../utils/templateDownloader';
import {
  DirectFileInput,
  deleteReferensiFileFromDriveSync,
  renameReferensiFileInDriveSync,
  resolveReferensiMimeType,
  triggerDirectDownload,
  uploadReferensiFileToDriveSync,
} from '../utils/googleDriveSync';
import {
  buildReferensiDriveFileName,
  formatReadableFileSize,
} from '../utils/referensiStorage';
import { FilePreviewModal } from './FilePreviewModal';
import { isSafeHttpUrl, sanitizeExternalUrl } from '../utils/securityHelpers';

interface PedomanReferensiViewProps {
  currentUser?: UserProfile | null;
  config?: AppConfig;
  referensiData: ReferensiPedomanData;
  onSaveReferensiData: (
    nextData: ReferensiPedomanData,
    actionDescription?: string
  ) => Promise<{ success: boolean; error?: string }>;
  onToast: (msg: string) => void;
}

const JENIS_NASKAH_OPTIONS = [
  'Surat Dinas Biasa',
  'Nota Dinas',
  'Surat Keputusan (SK)',
  'Surat Tugas',
  'Surat Perjanjian / Kerjasama',
  'Berita Acara',
  'Pengumuman',
  'Surat Undangan',
  'Surat Keterangan',
  'Surat Edaran',
];

const KATEGORI_HUKUM_OPTIONS = [
  'Peraturan BPS',
  'Undang-Undang',
  'Peraturan ANRI',
  'Pedoman Teknis',
];

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

type PendingUploadFile = {
  name: string;
  size: number;
  type: string;
  dataUrl: string;
};

export const PedomanReferensiView: React.FC<PedomanReferensiViewProps> = ({
  currentUser,
  config,
  referensiData,
  onSaveReferensiData,
  onToast,
}) => {
  const isAdmin = currentUser?.role === 'ADMIN';
  const rootFolderId = config?.googleDriveFolderId;

  const [activeSubTab, setActiveSubTab] = useState<'template' | 'hukum' | 'format' | 'klasifikasi'>('template');
  const [searchKlasifikasi, setSearchKlasifikasi] = useState('');
  const [copiedKode, setCopiedKode] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<DirectFileInput | null>(null);

  // Cache lokal dataUrl sesi berjalan agar file yang baru diunggah bisa langsung dipratinjau/unduh tanpa membebani Spreadsheet
  const [sessionFileCache, setSessionFileCache] = useState<
    Record<string, { dataUrl: string; name: string; type: string; size: number }>
  >({});

  // State Modal Template
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<TemplateNaskah | null>(null);
  const [tplJudul, setTplJudul] = useState('');
  const [tplJenis, setTplJenis] = useState('Surat Dinas Biasa');
  const [tplDeskripsi, setTplDeskripsi] = useState('');
  const [tplStrukturText, setTplStrukturText] = useState('');
  const [tplKeterangan, setTplKeterangan] = useState('');
  const [tplUploadFile, setTplUploadFile] = useState<PendingUploadFile | null>(null);
  const [tplError, setTplError] = useState<string | null>(null);
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);

  // State Modal Dasar Hukum
  const [hukumModalOpen, setHukumModalOpen] = useState(false);
  const [editingHukum, setEditingHukum] = useState<PedomanHukum | null>(null);
  const [hukumJudul, setHukumJudul] = useState('');
  const [hukumNomor, setHukumNomor] = useState('');
  const [hukumTahun, setHukumTahun] = useState('');
  const [hukumKategori, setHukumKategori] = useState('Peraturan BPS');
  const [hukumDeskripsi, setHukumDeskripsi] = useState('');
  const [hukumLink, setHukumLink] = useState('');
  const [hukumUploadFile, setHukumUploadFile] = useState<PendingUploadFile | null>(null);
  const [hukumError, setHukumError] = useState<string | null>(null);
  const [isSavingHukum, setIsSavingHukum] = useState(false);

  // State Modal Standar Format & Anatomi
  const [formatModalOpen, setFormatModalOpen] = useState(false);
  const [fmtDraft, setFmtDraft] = useState<StandarTataNaskahData>(referensiData.standarFormat);
  const [fmtError, setFmtError] = useState<string | null>(null);
  const [isSavingFormat, setIsSavingFormat] = useState(false);

  const [anatomiModalOpen, setAnatomiModalOpen] = useState(false);
  const [editingAnatomi, setEditingAnatomi] = useState<StandarAnatomiItem | null>(null);
  const [anaJudul, setAnaJudul] = useState('');
  const [anaIsi, setAnaIsi] = useState('');
  const [anaWarna, setAnaWarna] = useState<'blue' | 'emerald' | 'amber' | 'slate'>('blue');
  const [anaError, setAnaError] = useState<string | null>(null);
  const [isSavingAnatomi, setIsSavingAnatomi] = useState(false);

  // State Modal Klasifikasi Arsip
  const [klasModalOpen, setKlasModalOpen] = useState(false);
  const [editingKlas, setEditingKlas] = useState<KlasifikasiReferensiItem | null>(null);
  const [klasKode, setKlasKode] = useState('');
  const [klasNama, setKlasNama] = useState('');
  const [klasKategori, setKlasKategori] = useState('');
  const [klasError, setKlasError] = useState<string | null>(null);
  const [isSavingKlas, setIsSavingKlas] = useState(false);

  // State Modal Konfirmasi Hapus
  const [deleteTarget, setDeleteTarget] = useState<
    | { type: 'template'; item: TemplateNaskah }
    | { type: 'hukum'; item: PedomanHukum }
    | { type: 'anatomi'; item: StandarAnatomiItem }
    | { type: 'klasifikasi'; item: KlasifikasiReferensiItem }
    | null
  >(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const templates = referensiData.templates || [];
  const hukumList = referensiData.hukumList || [];
  const standarFormat = referensiData.standarFormat;
  const klasifikasiList = referensiData.klasifikasiList || [];

  const filteredKlasifikasi = klasifikasiList.filter(
    (k) =>
      k.kode.toLowerCase().includes(searchKlasifikasi.toLowerCase()) ||
      k.nama.toLowerCase().includes(searchKlasifikasi.toLowerCase()) ||
      k.kategori.toLowerCase().includes(searchKlasifikasi.toLowerCase())
  );

  const handleCopyKode = async (kode: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(kode);
        setCopiedKode(kode);
        onToast(`✔ Kode klasifikasi ${kode} telah disalin!`);
        setTimeout(() => setCopiedKode(null), 2000);
      } else {
        onToast('⚠ Clipboard browser tidak tersedia');
      }
    } catch {
      onToast('⚠ Gagal menyalin kode klasifikasi');
    }
  };

  const readFileAsDataUrl = (
    file: File,
    allowedExtensions: string[],
    onSuccess: (loaded: PendingUploadFile) => void,
    onError: (msg: string) => void
  ) => {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      onError(`Format file tidak didukung. Gunakan format: ${allowedExtensions.map((e) => `.${e}`).join(', ')}`);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      onError('Ukuran file maksimal 15 MB agar stabil saat sinkronisasi ke Google Drive.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result;
      if (typeof dataUrl !== 'string' || !dataUrl.includes('base64,')) {
        onError('Gagal membaca konten file yang dipilih.');
        return;
      }
      onSuccess({
        name: file.name,
        size: file.size,
        type: resolveReferensiMimeType(file.name, file.type),
        dataUrl,
      });
    };
    reader.onerror = () => {
      onError('Terjadi kesalahan saat membaca berkas dari perangkat.');
    };
    reader.readAsDataURL(file);
  };

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS: TEMPLATE NASKAH WORD
  // ══════════════════════════════════════════════════════════════════
  const openAddTemplateModal = () => {
    setEditingTemplate(null);
    setTplJudul('');
    setTplJenis('Surat Dinas Biasa');
    setTplDeskripsi('');
    setTplStrukturText('');
    setTplKeterangan('');
    setTplUploadFile(null);
    setTplError(null);
    setTemplateModalOpen(true);
  };

  const openEditTemplateModal = (tpl: TemplateNaskah) => {
    setEditingTemplate(tpl);
    setTplJudul(tpl.judul);
    setTplJenis(tpl.jenis || 'Surat Dinas Biasa');
    setTplDeskripsi(tpl.deskripsi || '');
    setTplStrukturText((tpl.struktur || []).join('\n'));
    setTplKeterangan(tpl.keterangan || '');
    setTplUploadFile(null);
    setTplError(null);
    setTemplateModalOpen(true);
  };

  const handleTemplateFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    readFileAsDataUrl(
      file,
      ['doc', 'docx', 'pdf'],
      (loaded) => {
        setTplUploadFile(loaded);
        setTplError(null);
      },
      (msg) => {
        setTplError(msg);
        onToast(`⚠ ${msg}`);
      }
    );
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    const cleanJudul = tplJudul.trim();
    const cleanJenis = tplJenis.trim();
    const cleanDeskripsi = tplDeskripsi.trim();
    if (!cleanJudul) {
      setTplError('Nama / judul template wajib diisi.');
      return;
    }
    if (!cleanJenis) {
      setTplError('Jenis naskah dinas wajib diisi.');
      return;
    }
    if (!cleanDeskripsi) {
      setTplError('Deskripsi singkat template wajib diisi.');
      return;
    }

    const duplicate = templates.find(
      (t) =>
        t.id !== editingTemplate?.id &&
        t.judul.trim().toLowerCase() === cleanJudul.toLowerCase()
    );
    if (duplicate) {
      setTplError('Template dengan nama tersebut sudah ada. Gunakan nama berbeda untuk menghindari duplikasi.');
      return;
    }

    setTplError(null);
    setIsSavingTemplate(true);

    try {
      const targetId = editingTemplate?.id || `tpl-${Date.now()}`;
      let driveFileId = editingTemplate?.driveFileId;
      let driveUrl = editingTemplate?.driveUrl;
      let downloadUrl = editingTemplate?.downloadUrl;
      let driveFolderPath = editingTemplate?.driveFolderPath;
      let namaFile = editingTemplate?.namaFile;
      let mimeType = editingTemplate?.mimeType;
      let ukuran = editingTemplate?.ukuran || '-';
      let format = editingTemplate?.format || 'DOCX';

      if (tplUploadFile) {
        if (!config?.appsScriptUrl) {
          setTplError('URL Google Apps Script belum dikonfigurasi sehingga file belum dapat diunggah ke folder Template Google Drive.');
          setIsSavingTemplate(false);
          return;
        }
        const uploadRes = await uploadReferensiFileToDriveSync(
          'template',
          cleanJudul,
          tplUploadFile,
          config,
          editingTemplate?.driveFileId,
          currentUser ? { nama: currentUser.nama, role: currentUser.role } : undefined
        );
        if (!uploadRes.success || !uploadRes.fileId) {
          const errMsg = uploadRes.error || 'Gagal mengunggah file template ke Google Drive.';
          setTplError(errMsg);
          onToast(`✕ ${errMsg}`);
          setIsSavingTemplate(false);
          return;
        }

        driveFileId = uploadRes.fileId;
        driveUrl = uploadRes.fileUrl;
        downloadUrl = uploadRes.downloadUrl;
        driveFolderPath = uploadRes.folderPath;
        namaFile = uploadRes.fileName || buildReferensiDriveFileName(cleanJudul, tplUploadFile.name, 'docx');
        mimeType = uploadRes.mimeType || tplUploadFile.type;
        ukuran = formatReadableFileSize(uploadRes.size ?? tplUploadFile.size);
        const extUpper = (namaFile.split('.').pop() || 'DOCX').toUpperCase();
        format = extUpper;

        setSessionFileCache((prev) => ({
          ...prev,
          [targetId]: {
            dataUrl: tplUploadFile.dataUrl,
            name: namaFile || tplUploadFile.name,
            type: mimeType || tplUploadFile.type,
            size: tplUploadFile.size,
          },
        }));
      } else if (
        editingTemplate?.driveFileId &&
        editingTemplate.judul.trim() !== cleanJudul &&
        config?.appsScriptUrl
      ) {
        const renameRes = await renameReferensiFileInDriveSync(
          'template',
          editingTemplate.driveFileId,
          cleanJudul,
          editingTemplate.namaFile,
          config
        );
        if (!renameRes.success) {
          const errMsg = renameRes.error || 'Gagal menyesuaikan nama file template di Google Drive.';
          setTplError(errMsg);
          onToast(`✕ ${errMsg}`);
          setIsSavingTemplate(false);
          return;
        }
        namaFile = renameRes.fileName || buildReferensiDriveFileName(cleanJudul, editingTemplate.namaFile, 'docx');
        driveUrl = renameRes.fileUrl || driveUrl;
        downloadUrl = renameRes.downloadUrl || downloadUrl;
        driveFolderPath = renameRes.folderPath || driveFolderPath;
      }

      const strukturList = tplStrukturText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const nowIso = new Date().toISOString();
      const nextTemplate: TemplateNaskah = {
        id: targetId,
        jenis: cleanJenis,
        judul: cleanJudul,
        deskripsi: cleanDeskripsi,
        format,
        ukuran,
        diperbarui: String(new Date().getFullYear()),
        struktur: strukturList.length > 0 ? strukturList : ['Kepala Naskah', 'Batang Tubuh', 'Kaki Naskah'],
        keterangan: tplKeterangan.trim(),
        createdAt: editingTemplate?.createdAt || nowIso,
        updatedAt: nowIso,
        ...(namaFile ? { namaFile } : {}),
        ...(mimeType ? { mimeType } : {}),
        ...(driveFileId ? { driveFileId } : {}),
        ...(driveUrl ? { driveUrl } : {}),
        ...(downloadUrl ? { downloadUrl } : {}),
        ...(driveFolderPath ? { driveFolderPath } : {}),
      };

      if (tplUploadFile) {
        setEditingTemplate(nextTemplate);
        setTplUploadFile(null);
      }

      const nextTemplates = editingTemplate
        ? templates.map((t) => (t.id === editingTemplate.id ? nextTemplate : t))
        : [nextTemplate, ...templates];

      const nextData: ReferensiPedomanData = {
        ...referensiData,
        templates: nextTemplates,
        updatedAt: nowIso,
        updatedBy: currentUser?.nama || 'Admin',
      };

      const saveRes = await onSaveReferensiData(
        nextData,
        editingTemplate ? `Memperbarui template "${cleanJudul}"` : `Menambahkan template "${cleanJudul}"`
      );

      if (!saveRes.success) {
        setTplError(
          tplUploadFile
            ? `File "${namaFile}" sudah tersimpan di Google Drive, namun penyimpanan ke Sheet ReferensiPedoman gagal: ${saveRes.error || 'Terjadi kesalahan'}`
            : (saveRes.error || 'Gagal menyimpan perubahan ke Database.')
        );
        setIsSavingTemplate(false);
        return;
      }

      setTemplateModalOpen(false);
      onToast(
        tplUploadFile || driveFileId
          ? `✔ Template "${cleanJudul}" tersimpan di Google Drive & Sheet ReferensiPedoman!`
          : `✔ Template "${cleanJudul}" berhasil disimpan ke Sheet ReferensiPedoman!`
      );
    } catch (err: any) {
      setTplError(err?.message || 'Terjadi kesalahan saat menyimpan template.');
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleOpenTemplateFile = (tpl: TemplateNaskah) => {
    const cached = sessionFileCache[tpl.id];
    if (tpl.driveFileId || cached) {
      const displayName =
        tpl.namaFile ||
        buildReferensiDriveFileName(tpl.judul, cached?.name, (tpl.format || 'docx').toLowerCase());
      setPreviewFile({
        name: displayName,
        type: tpl.mimeType || cached?.type || 'application/octet-stream',
        driveFileId: tpl.driveFileId,
        driveUrl: tpl.driveUrl,
        downloadUrl: tpl.downloadUrl,
        dataUrl: cached?.dataUrl,
      });
      return;
    }

    setPreviewFile({
      name: getWordTemplateFileName(tpl),
      type: 'application/msword',
      htmlContent: generateWordTemplateHtml(tpl),
    });
  };

  const handleDownloadTemplateFile = (tpl: TemplateNaskah) => {
    const cached = sessionFileCache[tpl.id];
    if (tpl.driveFileId || cached) {
      const displayName =
        tpl.namaFile ||
        buildReferensiDriveFileName(tpl.judul, cached?.name, (tpl.format || 'docx').toLowerCase());
      const res = triggerDirectDownload(
        {
          name: displayName,
          type: tpl.mimeType || cached?.type,
          driveFileId: tpl.driveFileId,
          driveUrl: tpl.driveUrl,
          downloadUrl: tpl.downloadUrl,
          dataUrl: cached?.dataUrl,
        },
        rootFolderId
      );
      if (res.ok) {
        onToast(`✔ Mengunduh ${displayName}`);
      } else {
        onToast(`⚠ ${res.reason || 'Berkas template belum tersedia untuk diunduh.'}`);
      }
      return;
    }

    downloadWordTemplate(tpl);
    onToast(`✔ Mengunduh ${tpl.judul} (.doc)`);
  };

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS: DASAR HUKUM & PERATURAN
  // ══════════════════════════════════════════════════════════════════
  const openAddHukumModal = () => {
    setEditingHukum(null);
    setHukumJudul('');
    setHukumNomor('');
    setHukumTahun(String(new Date().getFullYear()));
    setHukumKategori('Peraturan BPS');
    setHukumDeskripsi('');
    setHukumLink('');
    setHukumUploadFile(null);
    setHukumError(null);
    setHukumModalOpen(true);
  };

  const openEditHukumModal = (item: PedomanHukum) => {
    setEditingHukum(item);
    setHukumJudul(item.judul);
    setHukumNomor(item.nomor);
    setHukumTahun(item.tahun);
    setHukumKategori(item.kategori || 'Peraturan BPS');
    setHukumDeskripsi(item.deskripsi || '');
    setHukumLink(item.linkDownload || '');
    setHukumUploadFile(null);
    setHukumError(null);
    setHukumModalOpen(true);
  };

  const handleHukumFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    readFileAsDataUrl(
      file,
      ['pdf', 'doc', 'docx'],
      (loaded) => {
        setHukumUploadFile(loaded);
        setHukumError(null);
      },
      (msg) => {
        setHukumError(msg);
        onToast(`⚠ ${msg}`);
      }
    );
  };

  const handleSaveHukum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    const cleanJudul = hukumJudul.trim();
    const cleanNomor = hukumNomor.trim();
    const cleanTahun = hukumTahun.trim();
    const cleanDeskripsi = hukumDeskripsi.trim();
    if (!cleanJudul) {
      setHukumError('Judul dokumen dasar hukum / peraturan wajib diisi.');
      return;
    }
    if (!cleanNomor) {
      setHukumError('Nomor peraturan wajib diisi.');
      return;
    }
    if (!cleanTahun) {
      setHukumError('Tahun peraturan wajib diisi.');
      return;
    }

    const duplicate = hukumList.find(
      (h) =>
        h.id !== editingHukum?.id &&
        h.judul.trim().toLowerCase() === cleanJudul.toLowerCase()
    );
    if (duplicate) {
      setHukumError('Dokumen peraturan dengan judul yang sama sudah ada.');
      return;
    }

    if (hukumLink.trim() && !isSafeHttpUrl(hukumLink.trim())) {
      setHukumError('Tautan eksternal harus diawali dengan https:// atau http:// yang valid.');
      return;
    }

    setHukumError(null);
    setIsSavingHukum(true);

    try {
      const targetId = editingHukum?.id || `pedoman-${Date.now()}`;
      let driveFileId = editingHukum?.driveFileId;
      let driveUrl = editingHukum?.driveUrl;
      let downloadUrl = editingHukum?.downloadUrl;
      let driveFolderPath = editingHukum?.driveFolderPath;
      let namaFile = editingHukum?.namaFile;
      let mimeType = editingHukum?.mimeType;
      let ukuran = editingHukum?.ukuran;

      if (hukumUploadFile) {
        if (!config?.appsScriptUrl) {
          setHukumError('URL Google Apps Script belum dikonfigurasi sehingga file belum dapat diunggah ke folder Pedoman & Peraturan Google Drive.');
          setIsSavingHukum(false);
          return;
        }
        const uploadRes = await uploadReferensiFileToDriveSync(
          'hukum',
          cleanJudul,
          hukumUploadFile,
          config,
          editingHukum?.driveFileId,
          currentUser ? { nama: currentUser.nama, role: currentUser.role } : undefined
        );
        if (!uploadRes.success || !uploadRes.fileId) {
          const errMsg = uploadRes.error || 'Gagal mengunggah file peraturan ke Google Drive.';
          setHukumError(errMsg);
          onToast(`✕ ${errMsg}`);
          setIsSavingHukum(false);
          return;
        }

        driveFileId = uploadRes.fileId;
        driveUrl = uploadRes.fileUrl;
        downloadUrl = uploadRes.downloadUrl;
        driveFolderPath = uploadRes.folderPath;
        namaFile = uploadRes.fileName || buildReferensiDriveFileName(cleanJudul, hukumUploadFile.name, 'pdf');
        mimeType = uploadRes.mimeType || hukumUploadFile.type;
        ukuran = formatReadableFileSize(uploadRes.size ?? hukumUploadFile.size);

        setSessionFileCache((prev) => ({
          ...prev,
          [targetId]: {
            dataUrl: hukumUploadFile.dataUrl,
            name: namaFile || hukumUploadFile.name,
            type: mimeType || hukumUploadFile.type,
            size: hukumUploadFile.size,
          },
        }));
      } else if (
        editingHukum?.driveFileId &&
        editingHukum.judul.trim() !== cleanJudul &&
        config?.appsScriptUrl
      ) {
        const renameRes = await renameReferensiFileInDriveSync(
          'hukum',
          editingHukum.driveFileId,
          cleanJudul,
          editingHukum.namaFile,
          config
        );
        if (!renameRes.success) {
          const errMsg = renameRes.error || 'Gagal menyesuaikan nama file peraturan di Google Drive.';
          setHukumError(errMsg);
          onToast(`✕ ${errMsg}`);
          setIsSavingHukum(false);
          return;
        }
        namaFile = renameRes.fileName || buildReferensiDriveFileName(cleanJudul, editingHukum.namaFile, 'pdf');
        driveUrl = renameRes.fileUrl || driveUrl;
        downloadUrl = renameRes.downloadUrl || downloadUrl;
        driveFolderPath = renameRes.folderPath || driveFolderPath;
      }

      const nowIso = new Date().toISOString();
      const nextHukum: PedomanHukum = {
        id: targetId,
        judul: cleanJudul,
        nomor: cleanNomor,
        tahun: cleanTahun,
        kategori: hukumKategori.trim() || 'Peraturan BPS',
        deskripsi: cleanDeskripsi,
        linkDownload: hukumLink.trim() || undefined,
        diperbarui: String(new Date().getFullYear()),
        createdAt: editingHukum?.createdAt || nowIso,
        updatedAt: nowIso,
        ...(namaFile ? { namaFile } : {}),
        ...(ukuran ? { ukuran } : {}),
        ...(mimeType ? { mimeType } : {}),
        ...(driveFileId ? { driveFileId } : {}),
        ...(driveUrl ? { driveUrl } : {}),
        ...(downloadUrl ? { downloadUrl } : {}),
        ...(driveFolderPath ? { driveFolderPath } : {}),
      };

      if (hukumUploadFile) {
        setEditingHukum(nextHukum);
        setHukumUploadFile(null);
      }

      const nextList = editingHukum
        ? hukumList.map((h) => (h.id === editingHukum.id ? nextHukum : h))
        : [nextHukum, ...hukumList];

      const nextData: ReferensiPedomanData = {
        ...referensiData,
        hukumList: nextList,
        updatedAt: nowIso,
        updatedBy: currentUser?.nama || 'Admin',
      };

      const saveRes = await onSaveReferensiData(
        nextData,
        editingHukum ? `Memperbarui peraturan "${cleanJudul}"` : `Menambahkan peraturan "${cleanJudul}"`
      );

      if (!saveRes.success) {
        setHukumError(
          hukumUploadFile
            ? `File "${namaFile}" sudah tersimpan di Google Drive, namun penyimpanan ke Sheet ReferensiPedoman gagal: ${saveRes.error || 'Terjadi kesalahan'}`
            : (saveRes.error || 'Gagal menyimpan perubahan ke Database.')
        );
        setIsSavingHukum(false);
        return;
      }

      setHukumModalOpen(false);
      onToast(
        hukumUploadFile || driveFileId
          ? `✔ Dokumen "${cleanJudul}" tersimpan di Google Drive & Sheet ReferensiPedoman!`
          : `✔ Dasar hukum "${cleanJudul}" berhasil disimpan ke Sheet ReferensiPedoman!`
      );
    } catch (err: any) {
      setHukumError(err?.message || 'Terjadi kesalahan saat menyimpan dokumen hukum.');
    } finally {
      setIsSavingHukum(false);
    }
  };

  const handleOpenHukumFile = (item: PedomanHukum) => {
    const cached = sessionFileCache[item.id];
    const displayName =
      item.namaFile || buildReferensiDriveFileName(item.judul, cached?.name, 'pdf');
    setPreviewFile({
      name: displayName,
      type: item.mimeType || cached?.type || 'application/pdf',
      driveFileId: item.driveFileId,
      driveUrl: item.driveUrl,
      downloadUrl: item.downloadUrl,
      dataUrl: cached?.dataUrl,
    });
  };

  const handleDownloadHukumFile = (item: PedomanHukum) => {
    const cached = sessionFileCache[item.id];
    const displayName =
      item.namaFile || buildReferensiDriveFileName(item.judul, cached?.name, 'pdf');
    const res = triggerDirectDownload(
      {
        name: displayName,
        type: item.mimeType || cached?.type,
        driveFileId: item.driveFileId,
        driveUrl: item.driveUrl,
        downloadUrl: item.downloadUrl,
        dataUrl: cached?.dataUrl,
      },
      rootFolderId
    );
    if (res.ok) {
      onToast(`✔ Mengunduh ${displayName}`);
    } else {
      onToast(`⚠ ${res.reason || 'Berkas belum tersedia untuk diunduh.'}`);
    }
  };

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS: STANDAR FORMAT & ANATOMI
  // ══════════════════════════════════════════════════════════════════
  const openEditFormatModal = () => {
    setFmtDraft({
      ...standarFormat,
      margin: { ...standarFormat.margin },
      font: { ...standarFormat.font },
      kodeSifatSurat: [...standarFormat.kodeSifatSurat],
      anatomi: [...standarFormat.anatomi],
    });
    setFmtError(null);
    setFormatModalOpen(true);
  };

  const handleSaveStandarFormat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!fmtDraft.judul.trim() || !fmtDraft.kertas.trim()) {
      setFmtError('Judul standar dan spesifikasi kertas wajib diisi.');
      return;
    }
    setFmtError(null);
    setIsSavingFormat(true);
    try {
      const nextData: ReferensiPedomanData = {
        ...referensiData,
        standarFormat: {
          ...fmtDraft,
          judul: fmtDraft.judul.trim(),
          dasarPeraturan: fmtDraft.dasarPeraturan.trim(),
          kertas: fmtDraft.kertas.trim(),
          kertasDeskripsi: fmtDraft.kertasDeskripsi.trim(),
        },
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser?.nama || 'Admin',
      };
      const res = await onSaveReferensiData(nextData, 'Memperbarui standar format pengetikan');
      if (!res.success) {
        setFmtError(res.error || 'Gagal menyimpan standar format.');
        return;
      }
      setFormatModalOpen(false);
      onToast('✔ Standar format pengetikan berhasil diperbarui!');
    } finally {
      setIsSavingFormat(false);
    }
  };

  const openAddAnatomiModal = () => {
    setEditingAnatomi(null);
    setAnaJudul('');
    setAnaIsi('');
    setAnaWarna('blue');
    setAnaError(null);
    setAnatomiModalOpen(true);
  };

  const openEditAnatomiModal = (item: StandarAnatomiItem) => {
    setEditingAnatomi(item);
    setAnaJudul(item.judul);
    setAnaIsi(item.isi);
    setAnaWarna(item.warna || 'blue');
    setAnaError(null);
    setAnatomiModalOpen(true);
  };

  const handleSaveAnatomi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!anaJudul.trim() || !anaIsi.trim()) {
      setAnaError('Judul bagian dan penjelasan anatomi wajib diisi.');
      return;
    }
    setAnaError(null);
    setIsSavingAnatomi(true);
    try {
      const nowIso = new Date().toISOString();
      const newItem: StandarAnatomiItem = {
        id: editingAnatomi?.id || `anatomi-${Date.now()}`,
        judul: anaJudul.trim(),
        isi: anaIsi.trim(),
        warna: anaWarna,
        createdAt: editingAnatomi?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      const nextAnatomi = editingAnatomi
        ? standarFormat.anatomi.map((a) => (a.id === editingAnatomi.id ? newItem : a))
        : [...standarFormat.anatomi, newItem];

      const nextData: ReferensiPedomanData = {
        ...referensiData,
        standarFormat: {
          ...standarFormat,
          anatomi: nextAnatomi,
        },
        updatedAt: nowIso,
        updatedBy: currentUser?.nama || 'Admin',
      };

      const res = await onSaveReferensiData(
        nextData,
        editingAnatomi
          ? `Memperbarui anatomi "${newItem.judul}"`
          : `Menambahkan anatomi "${newItem.judul}"`
      );
      if (!res.success) {
        setAnaError(res.error || 'Gagal menyimpan bagian anatomi.');
        return;
      }
      setAnatomiModalOpen(false);
      onToast('✔ Bagian anatomi naskah dinas berhasil disimpan!');
    } finally {
      setIsSavingAnatomi(false);
    }
  };

  // ══════════════════════════════════════════════════════════════════
  // HANDLERS: KAMUS KLASIFIKASI ARSIP
  // ══════════════════════════════════════════════════════════════════
  const openAddKlasModal = () => {
    setEditingKlas(null);
    setKlasKode('');
    setKlasNama('');
    setKlasKategori('');
    setKlasError(null);
    setKlasModalOpen(true);
  };

  const openEditKlasModal = (item: KlasifikasiReferensiItem) => {
    setEditingKlas(item);
    setKlasKode(item.kode);
    setKlasNama(item.nama);
    setKlasKategori(item.kategori);
    setKlasError(null);
    setKlasModalOpen(true);
  };

  const handleSaveKlasifikasi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const cleanKode = klasKode.trim().toUpperCase();
    const cleanNama = klasNama.trim();
    const cleanKategori = klasKategori.trim();
    if (!cleanKode || !cleanNama || !cleanKategori) {
      setKlasError('Kode klasifikasi, uraian nama, dan kategori wajib diisi.');
      return;
    }
    const dup = klasifikasiList.find(
      (k) =>
        k.id !== editingKlas?.id &&
        k.kode.trim().toUpperCase() === cleanKode
    );
    if (dup) {
      setKlasError(`Kode klasifikasi "${cleanKode}" sudah terdaftar.`);
      return;
    }

    setKlasError(null);
    setIsSavingKlas(true);
    try {
      const nowIso = new Date().toISOString();
      const newItem: KlasifikasiReferensiItem = {
        id: editingKlas?.id || `klas-${Date.now()}`,
        kode: cleanKode,
        nama: cleanNama,
        kategori: cleanKategori,
        createdAt: editingKlas?.createdAt || nowIso,
        updatedAt: nowIso,
      };
      const nextList = editingKlas
        ? klasifikasiList.map((k) => (k.id === editingKlas.id ? newItem : k))
        : [newItem, ...klasifikasiList];

      const nextData: ReferensiPedomanData = {
        ...referensiData,
        klasifikasiList: nextList,
        updatedAt: nowIso,
        updatedBy: currentUser?.nama || 'Admin',
      };
      const res = await onSaveReferensiData(
        nextData,
        editingKlas ? `Memperbarui kode klasifikasi ${cleanKode}` : `Menambahkan kode klasifikasi ${cleanKode}`
      );
      if (!res.success) {
        setKlasError(res.error || 'Gagal menyimpan kode klasifikasi.');
        return;
      }
      setKlasModalOpen(false);
      onToast(`✔ Kode klasifikasi ${cleanKode} berhasil disimpan!`);
    } finally {
      setIsSavingKlas(false);
    }
  };

  // ══════════════════════════════════════════════════════════════════
  // HANDLER: KONFIRMASI HAPUS (TERMASUK HAPUS FILE GOOGLE DRIVE TERKAIT)
  // ══════════════════════════════════════════════════════════════════
  const handleConfirmDelete = async () => {
    if (!isAdmin || !deleteTarget) return;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      let nextData: ReferensiPedomanData = referensiData;
      let actionDesc = '';

      if (deleteTarget.type === 'template') {
        const target = deleteTarget.item;
        if (target.driveFileId && config?.appsScriptUrl) {
          const delDrive = await deleteReferensiFileFromDriveSync(
            'template',
            target.driveFileId,
            target.judul,
            config,
            currentUser ? { nama: currentUser.nama, role: currentUser.role } : undefined
          );
          if (!delDrive.success) {
            setDeleteError(delDrive.error || 'Gagal menghapus file template terkait di Google Drive.');
            setIsDeleting(false);
            return;
          }
        }
        nextData = {
          ...referensiData,
          templates: templates.filter((t) => t.id !== target.id),
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser?.nama || 'Admin',
        };
        actionDesc = `Menghapus template "${target.judul}"`;
      } else if (deleteTarget.type === 'hukum') {
        const target = deleteTarget.item;
        if (target.driveFileId && config?.appsScriptUrl) {
          const delDrive = await deleteReferensiFileFromDriveSync(
            'hukum',
            target.driveFileId,
            target.judul,
            config,
            currentUser ? { nama: currentUser.nama, role: currentUser.role } : undefined
          );
          if (!delDrive.success) {
            setDeleteError(delDrive.error || 'Gagal menghapus file peraturan terkait di Google Drive.');
            setIsDeleting(false);
            return;
          }
        }
        nextData = {
          ...referensiData,
          hukumList: hukumList.filter((h) => h.id !== target.id),
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser?.nama || 'Admin',
        };
        actionDesc = `Menghapus dasar hukum "${target.judul}"`;
      } else if (deleteTarget.type === 'anatomi') {
        const target = deleteTarget.item;
        nextData = {
          ...referensiData,
          standarFormat: {
            ...standarFormat,
            anatomi: standarFormat.anatomi.filter((a) => a.id !== target.id),
          },
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser?.nama || 'Admin',
        };
        actionDesc = `Menghapus bagian anatomi "${target.judul}"`;
      } else if (deleteTarget.type === 'klasifikasi') {
        const target = deleteTarget.item;
        nextData = {
          ...referensiData,
          klasifikasiList: klasifikasiList.filter((k) => k.id !== target.id),
          updatedAt: new Date().toISOString(),
          updatedBy: currentUser?.nama || 'Admin',
        };
        actionDesc = `Menghapus kode klasifikasi ${target.kode}`;
      }

      const saveRes = await onSaveReferensiData(nextData, actionDesc);
      if (!saveRes.success) {
        setDeleteError(saveRes.error || 'Gagal memperbarui database setelah penghapusan.');
        setIsDeleting(false);
        return;
      }

      setDeleteTarget(null);
      onToast(`✔ ${actionDesc} berhasil dilakukan!`);
    } catch (err: any) {
      setDeleteError(err?.message || 'Terjadi kesalahan saat menghapus data.');
    } finally {
      setIsDeleting(false);
    }
  };

  const getAnatomiCardClass = (warna?: StandarAnatomiItem['warna']) => {
    switch (warna) {
      case 'emerald':
        return { box: 'border-emerald-200 bg-emerald-50/40', title: 'text-emerald-800' };
      case 'amber':
        return { box: 'border-amber-200 bg-amber-50/40', title: 'text-amber-800' };
      case 'slate':
        return { box: 'border-slate-200 bg-slate-50/60', title: 'text-slate-800' };
      case 'blue':
      default:
        return { box: 'border-blue-200 bg-blue-50/40', title: 'text-[#0f4c82]' };
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200/90 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-100 text-[#0f4c82] flex items-center justify-center shrink-0 mt-0.5">
            <BookOpen className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 font-heading">
              Pusat Referensi & Pedoman Tata Naskah Dinas BPS
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 max-w-2xl leading-relaxed">
              Kumpulan template resmi Microsoft Word, landasan peraturan perundang-undangan kearsipan, standar format & margin, serta kamus kode klasifikasi persuratan resmi BPS Provinsi Kalimantan Barat.
            </p>
          </div>
        </div>
        {isAdmin && (
          <div className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-[11px] font-bold text-[#0f4c82] flex items-center gap-1.5 shrink-0 self-start lg:self-center">
            <FolderOpen className="w-3.5 h-3.5 shrink-0" />
            <span>Mode Kelola Admin Aktif (Drive & Database Tersinkron)</span>
          </div>
        )}
      </div>

      {/* Sub Tabs Navigation */}
      <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-xs flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveSubTab('template')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
            activeSubTab === 'template'
              ? 'bg-[#0f4c82] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span>Template Naskah Word ({templates.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('format')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
            activeSubTab === 'format'
              ? 'bg-[#0f4c82] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span>Standar Format & Anatomi</span>
        </button>

        <button
          onClick={() => setActiveSubTab('hukum')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
            activeSubTab === 'hukum'
              ? 'bg-[#0f4c82] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Scale className="w-3.5 h-3.5 shrink-0" />
          <span>Dasar Hukum & Peraturan ({hukumList.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('klasifikasi')}
          className={`px-3.5 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
            activeSubTab === 'klasifikasi'
              ? 'bg-[#0f4c82] text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Search className="w-3.5 h-3.5 shrink-0" />
          <span>Kamus Klasifikasi Arsip ({klasifikasiList.length})</span>
        </button>
      </div>

      {/* SUB TAB 1: TEMPLATE WORD */}
      {activeSubTab === 'template' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-[#0f4c82] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" />
              <span>
                Klik <strong>"Unduh Template"</strong> pada jenis naskah yang diinginkan untuk mendapatkan berkas siap pakai berkop resmi BPS Kalbar.
              </span>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={openAddTemplateModal}
                className="px-3.5 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Template</span>
              </button>
            )}
          </div>

          {templates.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Belum ada template naskah dinas yang tersedia.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map((tpl) => {
                const hasUploadedFile = Boolean(tpl.driveFileId || sessionFileCache[tpl.id]);
                const extBadge = (tpl.format || 'DOC').toLowerCase();
                return (
                  <div
                    key={tpl.id}
                    className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition-colors flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-[#0f4c82]">
                            {tpl.jenis}
                          </span>
                          {hasUploadedFile && (
                            <span
                              className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                              title={tpl.namaFile || tpl.judul}
                            >
                              Drive: Template
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-mono-tabular text-slate-400">
                            {tpl.format} · {tpl.ukuran}
                          </span>
                          {isAdmin && (
                            <div className="flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => openEditTemplateModal(tpl)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#0f4c82] hover:bg-blue-50 transition-colors cursor-pointer"
                                title="Edit template & ganti file"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget({ type: 'template', item: tpl });
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title="Hapus template"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <h3 className="text-sm font-bold text-slate-900 mt-2 font-heading">
                        {tpl.judul}
                      </h3>

                      {tpl.namaFile && (
                        <div className="text-[11px] text-emerald-700 font-medium mt-0.5 truncate" title={tpl.namaFile}>
                          Berkas Drive: {tpl.namaFile}
                        </div>
                      )}

                      <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                        {tpl.deskripsi}
                      </p>

                      {tpl.struktur && tpl.struktur.length > 0 && (
                        <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5">
                          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                            Struktur Pokok Naskah:
                          </span>
                          <ul className="text-[11px] text-slate-600 space-y-1 list-disc list-inside">
                            {tpl.struktur.slice(0, 4).map((s, idx) => (
                              <li key={idx} className="truncate">{s}</li>
                            ))}
                            {tpl.struktur.length > 4 && (
                              <li className="text-slate-400 font-medium">
                                +{tpl.struktur.length - 4} elemen lainnya
                              </li>
                            )}
                          </ul>
                        </div>
                      )}

                      {tpl.keterangan && (
                        <div className="mt-2.5 text-[11px] text-slate-400 italic">
                          {tpl.keterangan}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenTemplateFile(tpl)}
                        className="py-2.5 px-3.5 rounded-xl font-bold text-xs border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-[#0f4c82] flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                        title={`Buka File ${tpl.judul}`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Buka File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadTemplateFile(tpl)}
                        className="flex-1 py-2.5 px-4 rounded-xl font-bold text-xs bg-[#0f4c82] hover:bg-[#1a6bb5] text-white flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>
                          Unduh Template ({hasUploadedFile ? `.${extBadge}` : '.doc'})
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB TAB 2: STANDAR FORMAT & ANATOMI */}
      {activeSubTab === 'format' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6 text-xs text-slate-700">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 font-heading mb-1">
                {standarFormat.judul}
              </h3>
              <p className="text-xs text-slate-500">
                {standarFormat.dasarPeraturan}
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={openEditFormatModal}
                className="px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-[#0f4c82] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Standar Pengetikan</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="text-[11px] font-bold uppercase text-[#0f4c82] tracking-wider">01. Kertas & Ukuran</span>
              <div className="text-sm font-bold text-slate-900">{standarFormat.kertas}</div>
              <p className="text-[11px] text-slate-500">
                {standarFormat.kertasDeskripsi}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="text-[11px] font-bold uppercase text-[#0f4c82] tracking-wider">02. Margin / Batas Tepi</span>
              <div className="font-mono-tabular font-bold text-slate-900 space-y-0.5">
                <div>Kiri: {standarFormat.margin.kiri}</div>
                <div>Kanan: {standarFormat.margin.kanan}</div>
                <div>Atas: {standarFormat.margin.atas} · Bawah: {standarFormat.margin.bawah}</div>
              </div>
              <p className="text-[11px] text-slate-500">
                {standarFormat.margin.deskripsi}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="text-[11px] font-bold uppercase text-[#0f4c82] tracking-wider">03. Tipografi & Huruf</span>
              <div className="text-sm font-bold text-slate-900">{standarFormat.font.pilihan}</div>
              <div className="text-[11px] text-slate-500">Spasi pengetikan: {standarFormat.font.spasi}</div>
              <p className="text-[11px] text-slate-500">
                {standarFormat.font.deskripsi}
              </p>
            </div>
          </div>

          {/* Anatomi Struktur Surat */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-sm text-slate-900">
                Anatomi Pokok Naskah Dinas
              </h4>
              {isAdmin && (
                <button
                  type="button"
                  onClick={openAddAnatomiModal}
                  className="px-3 py-1.5 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Bagian Anatomi</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              {standarFormat.anatomi.map((ana) => {
                const cls = getAnatomiCardClass(ana.warna);
                return (
                  <div
                    key={ana.id}
                    className={`p-4 rounded-xl border ${cls.box} flex items-start justify-between gap-3`}
                  >
                    <div className="flex-1 min-w-0">
                      <span className={`font-bold text-xs ${cls.title}`}>{ana.judul}</span>
                      <p className="text-slate-600 mt-1 leading-relaxed">{ana.isi}</p>
                    </div>
                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditAnatomiModal(ana)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#0f4c82] hover:bg-white/80 transition-colors cursor-pointer"
                          title="Edit bagian anatomi"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget({ type: 'anatomi', item: ana });
                          }}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-white/80 transition-colors cursor-pointer"
                          title="Hapus bagian anatomi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB TAB 3: DASAR HUKUM & PERATURAN */}
      {activeSubTab === 'hukum' && (
        <div className="space-y-3">
          {isAdmin && (
            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  File dokumen dasar hukum yang diunggah akan disimpan ke folder <strong>Pedoman & Peraturan</strong> Google Drive sesuai judul dokumen.
                </span>
              </div>
              <button
                type="button"
                onClick={openAddHukumModal}
                className="px-3.5 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Dasar Hukum / Peraturan</span>
              </button>
            </div>
          )}

          {hukumList.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              Belum ada data dasar hukum & peraturan yang terdaftar.
            </div>
          ) : (
            hukumList.map((hukum) => {
              const hasUploadedFile = Boolean(hukum.driveFileId || sessionFileCache[hukum.id]);
              return (
                <div
                  key={hukum.id}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 max-w-3xl">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900">
                        {hukum.kategori}
                      </span>
                      <span className="text-xs font-mono-tabular font-bold text-slate-800">
                        {hukum.nomor} Tahun {hukum.tahun}
                      </span>
                      {hasUploadedFile && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Drive: Pedoman & Peraturan
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 font-heading">
                      {hukum.judul}
                    </h3>
                    {hukum.namaFile && (
                      <div className="text-[11px] text-emerald-700 font-medium">
                        Berkas: {hukum.namaFile}
                        {hukum.ukuran ? ` · ${hukum.ukuran}` : ''}
                      </div>
                    )}
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {hukum.deskripsi}
                    </p>
                  </div>

                  <div className="shrink-0 flex items-center gap-2 flex-wrap">
                    {hasUploadedFile && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenHukumFile(hukum)}
                          className="px-3 py-2 rounded-xl border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-xs font-bold text-[#0f4c82] flex items-center gap-1.5 shadow-xs cursor-pointer"
                          title={`Buka file ${hukum.judul}`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Buka File</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadHukumFile(hukum)}
                          className="px-3 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-xs font-bold text-white flex items-center gap-1.5 shadow-xs cursor-pointer"
                          title={`Unduh ${hukum.namaFile || hukum.judul}`}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh</span>
                        </button>
                      </>
                    )}

                    {(!hasUploadedFile || sanitizeExternalUrl(hukum.linkDownload)) && (
                      <a
                        href={sanitizeExternalUrl(hukum.linkDownload, 'https://kalbar.bps.go.id')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 shadow-xs"
                      >
                        <span>Portal JDIH</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}

                    {isAdmin && (
                      <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
                        <button
                          type="button"
                          onClick={() => openEditHukumModal(hukum)}
                          className="p-2 rounded-lg text-slate-500 hover:text-[#0f4c82] hover:bg-blue-50 transition-colors cursor-pointer"
                          title="Edit peraturan & file"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget({ type: 'hukum', item: hukum });
                          }}
                          className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Hapus peraturan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUB TAB 4: KAMUS KLASIFIKASI ARSIP */}
      {activeSubTab === 'klasifikasi' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 font-heading">
                Kamus Kode Klasifikasi Arsip dan Persuratan BPS
              </h3>
              <p className="text-xs text-slate-500">
                Pilih atau salin kode klasifikasi untuk mengisi nomor surat dinas keluar.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Cari kode atau kategori..."
                  value={searchKlasifikasi}
                  onChange={(e) => setSearchKlasifikasi(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:border-[#1a6bb5] outline-none"
                />
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={openAddKlasModal}
                  className="px-3.5 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Kode</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2">
            {filteredKlasifikasi.map((item) => {
              const isCopied = copiedKode === item.kode;
              return (
                <div
                  key={item.id || item.kode}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white hover:border-[#1a6bb5] transition-colors flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-tabular font-black text-sm text-[#0f4c82]">
                        {item.kode}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-slate-200 text-slate-700">
                        {item.kategori}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-800 mt-1">
                      {item.nama}
                    </p>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyKode(item.kode)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#0f4c82] hover:bg-blue-50 transition-colors cursor-pointer"
                      title="Salin kode"
                    >
                      {isCopied ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    </button>
                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditKlasModal(item)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#0f4c82] hover:bg-blue-50 transition-colors cursor-pointer"
                          title="Edit kode klasifikasi"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget({ type: 'klasifikasi', item });
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Hapus kode klasifikasi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT TEMPLATE WORD (KHUSUS ADMIN) */}
      {isAdmin && templateModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-xl w-full p-6 shadow-lg border border-slate-200 max-h-[90dvh] overflow-y-auto text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-[#0f4c82] flex items-center justify-center">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingTemplate ? 'Edit Template Naskah Dinas' : 'Tambah Template Naskah Dinas'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    File template akan disimpan otomatis ke folder <strong>Template</strong> di Google Drive.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSavingTemplate && setTemplateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTemplate} className="mt-4 space-y-4 text-xs">
              {tplError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{tplError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nama / Judul Template <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={tplJudul}
                  onChange={(e) => setTplJudul(e.target.value)}
                  placeholder="Contoh: Template Resmi Surat Dinas Biasa BPS"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                  required
                />
                {tplJudul.trim() && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Nama file di Google Drive (Folder Template):{' '}
                    <strong className="text-[#0f4c82]">
                      {buildReferensiDriveFileName(
                        tplJudul,
                        tplUploadFile?.name || editingTemplate?.namaFile,
                        (editingTemplate?.format || 'docx').toLowerCase()
                      )}
                    </strong>
                  </p>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Jenis Naskah Dinas <span className="text-rose-500">*</span>
                </label>
                <input
                  list="jenis-naskah-referensi-list"
                  value={tplJenis}
                  onChange={(e) => setTplJenis(e.target.value)}
                  placeholder="Pilih atau ketik jenis naskah dinas"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                  required
                />
                <datalist id="jenis-naskah-referensi-list">
                  {JENIS_NASKAH_OPTIONS.map((j) => (
                    <option key={j} value={j} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Deskripsi Penggunaan <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={tplDeskripsi}
                  onChange={(e) => setTplDeskripsi(e.target.value)}
                  placeholder="Jelaskan kegunaan template naskah dinas ini..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Struktur Pokok Naskah (1 baris per poin)
                </label>
                <textarea
                  rows={4}
                  value={tplStrukturText}
                  onChange={(e) => setTplStrukturText(e.target.value)}
                  placeholder={'Kepala Surat (Kop BPS, Alamat)\nNomor, Sifat, Lampiran, Perihal\nBatang Tubuh Surat\nKaki Surat & Tanda Tangan'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Keterangan / Catatan Tambahan
                </label>
                <input
                  type="text"
                  value={tplKeterangan}
                  onChange={(e) => setTplKeterangan(e.target.value)}
                  placeholder="Contoh: Format margin kiri 3cm, kanan 2cm, Arial 11pt."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="block font-bold text-slate-800">
                  Unggah File Template (.doc, .docx, .pdf — Maks. 15 MB)
                </label>
                {editingTemplate?.driveFileId && !tplUploadFile && (
                  <div className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    File aktif saat ini di folder Template: <strong>{editingTemplate.namaFile}</strong>. Unggah file baru jika ingin menggantinya (file lama akan otomatis dihapus setelah file baru berhasil diunggah).
                  </div>
                )}
                <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#0f4c82] bg-white cursor-pointer transition-colors">
                  <Upload className="w-4 h-4 text-[#0f4c82]" />
                  <span className="font-semibold text-slate-700">
                    {tplUploadFile
                      ? `${tplUploadFile.name} (${formatReadableFileSize(tplUploadFile.size)})`
                      : 'Pilih Berkas Template untuk Diunggah ke Google Drive'}
                  </span>
                  <input
                    type="file"
                    accept=".doc,.docx,.pdf"
                    onChange={handleTemplateFileSelect}
                    className="hidden"
                  />
                </label>
                {tplUploadFile && (
                  <button
                    type="button"
                    onClick={() => setTplUploadFile(null)}
                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Batalkan pilihan file baru
                  </button>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSavingTemplate}
                  onClick={() => setTemplateModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingTemplate}
                  className="px-4 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSavingTemplate && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isSavingTemplate ? 'Menyimpan...' : 'Simpan Template'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT DASAR HUKUM & PERATURAN (KHUSUS ADMIN) */}
      {isAdmin && hukumModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-xl w-full p-6 shadow-lg border border-slate-200 max-h-[90dvh] overflow-y-auto text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingHukum ? 'Edit Dasar Hukum & Peraturan' : 'Tambah Dasar Hukum & Peraturan'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    File dokumen akan disimpan otomatis ke folder <strong>Pedoman & Peraturan</strong> Google Drive.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSavingHukum && setHukumModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveHukum} className="mt-4 space-y-4 text-xs">
              {hukumError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{hukumError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Judul Peraturan / Dokumen <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={hukumJudul}
                  onChange={(e) => setHukumJudul(e.target.value)}
                  placeholder="Contoh: Peraturan Kepala BPS tentang Tata Naskah Dinas di Lingkungan BPS"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                  required
                />
                {hukumJudul.trim() && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Nama file di Google Drive (Folder Pedoman & Peraturan):{' '}
                    <strong className="text-[#0f4c82]">
                      {buildReferensiDriveFileName(
                        hukumJudul,
                        hukumUploadFile?.name || editingHukum?.namaFile,
                        'pdf'
                      )}
                    </strong>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Nomor Peraturan <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={hukumNomor}
                    onChange={(e) => setHukumNomor(e.target.value)}
                    placeholder="Peraturan BPS No. 11"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Tahun <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={hukumTahun}
                    onChange={(e) => setHukumTahun(e.target.value)}
                    placeholder="2021"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Kategori <span className="text-rose-500">*</span>
                  </label>
                  <input
                    list="kategori-hukum-list"
                    value={hukumKategori}
                    onChange={(e) => setHukumKategori(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                    required
                  />
                  <datalist id="kategori-hukum-list">
                    {KATEGORI_HUKUM_OPTIONS.map((kat) => (
                      <option key={kat} value={kat} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Deskripsi / Ringkasan Isi
                </label>
                <textarea
                  rows={3}
                  value={hukumDeskripsi}
                  onChange={(e) => setHukumDeskripsi(e.target.value)}
                  placeholder="Ringkasan ketentuan dalam peraturan ini..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tautan Portal JDIH / Referensi Eksternal (Opsional)
                </label>
                <input
                  type="url"
                  value={hukumLink}
                  onChange={(e) => setHukumLink(e.target.value)}
                  placeholder="https://jdih.bps.go.id/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-[#0f4c82] outline-none"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="block font-bold text-slate-800">
                  Unggah File Peraturan (.pdf, .doc, .docx — Maks. 15 MB)
                </label>
                {editingHukum?.driveFileId && !hukumUploadFile && (
                  <div className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    File aktif di folder Pedoman & Peraturan: <strong>{editingHukum.namaFile}</strong>. Unggah file baru jika ingin menggantinya.
                  </div>
                )}
                <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#0f4c82] bg-white cursor-pointer transition-colors">
                  <Upload className="w-4 h-4 text-[#0f4c82]" />
                  <span className="font-semibold text-slate-700">
                    {hukumUploadFile
                      ? `${hukumUploadFile.name} (${formatReadableFileSize(hukumUploadFile.size)})`
                      : 'Pilih File Dokumen Peraturan untuk Diunggah'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    onChange={handleHukumFileSelect}
                    className="hidden"
                  />
                </label>
                {hukumUploadFile && (
                  <button
                    type="button"
                    onClick={() => setHukumUploadFile(null)}
                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                  >
                    Batalkan pilihan file baru
                  </button>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSavingHukum}
                  onClick={() => setHukumModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingHukum}
                  className="px-4 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSavingHukum && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isSavingHukum ? 'Menyimpan...' : 'Simpan Peraturan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDIT STANDAR PENGETIKAN (KHUSUS ADMIN) */}
      {isAdmin && formatModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-xl w-full p-6 shadow-lg border border-slate-200 max-h-[90dvh] overflow-y-auto text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Edit Standar Format Pengetikan</h3>
              <button
                type="button"
                onClick={() => !isSavingFormat && setFormatModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveStandarFormat} className="mt-4 space-y-3.5 text-xs">
              {fmtError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {fmtError}
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Judul Standar Format</label>
                <input
                  type="text"
                  value={fmtDraft.judul}
                  onChange={(e) => setFmtDraft({ ...fmtDraft, judul: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-[#0f4c82]"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Dasar Peraturan Rujukan</label>
                <input
                  type="text"
                  value={fmtDraft.dasarPeraturan}
                  onChange={(e) => setFmtDraft({ ...fmtDraft, dasarPeraturan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-[#0f4c82]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Spesifikasi Kertas</label>
                  <input
                    type="text"
                    value={fmtDraft.kertas}
                    onChange={(e) => setFmtDraft({ ...fmtDraft, kertas: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-[#0f4c82]"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Catatan Kertas</label>
                  <input
                    type="text"
                    value={fmtDraft.kertasDeskripsi}
                    onChange={(e) => setFmtDraft({ ...fmtDraft, kertasDeskripsi: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-[#0f4c82]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Margin Kiri</label>
                  <input
                    type="text"
                    value={fmtDraft.margin.kiri}
                    onChange={(e) =>
                      setFmtDraft({ ...fmtDraft, margin: { ...fmtDraft.margin, kiri: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Margin Kanan</label>
                  <input
                    type="text"
                    value={fmtDraft.margin.kanan}
                    onChange={(e) =>
                      setFmtDraft({ ...fmtDraft, margin: { ...fmtDraft.margin, kanan: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Margin Atas</label>
                  <input
                    type="text"
                    value={fmtDraft.margin.atas}
                    onChange={(e) =>
                      setFmtDraft({ ...fmtDraft, margin: { ...fmtDraft.margin, atas: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Margin Bawah</label>
                  <input
                    type="text"
                    value={fmtDraft.margin.bawah}
                    onChange={(e) =>
                      setFmtDraft({ ...fmtDraft, margin: { ...fmtDraft.margin, bawah: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Keterangan Margin</label>
                <input
                  type="text"
                  value={fmtDraft.margin.deskripsi}
                  onChange={(e) =>
                    setFmtDraft({ ...fmtDraft, margin: { ...fmtDraft.margin, deskripsi: e.target.value } })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Pilihan Huruf (Font)</label>
                  <input
                    type="text"
                    value={fmtDraft.font.pilihan}
                    onChange={(e) =>
                      setFmtDraft({ ...fmtDraft, font: { ...fmtDraft.font, pilihan: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Spasi Baris</label>
                  <input
                    type="text"
                    value={fmtDraft.font.spasi}
                    onChange={(e) =>
                      setFmtDraft({ ...fmtDraft, font: { ...fmtDraft.font, spasi: e.target.value } })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Catatan Tipografi</label>
                <input
                  type="text"
                  value={fmtDraft.font.deskripsi}
                  onChange={(e) =>
                    setFmtDraft({ ...fmtDraft, font: { ...fmtDraft.font, deskripsi: e.target.value } })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setFormatModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingFormat}
                  className="px-4 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSavingFormat && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan Standar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT BAGIAN ANATOMI (KHUSUS ADMIN) */}
      {isAdmin && anatomiModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-lg border border-slate-200 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingAnatomi ? 'Edit Bagian Anatomi Naskah' : 'Tambah Bagian Anatomi Naskah'}
              </h3>
              <button
                type="button"
                onClick={() => !isSavingAnatomi && setAnatomiModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAnatomi} className="mt-4 space-y-3.5 text-xs">
              {anaError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {anaError}
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Judul Bagian Anatomi</label>
                <input
                  type="text"
                  value={anaJudul}
                  onChange={(e) => setAnaJudul(e.target.value)}
                  placeholder="Contoh: D. Lampiran Naskah"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-[#0f4c82]"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Penjelasan / Ketentuan</label>
                <textarea
                  rows={4}
                  value={anaIsi}
                  onChange={(e) => setAnaIsi(e.target.value)}
                  placeholder="Uraikan elemen dan aturan penulisan bagian ini..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-[#0f4c82]"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tema Warna Kartu</label>
                <select
                  value={anaWarna}
                  onChange={(e) => setAnaWarna(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-[#0f4c82]"
                >
                  <option value="blue">Biru (Standar Kepala)</option>
                  <option value="emerald">Hijau (Standar Batang Tubuh)</option>
                  <option value="amber">Kuning/Amber (Standar Kaki)</option>
                  <option value="slate">Abu-abu Netral</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAnatomiModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingAnatomi}
                  className="px-4 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSavingAnatomi && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan Bagian</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT KLASIFIKASI ARSIP (KHUSUS ADMIN) */}
      {isAdmin && klasModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-lg border border-slate-200 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editingKlas ? 'Edit Kode Klasifikasi Arsip' : 'Tambah Kode Klasifikasi Arsip'}
              </h3>
              <button
                type="button"
                onClick={() => !isSavingKlas && setKlasModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveKlasifikasi} className="mt-4 space-y-3.5 text-xs">
              {klasError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {klasError}
                </div>
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Kode Klasifikasi</label>
                <input
                  type="text"
                  value={klasKode}
                  onChange={(e) => setKlasKode(e.target.value)}
                  placeholder="Contoh: VS.100"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono-tabular uppercase outline-none focus:border-[#0f4c82]"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Kategori</label>
                <input
                  type="text"
                  value={klasKategori}
                  onChange={(e) => setKlasKategori(e.target.value)}
                  placeholder="Contoh: Statistik Sosial"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-[#0f4c82]"
                  required
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Uraian Klasifikasi</label>
                <textarea
                  rows={2}
                  value={klasNama}
                  onChange={(e) => setKlasNama(e.target.value)}
                  placeholder="Contoh: Statistik Sosial (Susenas, Sakernas, Podes)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none focus:border-[#0f4c82]"
                  required
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setKlasModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingKlas}
                  className="px-4 py-2 rounded-xl bg-[#0f4c82] hover:bg-[#1a6bb5] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSavingKlas && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan Kode</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS (KHUSUS ADMIN) */}
      {isAdmin && deleteTarget && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-[2px] z-[65] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-lg border border-slate-200 text-slate-900 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Konfirmasi Penghapusan Data</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Anda akan menghapus{' '}
                  <strong>
                    {deleteTarget.type === 'template'
                      ? deleteTarget.item.judul
                      : deleteTarget.type === 'hukum'
                      ? deleteTarget.item.judul
                      : deleteTarget.type === 'anatomi'
                      ? deleteTarget.item.judul
                      : `${deleteTarget.item.kode} — ${deleteTarget.item.nama}`}
                  </strong>
                  .
                  {((deleteTarget.type === 'template' || deleteTarget.type === 'hukum') &&
                    deleteTarget.item.driveFileId) && (
                    <span className="block mt-1.5 text-rose-700 font-medium">
                      Berkas terkait di Google Drive (<strong>{deleteTarget.item.namaFile}</strong>) juga akan ikut dihapus secara otomatis.
                    </span>
                  )}
                </p>
              </div>
            </div>

            {deleteError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isDeleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <FilePreviewModal
        file={previewFile}
        rootFolderId={rootFolderId}
        onClose={() => setPreviewFile(null)}
        onToast={onToast}
      />
    </div>
  );
};
