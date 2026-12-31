import React, { useState } from 'react';
import { MessageSquare, X, ChevronUp } from 'lucide-react';

interface HelpFloatingButtonProps {
  whatsappPhone: string;
}

export const HelpFloatingButton: React.FC<HelpFloatingButtonProps> = ({ whatsappPhone }) => {
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
  const cleanPhone = String(whatsappPhone || '').replace(/\D/g, '');
  const phone = cleanPhone || '6281253817688';
  const message = encodeURIComponent(
    'Halo Admin Tata Usaha, saya memerlukan bantuan/informasi terkait Sistem Tata Kelola Naskah Dinas & Penomoran Surat Keluar BPS Provinsi Kalimantan Barat.'
  );
  const waUrl = `https://api.whatsapp.com/send?phone=${phone}&text=${message}`;

  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-40 flex items-center gap-1.5 animate-in fade-in zoom-in duration-200">
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#25d366] hover:bg-[#1ebc57] text-white shadow-lg hover:shadow-xl flex items-center justify-center transition-all duration-200 hover:scale-105 border-2 border-white/60 cursor-pointer"
          title="Bantuan Admin TU via WhatsApp"
        >
          <MessageSquare className="w-4.5 h-4.5 fill-current" />
        </a>
        <button
          onClick={() => setIsMinimized(false)}
          className="w-6 h-6 rounded-full bg-slate-800/80 hover:bg-slate-900 text-white flex items-center justify-center shadow-xs text-[10px] cursor-pointer transition-colors"
          title="Tampilkan label bantuan"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed bottom-3 right-3 sm:bottom-4 sm:right-4 z-40 flex items-center bg-[#25d366] hover:bg-[#1ebc57] text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-300 border-2 border-white/60 p-2 sm:pl-3 sm:pr-1.5 sm:py-1.5">
      <a
        href={waUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-1.5 cursor-pointer sm:pr-1.5"
        title="Hubungi Admin Tata Usaha BPS via WhatsApp"
        aria-label="Bantuan Admin TU via WhatsApp"
      >
        <div className="w-5 h-5 sm:w-4 sm:h-4 flex items-center justify-center shrink-0">
          <MessageSquare className="w-4.5 h-4.5 sm:w-4 sm:h-4 fill-current" />
        </div>
        <span className="hidden sm:inline font-bold text-xs tracking-wide whitespace-nowrap">
          Bantuan Admin TU
        </span>
      </a>

      <button
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsMinimized(true);
        }}
        className="hidden sm:flex w-5 h-5 rounded-full bg-black/15 hover:bg-black/30 items-center justify-center text-white/90 hover:text-white transition-colors cursor-pointer shrink-0 ml-0.5"
        title="Ciutkan tombol bantuan"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};
