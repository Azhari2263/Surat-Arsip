import React from 'react';
import { FileCheck2, Clock, AlertCircle, Hash, Sparkles } from 'lucide-react';
import { StatsData } from '../types';

interface StatsBarProps {
  stats: StatsData;
  nextNomor: number;
  onFilterKosong?: () => void;
}

export const StatsBar: React.FC<StatsBarProps> = ({ stats, nextNomor, onFilterKosong }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs">
      <div className="w-full p-3 sm:p-3.5">
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 lg:gap-3 items-stretch">
          
          {/* Total Surat */}
          <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-blue-100/80 text-[#0f4c82] flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider truncate">Total Surat</div>
              <div className="text-lg font-bold text-slate-900 font-mono-tabular leading-tight">{stats.total}</div>
            </div>
          </div>

          {/* Surat Terisi */}
          <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-emerald-700 uppercase tracking-wider truncate">Surat Terisi</div>
              <div className="text-lg font-bold text-emerald-900 font-mono-tabular leading-tight">{stats.terisi}</div>
            </div>
          </div>

          {/* Nomor Kosong */}
          <div
            onClick={onFilterKosong}
            className={`flex items-center gap-2.5 p-2.5 rounded-xl border transition-all min-w-0 ${
              stats.kosong > 0
                ? 'bg-amber-50/70 border-amber-200 cursor-pointer hover:bg-amber-100/60 hover:shadow-xs'
                : 'bg-slate-50 border-slate-200'
            }`}
            title={stats.kosong > 0 ? 'Klik untuk melihat nomor kosong' : undefined}
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertCircle className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-amber-800 uppercase tracking-wider flex items-center justify-between gap-1">
                <span className="truncate">Nomor Kosong</span>
                {stats.kosong > 0 && <span className="text-[10px] text-amber-600 font-normal underline shrink-0">Lihat</span>}
              </div>
              <div className="text-lg font-bold text-amber-900 font-mono-tabular leading-tight">{stats.kosong}</div>
            </div>
          </div>

          {/* Nomor Terakhir */}
          <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-slate-200/80 text-slate-700 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider truncate">Nomor Terakhir</div>
              <div className="text-lg font-bold text-slate-900 font-mono-tabular leading-tight">#{stats.terakhir}</div>
            </div>
          </div>

          {/* Antrian Nomor Berikutnya */}
          <div className="min-[380px]:col-span-2 sm:col-span-1 flex items-center gap-2.5 p-2.5 rounded-xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#0f4c82] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Sparkles className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-[#0f4c82] uppercase tracking-wider truncate">Antrian Baru</div>
              <div className="text-lg font-black text-[#0f4c82] font-mono-tabular leading-tight">#{nextNomor}</div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};
