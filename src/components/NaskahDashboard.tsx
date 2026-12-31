import React, { useState } from 'react';
import {
  FileText,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Archive,
  ArrowRight,
  Upload,
  Search,
  BookOpen,
  ShieldCheck,
  Sparkles,
  Layers,
  FileCheck,
  CheckSquare,
  Users,
  Settings,
  Database,
  ExternalLink,
  Table2,
  Eye,
  Building,
  UserCheck,
  ChevronDown,
} from 'lucide-react';
import { AppConfig, NaskahDinas, StatusNaskah, UserProfile } from '../types';
import { NaskahTimelineModal } from './NaskahTimelineModal';
import { formatTanggalIndo } from '../utils/storage';
import {
  filterNaskahForUser,
  isNaskahAssignedToVerifikator,
  isNaskahOwnedByKonseptor,
} from '../utils/naskahStorage';

interface NaskahDashboardProps {
  naskahList: NaskahDinas[];
  currentUser: UserProfile;
  config?: AppConfig;
  onNavigateTab: (tab: 'dashboard' | 'pengajuan' | 'verifikasi' | 'arsip' | 'pedoman' | 'penomoran' | 'pengguna') => void;
  onSelectNaskahDetail: (naskah: NaskahDinas) => void;
  onOpenSettings?: () => void;
  onOpenSetupDatabase?: () => void;
}

export const NaskahDashboard: React.FC<NaskahDashboardProps> = ({
  naskahList,
  currentUser,
  config,
  onNavigateTab,
  onSelectNaskahDetail,
  onOpenSettings,
  onOpenSetupDatabase,
}) => {
  const [selectedTimelineNaskah, setSelectedTimelineNaskah] = useState<NaskahDinas | null>(null);
  const [isAlurOpen, setIsAlurOpen] = useState(false);

  const scopedNaskahList = filterNaskahForUser(
    naskahList,
    currentUser,
    config?.pemetaanVerifikator
  );

  const countDiajukan = scopedNaskahList.filter(
    (n) => n.status === 'MENUNGGU_VERIFIKASI' || n.status === 'DRAF_DIAJUKAN' || n.status === 'SEDANG_DIPERIKSA'
  ).length;
  const countPerbaikan = scopedNaskahList.filter((n) => n.status === 'PERLU_PERBAIKAN').length;
  const countTerverifikasi = scopedNaskahList.filter(
    (n) =>
      n.status === 'MENUNGGU_PENOMORAN' ||
      n.status === 'NOMOR_DITERBITKAN' ||
      n.status === 'MENUNGGU_DOKUMEN_FINAL' ||
      n.status === 'TERVERIFIKASI'
  ).length;
  const countFinal = scopedNaskahList.filter((n) => n.status === 'SELESAI_ARSIP' || n.status === 'FINAL_DIARSIPKAN').length;
  const countTotal = scopedNaskahList.length;

  // Pending for current user role
  const pendingForCurrentUser = scopedNaskahList.filter((n) => {
    if (currentUser.role === 'KONSEPTOR') {
      return (
        (n.status === 'PERLU_PERBAIKAN' || n.status === 'NOMOR_DITERBITKAN' || n.status === 'MENUNGGU_DOKUMEN_FINAL') &&
        isNaskahOwnedByKonseptor(n, currentUser)
      );
    }
    if (currentUser.role === 'ADMIN' || currentUser.role === 'ARSIPARIS') {
      return (
        n.status === 'MENUNGGU_VERIFIKASI' ||
        n.status === 'DRAF_DIAJUKAN' ||
        n.status === 'MENUNGGU_PENOMORAN' ||
        n.status === 'TERVERIFIKASI'
      );
    }
    if (currentUser.role.startsWith('VERIFIKATOR_')) {
      return (
        isNaskahAssignedToVerifikator(n, currentUser, config?.pemetaanVerifikator) &&
        (n.status === 'MENUNGGU_VERIFIKASI' || n.status === 'DRAF_DIAJUKAN')
      );
    }
    return false;
  });

  // Konseptor / scoped submissions
  const mySubmissions = scopedNaskahList;

  const handleMetricClick = (preferredTab: 'pengajuan' | 'verifikasi' | 'arsip' | 'penomoran') => {
    if (currentUser.allowedTabs.includes(preferredTab)) {
      onNavigateTab(preferredTab);
    } else {
      // Fallback to dashboard or permitted tab
      if (currentUser.role === 'KONSEPTOR' && currentUser.allowedTabs.includes('pengajuan')) {
        onNavigateTab('pengajuan');
      } else if (currentUser.allowedTabs.includes('arsip')) {
        onNavigateTab('arsip');
      }
    }
  };

  const getRoleDisplayName = (role: string) => {
    if (role === 'ADMIN') return 'Administrator Tata Usaha';
    if (role === 'ARSIPARIS') return 'Arsiparis Ahli';
    if (role === 'KONSEPTOR') return 'Konseptor Pegawai';
    if (role === 'VIEWER') return 'Viewer / Tamu Eksternal';
    return `Verifikator ${currentUser.nama} (${role.replace('VERIFIKATOR_', 'Tim ')})`;
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Welcome & Role Context Banner */}
      <div className="bg-gradient-to-r from-[#0f4c82] via-[#1a6bb5] to-[#1a7a4a] text-white p-4 sm:p-5 lg:p-6 rounded-2xl shadow-md relative overflow-hidden">
        <div className="absolute top-0 right-0 w-72 h-72 bg-white/5 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col gap-3.5 lg:gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#e06c1a] text-white uppercase tracking-wider mb-2 shadow-xs whitespace-nowrap">
              <span>{getRoleDisplayName(currentUser.role)}</span>
            </div>
            <h2 className="text-lg sm:text-xl lg:text-2xl font-black font-heading tracking-tight leading-snug text-balance">
              Selamat Datang, {currentUser.nama}
            </h2>
            <p className="text-xs sm:text-[13px] text-blue-100 mt-1 max-w-4xl leading-relaxed">
              Unit: <strong className="text-amber-300 font-semibold">{currentUser.unitKerja}</strong> · Jabatan: {currentUser.jabatan}. Pantau alur penyusunan naskah dinas, verifikasi mutu tata kearsipan, hingga pengesahan dan penyimpanan arsip digital BPS Provinsi Kalimantan Barat.
            </p>
          </div>

          {/* Role-tailored action buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/15">
            {/* Konseptor Actions */}
            {currentUser.allowedTabs.includes('pengajuan') && (
              <button
                onClick={() => onNavigateTab('pengajuan')}
                className="px-3.5 py-2 rounded-xl bg-white text-[#0f4c82] hover:bg-blue-50 font-bold text-xs shadow-sm transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>+ Ajukan Draf Naskah</span>
              </button>
            )}

            {/* Verifikator Actions */}
            {currentUser.allowedTabs.includes('verifikasi') && (
              <button
                onClick={() => onNavigateTab('verifikasi')}
                className="px-3.5 py-2 rounded-xl bg-white text-[#0f4c82] hover:bg-blue-50 font-bold text-xs shadow-sm transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Buka Meja Verifikasi</span>
                {countDiajukan > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white font-extrabold text-[10px] inline-flex items-center justify-center font-mono-tabular">
                    {countDiajukan}
                  </span>
                )}
              </button>
            )}

            {/* Arsiparis / Admin Arsip Digital */}
            {currentUser.allowedTabs.includes('arsip') && (
              <button
                onClick={() => onNavigateTab('arsip')}
                className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold text-xs transition-all border border-white/20 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5 shrink-0" />
                <span>Arsip Digital ({countFinal})</span>
              </button>
            )}

            {/* Admin Exclusive Quick Actions */}
            {currentUser.role === 'ADMIN' && (
              <>
                <button
                  onClick={() => onNavigateTab('pengguna')}
                  className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold text-xs transition-all border border-white/20 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span>Kelola Pengguna</span>
                </button>

                {onOpenSetupDatabase && (
                  <button
                    onClick={onOpenSetupDatabase}
                    className="px-3 py-2 rounded-xl bg-emerald-800/50 hover:bg-emerald-800/70 text-emerald-100 font-semibold text-xs transition-all border border-emerald-400/30 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>Database Sheet</span>
                  </button>
                )}
              </>
            )}

            <button
              onClick={() => onNavigateTab('pedoman')}
              className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-semibold text-xs transition-all border border-white/20 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Pedoman</span>
            </button>
          </div>
        </div>

        {/* Pending tasks alert if any */}
        {pendingForCurrentUser.length > 0 && (
          <div className="mt-3.5 pt-3 border-t border-white/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-200 relative z-10">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
              <span className="leading-snug">
                Terdapat <strong className="text-white">{pendingForCurrentUser.length} naskah dinas</strong> yang memerlukan tindakan Anda saat ini.
              </span>
            </div>
            <button
              onClick={() =>
                onNavigateTab(currentUser.role === 'KONSEPTOR' ? 'pengajuan' : 'verifikasi')
              }
              className="underline text-white font-bold hover:text-amber-300 cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <span>Periksa Antrian Sekarang</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* 5-Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 xl:gap-4">
        {/* Total Pengajuan */}
        <div className="p-3.5 sm:p-4 xl:p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs hover:shadow-md hover:border-blue-300 transition-all flex flex-col justify-between min-h-[104px] xl:min-h-[118px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
              Total Naskah
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#0f4c82] flex items-center justify-center border border-blue-100 shrink-0">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl xl:text-3xl font-black text-slate-900 font-mono-tabular leading-tight">{countTotal}</div>
            <div className="text-[11px] text-slate-400 mt-0.5 truncate">Database Spreadsheet</div>
          </div>
        </div>

        {/* Menunggu Verifikasi */}
        <div
          onClick={() => handleMetricClick('verifikasi')}
          className="p-3.5 sm:p-4 xl:p-5 rounded-2xl bg-blue-50/60 border border-blue-200 shadow-xs hover:shadow-md hover:bg-blue-50 hover:border-blue-300 transition-all flex flex-col justify-between min-h-[104px] xl:min-h-[118px] cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider group-hover:text-[#0f4c82] truncate">
              Menunggu Verif
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center border border-blue-200 shrink-0">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl xl:text-3xl font-black text-blue-900 font-mono-tabular leading-tight">{countDiajukan}</div>
            <div className="text-[11px] text-blue-700/80 mt-0.5 truncate">Dalam antrian verifikator</div>
          </div>
        </div>

        {/* Perlu Perbaikan */}
        <div
          onClick={() => handleMetricClick('pengajuan')}
          className="p-3.5 sm:p-4 xl:p-5 rounded-2xl bg-rose-50/60 border border-rose-200 shadow-xs hover:shadow-md hover:bg-rose-50 hover:border-rose-300 transition-all flex flex-col justify-between min-h-[104px] xl:min-h-[118px] cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wider group-hover:text-rose-900 truncate">
              Perlu Perbaikan
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-800 flex items-center justify-center border border-rose-200 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl xl:text-3xl font-black text-rose-900 font-mono-tabular leading-tight">{countPerbaikan}</div>
            <div className="text-[11px] text-rose-700/80 mt-0.5 truncate">Catatan revisi konseptor</div>
          </div>
        </div>

        {/* Terverifikasi */}
        <div
          onClick={() => handleMetricClick('verifikasi')}
          className="p-3.5 sm:p-4 xl:p-5 rounded-2xl bg-emerald-50/60 border border-emerald-200 shadow-xs hover:shadow-md hover:bg-emerald-50 hover:border-emerald-300 transition-all flex flex-col justify-between min-h-[104px] xl:min-h-[118px] cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider group-hover:text-emerald-900 truncate">
              Terverifikasi
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center border border-emerald-200 shrink-0">
              <FileCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl xl:text-3xl font-black text-emerald-900 font-mono-tabular leading-tight">
              {countTerverifikasi}
            </div>
            <div className="text-[11px] text-emerald-700/80 mt-0.5 truncate">Format sah, siap TTD</div>
          </div>
        </div>

        {/* Final & Diarsipkan */}
        <div
          onClick={() => handleMetricClick('arsip')}
          className="p-3.5 sm:p-4 xl:p-5 rounded-2xl bg-teal-50/80 hover:bg-teal-50/95 text-slate-900 shadow-xs hover:shadow-md hover:border-teal-400 border border-teal-200/90 transition-all flex flex-col justify-between min-h-[104px] xl:min-h-[118px] cursor-pointer col-span-2 sm:col-span-1 group"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-teal-800 uppercase tracking-wider group-hover:text-teal-950 truncate">
              Arsip Digital
            </span>
            <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center border border-teal-200 shrink-0">
              <Archive className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5">
            <div className="text-2xl xl:text-3xl font-black text-teal-950 font-mono-tabular leading-tight">{countFinal}</div>
            <div className="text-[11px] text-teal-700 font-semibold mt-0.5 truncate">Sah bertanda tangan</div>
          </div>
        </div>
      </div>

      {/* ── KONSEPTOR EXCLUSIVE SECTION: TIMELINE PROGRES PENGAJUAN TERKINI ── */}
      {currentUser.role === 'KONSEPTOR' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0f4c82] uppercase tracking-wider mb-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Monitoring Konseptor</span>
              </div>
              <h3 className="text-base font-bold text-slate-900 font-heading">
                Timeline Progres Pengajuan Naskah Anda
              </h3>
            </div>
            <button
              onClick={() => onNavigateTab('pengajuan')}
              className="px-3.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#0f4c82] font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-colors self-start sm:self-auto"
            >
              <span>Buka Seluruh Pengajuan ({mySubmissions.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {mySubmissions.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              Belum ada draf naskah yang diajukan. Mulai dengan mengunggah draf pertama Anda melalui tombol di atas.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {mySubmissions.slice(0, 4).map((item) => {
                const isNeedRevision = item.status === 'PERLU_PERBAIKAN';
                const isRejected = item.status === 'DITOLAK';
                const isVerified =
                  item.status === 'TERVERIFIKASI' ||
                  item.status === 'MENUNGGU_PENOMORAN' ||
                  item.status === 'NOMOR_DITERBITKAN' ||
                  item.status === 'MENUNGGU_DOKUMEN_FINAL';
                const isArchived =
                  item.status === 'FINAL_DIARSIPKAN' || item.status === 'SELESAI_ARSIP';

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedTimelineNaskah(item)}
                    className="p-4 rounded-2xl border border-slate-200 hover:border-[#0f4c82] hover:shadow-xs transition-all cursor-pointer bg-slate-50/50 hover:bg-white flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular font-bold text-xs text-[#0f4c82]">
                          {item.nomorRegistrasi}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isArchived
                              ? 'bg-teal-100 text-teal-800 border border-teal-200'
                              : isRejected
                              ? 'bg-red-100 text-red-800'
                              : isVerified
                              ? 'bg-emerald-100 text-emerald-800'
                              : isNeedRevision
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {isArchived
                            ? '✔ Diarsipkan'
                            : isRejected
                            ? '✕ Ditolak'
                            : isVerified
                            ? '✔ Disetujui'
                            : isNeedRevision
                            ? '⚠ Perlu Revisi'
                            : 'Verifikasi'}
                        </span>
                      </div>

                      <h4 className="text-xs sm:text-sm font-bold text-slate-900 mt-1.5 line-clamp-2">
                        {item.perihal}
                      </h4>

                      <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
                        <span>Verifikator: <strong>{item.verifikatorDitunjuk}</strong></span>
                        <span>·</span>
                        <span className="font-mono-tabular">{formatTanggalIndo(item.tanggalPengajuan)}</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 text-[11px] flex items-center justify-between text-slate-400">
                      <span className="text-slate-600 font-medium">
                        {item.jenisNaskah}
                      </span>
                      <span className="text-[#1a6bb5] font-bold hover:underline flex items-center gap-1">
                        <span>Buka Timeline</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Alur Proses Diagram Interaktif (Collapsible) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden transition-all duration-200">
        <button
          type="button"
          onClick={() => setIsAlurOpen(!isAlurOpen)}
          className="w-full p-4 sm:p-5 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#0f4c82] flex items-center justify-center shrink-0 border border-blue-100">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 font-heading leading-tight">
                Standar Alur Proses Naskah Dinas & Kearsipan Digital BPS Kalbar
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                4 Tahapan Resmi: Penyusunan Draf, Verifikasi Mutu, Pengesahan Legal/TTE, & Arsip Digital
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors">
              {isAlurOpen ? 'Tutup Alur' : 'Buka Alur Proses (4 Tahap)'}
            </span>
            <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isAlurOpen ? 'rotate-180' : ''}`} />
            </div>
          </div>
        </button>

        {isAlurOpen && (
          <div className="px-5 pb-5 pt-1 border-t border-slate-100 animate-in fade-in slide-in-from-top-1 duration-200 space-y-3">
            <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
              <span>Pedoman Tata Naskah Dinas & Kearsipan BPS Kalbar</span>
              <span className="font-medium">Unit Kerja: 6100</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              {/* Langkah 1 */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] font-bold text-[#1a6bb5] uppercase tracking-wider">
                    Tahap 01
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 mt-1">Konseptor: Susun & Unggah Draf</h4>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Konseptor menyusun draf Word (.docx) sesuai template naskah dinas resmi dan mengisi perihal serta unit kerja pengusul.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-200 text-[10px] text-slate-400 flex items-center gap-1 font-semibold">
                  <span>Status:</span> <span className="text-blue-700">Draf Diajukan</span>
                </div>
              </div>

              {/* Langkah 2 */}
              <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] font-bold text-[#0f4c82] uppercase tracking-wider">
                    Tahap 02
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 mt-1">Verifikasi: Tim & Arsiparis</h4>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Pemeriksaan 5 aspek (format, struktur, EYD, nomor/klasifikasi, kepatuhan hukum). Jika ada catatan, draf dikembalikan untuk perbaikan konseptor.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-blue-200 text-[10px] text-slate-500 flex items-center justify-between">
                  <span className="text-rose-600 font-bold">Perlu Perbaikan</span>
                  <span>/</span>
                  <span className="text-emerald-700 font-bold">Terverifikasi</span>
                </div>
              </div>

              {/* Langkah 3 */}
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 flex flex-col justify-between">
                <div>
                  <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                    Tahap 03
                  </div>
                  <h4 className="text-xs font-bold text-slate-900 mt-1">Penandatanganan (TTE / Basah)</h4>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Draf yang telah berstatus terverifikasi dicetak untuk tanda tangan basah pimpinan atau diproses secara elektronik dengan sertifikasi TTE BSrE.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-emerald-200 text-[10px] text-emerald-800 font-semibold">
                  Proses Pengesahan Legal
                </div>
              </div>

              {/* Langkah 4 */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-teal-50 to-emerald-50 border border-teal-200/90 text-slate-900 flex flex-col justify-between shadow-xs">
                <div>
                  <div className="text-[10px] font-bold text-teal-800 uppercase tracking-wider">
                    Tahap 04
                  </div>
                  <h4 className="text-xs font-bold text-teal-950 mt-1">Unggah Final & Arsip Google Drive</h4>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                    Softcopy PDF naskah resmi yang sah diunggah otomatis ke Google Drive & terdaftar pada lembar ArsipDigital spreadsheet.
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-teal-200 text-[10px] text-teal-800 font-bold">
                  Status: Final Diarsipkan
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Daftar Naskah Dinas Terkini */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#0f4c82] flex items-center justify-center border border-blue-100">
              <FileText className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 font-heading">Naskah Dinas Terkini dalam Sistem</h3>
          </div>
          <button
            onClick={() =>
              handleMetricClick(
                currentUser.allowedTabs.includes('verifikasi') ? 'verifikasi' : 'pengajuan'
              )
            }
            className="text-xs font-bold text-[#1a6bb5] hover:text-[#0f4c82] hover:underline flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span>Buka Semua Naskah</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {scopedNaskahList.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#0f4c82] flex items-center justify-center mx-auto border border-blue-100">
                <FileText className="w-6 h-6 opacity-60" />
              </div>
              <div className="max-w-md mx-auto">
                <h4 className="text-sm font-bold text-slate-800">Belum Ada Data Pengajuan untuk Akun Ini</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Data naskah dinas bersumber langsung dari Google Spreadsheet sheet NaskahDinas sesuai hak akses akun Anda.
                </p>
              </div>
            </div>
          ) : (
            scopedNaskahList.slice(0, 5).map((item) => {

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedTimelineNaskah(item)}
                  className="p-4 sm:px-6 hover:bg-blue-50/40 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-bold text-xs text-[#0f4c82] bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-100">
                        {item.nomorRegistrasi}
                      </span>
                      {item.nomorSuratDipesan && (
                        <span className="font-mono-tabular font-semibold text-[11px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md border border-slate-200">
                          {item.nomorSuratDipesan}
                        </span>
                      )}
                      <span className="text-[11px] font-medium text-slate-500">
                        {item.jenisNaskah}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-[11px] font-medium text-slate-600">
                        {item.unitKerja}
                      </span>
                    </div>

                    <h4 className="text-sm font-bold text-slate-900 mt-1.5 line-clamp-1 group-hover:text-[#0f4c82] transition-colors">
                      {item.perihal}
                    </h4>

                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                      <span>Konseptor: <strong className="text-slate-700">{item.namaKonseptor}</strong></span>
                      <span>·</span>
                      <span>Verifikator: <strong className="text-slate-700">{item.verifikatorDitunjuk}</strong></span>
                      <span>·</span>
                      <span>Tanggal: <span className="font-mono-tabular">{formatTanggalIndo(item.tanggalPengajuan)}</span></span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold border ${
                        item.status === 'SELESAI_ARSIP' || item.status === 'FINAL_DIARSIPKAN'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : item.status === 'NOMOR_DITERBITKAN' || item.status === 'MENUNGGU_DOKUMEN_FINAL'
                          ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                          : item.status === 'MENUNGGU_PENOMORAN' || item.status === 'TERVERIFIKASI'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : item.status === 'PERLU_PERBAIKAN'
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : item.status === 'DITOLAK'
                          ? 'bg-red-50 text-red-800 border-red-200'
                          : 'bg-blue-50 text-blue-800 border-blue-200'
                      }`}
                    >
                      {item.status === 'SELESAI_ARSIP' || item.status === 'FINAL_DIARSIPKAN'
                        ? '✔ Selesai – Arsip Sah'
                        : item.status === 'NOMOR_DITERBITKAN' || item.status === 'MENUNGGU_DOKUMEN_FINAL'
                        ? '✔ No. Terbit (Siap Final)'
                        : item.status === 'MENUNGGU_PENOMORAN' || item.status === 'TERVERIFIKASI'
                        ? 'Menunggu Nomor Surat'
                        : item.status === 'PERLU_PERBAIKAN'
                        ? '⚠ Perlu Perbaikan'
                        : item.status === 'DITOLAK'
                        ? '✕ Ditolak'
                        : 'Menunggu Verifikasi'}
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#0f4c82] group-hover:translate-x-0.5 transition-all" />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal Detail Timeline */}
      {selectedTimelineNaskah && (
        <NaskahTimelineModal
          naskah={selectedTimelineNaskah}
          currentUser={currentUser}
          rootFolderId={config?.googleDriveFolderId}
          pemetaanVerifikator={config?.pemetaanVerifikator}
          onClose={() => setSelectedTimelineNaskah(null)}
          onOpenRevisiModal={(n) => {
            setSelectedTimelineNaskah(null);
            onSelectNaskahDetail(n);
          }}
        />
      )}
    </div>
  );
};
