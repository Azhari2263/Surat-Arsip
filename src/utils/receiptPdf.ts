import { AppConfig, KodeSuratType, NaskahDinas, SuratKeluar } from '../types';
import { formatTanggalIndo, formatTanggalWaktuIndo, normalizeToDMY } from './storage';
import { escapeHtml } from './securityHelpers';
import { tentukanVerifikator } from '../data/verifikatorData';

function resolveReceiptVerifikatorNama(
  surat: SuratKeluar,
  config: AppConfig,
  meta?: ReceiptExtraMeta
): string {
  const fromMeta = (meta?.verifikatorDitunjuk || '').trim();
  if (fromMeta) return fromMeta;
  return tentukanVerifikator(surat.timKerja, config.pemetaanVerifikator).nama;
}

export interface ReceiptExtraMeta {
  nomorRegistrasi?: string;
  jenisNaskah?: string;
  verifikatorDitunjuk?: string;
  sumber?: 'LANGSUNG' | 'PENGAJUAN_DRAF';
}

const BULAN_INDO = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function getSifatLabel(kode: string): string {
  const upper = String(kode || 'B').toUpperCase();
  if (upper === 'K') return 'K (Khusus)';
  if (upper === 'R') return 'R (Rahasia)';
  return 'B (Biasa)';
}

function deriveBulanFromDate(dateStr?: string): string {
  if (!dateStr) return BULAN_INDO[new Date().getMonth()];
  const normalized = normalizeToDMY(dateStr);
  const dmy = normalized.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    const m = Number(dmy[2]);
    if (m >= 1 && m <= 12) return BULAN_INDO[m - 1];
  }
  return BULAN_INDO[new Date().getMonth()];
}

function parseNomorUrutFromNomorSurat(nomorSurat: string): number {
  const match = String(nomorSurat || '').match(/^[A-Za-z]+-(\d+)/);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (!Number.isNaN(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function parseKodeSuratFromNomorSurat(nomorSurat: string, fallback?: KodeSuratType): KodeSuratType {
  const match = String(nomorSurat || '').trim().match(/^([BKR])-/i);
  if (match) {
    const letter = match[1].toUpperCase();
    if (letter === 'B' || letter === 'K' || letter === 'R') return letter;
  }
  return fallback || 'B';
}

/**
 * Membangun objek SuratKeluar + metadata draf yang akurat dari entri Pengajuan Draf
 * untuk kebutuhan Cetak/Unduh Bukti Penerbitan Nomor Surat.
 */
export function buildSuratReceiptFromNaskah(
  naskah: NaskahDinas,
  suratList: SuratKeluar[],
  config: AppConfig
): { surat: SuratKeluar; meta: ReceiptExtraMeta } {
  const issuedNumber = String(
    naskah.nomorSuratDipesan || naskah.dokumenFinal?.nomorSuratResmi || ''
  ).trim();
  const normalizedTarget = issuedNumber.toLowerCase();

  const matched = suratList.find((s) => {
    if (naskah.suratId && s.id === naskah.suratId) return true;
    if (normalizedTarget && String(s.nomorSuratLengkap || '').trim().toLowerCase() === normalizedTarget) {
      return true;
    }
    return false;
  });

  const meta: ReceiptExtraMeta = {
    nomorRegistrasi: naskah.nomorRegistrasi,
    jenisNaskah: naskah.jenisNaskah,
    verifikatorDitunjuk: naskah.verifikatorDitunjuk,
    sumber: 'PENGAJUAN_DRAF',
  };

  if (matched) {
    const merged: SuratKeluar = {
      ...matched,
      nomorSuratLengkap: matched.nomorSuratLengkap || issuedNumber,
      nomorUrut:
        matched.nomorUrut ||
        naskah.nomorUrutSurat ||
        parseNomorUrutFromNomorSurat(issuedNumber),
      kodeSurat: matched.kodeSurat || parseKodeSuratFromNomorSurat(issuedNumber, naskah.kodeSurat),
      kodeKlasifikasi: matched.kodeKlasifikasi || naskah.klasifikasiArsip || '-',
      perihal: matched.perihal || naskah.perihal,
      tujuan: matched.tujuan || naskah.tujuan || '-',
      tanggalSurat:
        matched.tanggalSurat ||
        naskah.dokumenFinal?.tanggalPenetapan ||
        naskah.tanggalSurat ||
        naskah.tanggalPengajuan,
      namaPegawai: matched.namaPegawai || naskah.namaKonseptor,
      timKerja: matched.timKerja || naskah.unitKerja,
      waktuInput: matched.waktuInput || naskah.waktuUpdate || naskah.tanggalPengajuan,
    };
    return { surat: merged, meta };
  }

  const tanggalFallback =
    naskah.dokumenFinal?.tanggalPenetapan ||
    naskah.tanggalSurat ||
    naskah.tanggalPengajuan ||
    new Date().toISOString().slice(0, 10);

  const nomorUrut =
    naskah.nomorUrutSurat ||
    naskah.nomorUrutKosongDipilih ||
    parseNomorUrutFromNomorSurat(issuedNumber);

  const fallbackSurat: SuratKeluar = {
    id: naskah.suratId || naskah.id || `DRAFT-${naskah.nomorRegistrasi}`,
    nomorUrut,
    kodeSurat: parseKodeSuratFromNomorSurat(issuedNumber, naskah.kodeSurat),
    nomorSuratLengkap:
      issuedNumber ||
      `${naskah.kodeSurat || 'B'}-${String(nomorUrut).padStart(3, '0')}/${(config.kodeUnit || '6100').trim() === '6100' ? '61000' : (config.kodeUnit || '61000').trim()}/${naskah.klasifikasiArsip || 'VS.100'}/${new Date().getFullYear()}`,
    bulan: deriveBulanFromDate(tanggalFallback),
    tanggalSurat: tanggalFallback,
    kodeKlasifikasi: naskah.klasifikasiArsip || '-',
    perihal: naskah.perihal || '-',
    tujuan: naskah.tujuan || '-',
    namaPegawai: naskah.namaKonseptor || '-',
    timKerja: naskah.unitKerja || '-',
    waktuInput: naskah.waktuUpdate || naskah.tanggalPengajuan || new Date().toISOString(),
    status: 'LENGKAP',
  };

  return { surat: fallbackSurat, meta };
}

// ═══════════════════════════════════════════════════════════════════════════
// PURE TYPESCRIPT PDF 1.4 GENERATOR (ZERO EXTERNAL DEPENDENCIES)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Menormalisasi teks agar aman untuk WinAnsi (Standard Type1 Helvetica PDF)
 * dan melakukan escaping karakter khusus PDF: \, (, )
 */
function sanitizePdfText(raw: unknown): string {
  const str = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022|\u00B7/g, '|')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .trim();

  return str
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function cleanRawForWrap(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022|\u00B7/g, '|')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  const factor = bold ? 0.56 : 0.52;
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('ilI.,;:|!1 '.includes(ch)) width += fontSize * 0.28;
    else if ('mwMW@#%'.includes(ch)) width += fontSize * 0.78;
    else if (ch >= 'A' && ch <= 'Z') width += fontSize * (bold ? 0.64 : 0.60);
    else width += fontSize * factor;
  }
  return width;
}

function wrapTextLines(text: string, maxWidthPt: number, fontSize: number, bold = false): string[] {
  const cleaned = cleanRawForWrap(text);
  if (!cleaned) return ['-'];

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    if (!currentLine) {
      if (estimateTextWidth(word, fontSize, bold) <= maxWidthPt) {
        currentLine = word;
      } else {
        // Pecah kata yang sangat panjang (misal URL atau nomor tanpa spasi)
        let chunk = '';
        for (const ch of word) {
          if (estimateTextWidth(chunk + ch, fontSize, bold) > maxWidthPt && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        currentLine = chunk;
      }
      continue;
    }

    const candidate = `${currentLine} ${word}`;
    if (estimateTextWidth(candidate, fontSize, bold) <= maxWidthPt) {
      currentLine = candidate;
    } else {
      lines.push(currentLine);
      if (estimateTextWidth(word, fontSize, bold) <= maxWidthPt) {
        currentLine = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          if (estimateTextWidth(chunk + ch, fontSize, bold) > maxWidthPt && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        currentLine = chunk;
      }
    }
  }

  if (currentLine) lines.push(currentLine);
  return lines.length > 0 ? lines : ['-'];
}

function buildReceiptRows(surat: SuratKeluar, meta?: ReceiptExtraMeta): Array<{ label: string; value: string; bold?: boolean }> {
  const rows: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: 'Nomor Urut Register', value: surat.nomorUrut ? `#${surat.nomorUrut}` : '-', bold: true },
  ];

  if (meta?.nomorRegistrasi) {
    rows.push({ label: 'Nomor Registrasi Draf', value: meta.nomorRegistrasi, bold: true });
  }
  if (meta?.jenisNaskah) {
    rows.push({ label: 'Jenis Naskah Dinas', value: meta.jenisNaskah });
  }

  rows.push(
    { label: 'Sifat / Kode Surat', value: getSifatLabel(surat.kodeSurat) },
    { label: 'Kode Klasifikasi', value: surat.kodeKlasifikasi || '-', bold: true },
    { label: 'Tanggal Surat', value: formatTanggalIndo(surat.tanggalSurat) || surat.tanggalSurat || '-' },
    { label: 'Perihal', value: surat.perihal || '-' },
    { label: 'Tujuan Surat', value: surat.tujuan || '-' },
    { label: 'Pegawai Pemohon', value: surat.namaPegawai || '-', bold: true },
    { label: 'Tim Kerja / Fungsi', value: surat.timKerja || '-' }
  );

  if (meta?.verifikatorDitunjuk) {
    rows.push({ label: 'Verifikator Naskah', value: meta.verifikatorDitunjuk });
  }

  if (surat.fileAttachment?.name) {
    const sizeKb = surat.fileAttachment.size ? ` (${(surat.fileAttachment.size / 1024).toFixed(1)} KB)` : '';
    rows.push({ label: 'Dokumen Lampiran', value: `${surat.fileAttachment.name}${sizeKb}` });
  }

  return rows;
}

/**
 * Menghasilkan file PDF 1.4 valid (A4 Portrait) berisi Tanda Bukti Penerbitan Nomor Surat Keluar.
 */
export function generateReceiptPdfBlob(
  surat: SuratKeluar,
  config: AppConfig,
  meta?: ReceiptExtraMeta
): Blob {
  const pageW = 595.28;
  const pageH = 841.89;
  const marginX = 48;
  const contentW = pageW - marginX * 2;
  const unitCode = config.kodeUnit || '6100';

  const ops: string[] = [];

  const setFillRgb = (r: number, g: number, b: number) =>
    ops.push(`${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} rg`);
  const setStrokeRgb = (r: number, g: number, b: number) =>
    ops.push(`${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)} RG`);
  const drawRect = (x: number, y: number, w: number, h: number, mode: 'S' | 'f' | 'B' = 'S', lineW = 0.75) => {
    ops.push(`${lineW.toFixed(2)} w`);
    ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${mode}`);
  };
  const drawLine = (x1: number, y1: number, x2: number, y2: number, lineW = 0.75) => {
    ops.push(`${lineW.toFixed(2)} w`);
    ops.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  };
  const drawText = (
    text: string,
    x: number,
    y: number,
    fontSize: number,
    bold = false,
    rgb: [number, number, number] = [15, 23, 42]
  ) => {
    setFillRgb(rgb[0], rgb[1], rgb[2]);
    ops.push('BT');
    ops.push(`/${bold ? 'F2' : 'F1'} ${fontSize.toFixed(1)} Tf`);
    ops.push(`1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm`);
    ops.push(`(${sanitizePdfText(text)}) Tj`);
    ops.push('ET');
  };
  const drawCenteredText = (
    text: string,
    centerX: number,
    y: number,
    fontSize: number,
    bold = false,
    rgb: [number, number, number] = [15, 23, 42]
  ) => {
    const clean = cleanRawForWrap(text);
    const w = estimateTextWidth(clean, fontSize, bold);
    drawText(clean, Math.max(marginX + 6, centerX - w / 2), y, fontSize, bold, rgb);
  };

  // Frame luar slip resmi
  setStrokeRgb(203, 213, 225);
  drawRect(34, 38, pageW - 68, pageH - 76, 'S', 0.9);

  // Strip aksen atas BPS (Biru - Hijau - Oranye)
  const stripY = pageH - 44;
  const stripW = (pageW - 68) / 3;
  setFillRgb(15, 76, 130);
  drawRect(34, stripY, stripW, 6, 'f', 0);
  setFillRgb(26, 122, 74);
  drawRect(34 + stripW, stripY, stripW, 6, 'f', 0);
  setFillRgb(224, 108, 26);
  drawRect(34 + stripW * 2, stripY, stripW, 6, 'f', 0);

  let y = pageH - 72;
  const centerX = pageW / 2;

  // Kop Surat BPS Provinsi Kalimantan Barat
  drawCenteredText('BADAN PUSAT STATISTIK', centerX, y, 11, true, [51, 65, 85]);
  y -= 17;
  drawCenteredText('PROVINSI KALIMANTAN BARAT', centerX, y, 14.5, true, [15, 23, 42]);
  y -= 14;
  drawCenteredText(
    'Jl. Sutan Syahrir No. 24/42, Pontianak 78116  |  Telp: (0561) 732049',
    centerX,
    y,
    8.5,
    false,
    [71, 85, 105]
  );
  y -= 12;
  drawCenteredText(
    `Email: bps6100@bps.go.id  |  Website: kalbar.bps.go.id  |  Unit Kerja: ${unitCode}`,
    centerX,
    y,
    8,
    false,
    [100, 116, 139]
  );
  y -= 10;

  // Garis ganda Kop Surat
  setStrokeRgb(15, 23, 42);
  drawLine(marginX, y, pageW - marginX, y, 1.8);
  drawLine(marginX, y - 3, pageW - marginX, y - 3, 0.6);

  // Judul Tanda Bukti
  y -= 28;
  const titleText = 'TANDA BUKTI PENERBITAN NOMOR SURAT KELUAR';
  drawCenteredText(titleText, centerX, y, 11.5, true, [15, 23, 42]);
  const titleW = estimateTextWidth(titleText, 11.5, true);
  setStrokeRgb(15, 23, 42);
  drawLine(centerX - titleW / 2, y - 3, centerX + titleW / 2, y - 3, 0.8);

  y -= 15;
  const waktuLabel = formatTanggalWaktuIndo(surat.waktuInput) || surat.waktuInput || '-';
  const subMeta = meta?.nomorRegistrasi
    ? `ID: ${surat.id}  |  No. Reg Draf: ${meta.nomorRegistrasi}  |  Waktu: ${waktuLabel}`
    : `ID Registrasi: ${surat.id}  |  Waktu Input: ${waktuLabel}`;
  drawCenteredText(subMeta, centerX, y, 8.2, false, [100, 116, 139]);

  // Kotak Nomor Surat Resmi
  y -= 16;
  const boxH = 54;
  const boxBottomY = y - boxH;
  setFillRgb(241, 245, 249);
  setStrokeRgb(148, 163, 184);
  drawRect(marginX, boxBottomY, contentW, boxH, 'B', 0.9);

  drawCenteredText('NOMOR SURAT DINAS RESMI', centerX, y - 16, 8, true, [100, 116, 139]);
  const nomorStr = cleanRawForWrap(surat.nomorSuratLengkap || '-');
  const nomorFontSize = nomorStr.length > 36 ? 13 : nomorStr.length > 28 ? 15 : 17.5;
  drawCenteredText(nomorStr, centerX, boxBottomY + 15, nomorFontSize, true, [15, 76, 130]);

  y = boxBottomY - 18;

  // Tabel Rincian Permintaan
  const rows = buildReceiptRows(surat, meta);
  const labelColW = 152;
  const valueColW = contentW - labelColW;
  const cellPadX = 9;
  const cellPadY = 6;
  const rowFontSize = 9.2;
  const lineH = 12.5;

  for (const row of rows) {
    const wrapped = wrapTextLines(row.value, valueColW - cellPadX * 2, rowFontSize, !!row.bold);
    const maxLines = Math.min(wrapped.length, 4);
    const displayLines = wrapped.slice(0, maxLines);
    if (wrapped.length > maxLines) {
      displayLines[maxLines - 1] = `${displayLines[maxLines - 1].slice(0, -3)}...`;
    }
    const rowH = Math.max(22, displayLines.length * lineH + cellPadY * 2 - 2);
    const rowBottom = y - rowH;

    // Stop overflow if table is unusually long
    if (rowBottom < 185) break;

    // Latar kolom label
    setFillRgb(248, 250, 252);
    setStrokeRgb(203, 213, 225);
    drawRect(marginX, rowBottom, labelColW, rowH, 'B', 0.6);

    // Latar kolom nilai
    setFillRgb(255, 255, 255);
    setStrokeRgb(203, 213, 225);
    drawRect(marginX + labelColW, rowBottom, valueColW, rowH, 'B', 0.6);

    // Teks label
    drawText(row.label, marginX + cellPadX, y - cellPadY - 8.5, 8.8, true, [51, 65, 85]);

    // Teks nilai (multi-baris)
    displayLines.forEach((line, idx) => {
      drawText(
        line,
        marginX + labelColW + cellPadX,
        y - cellPadY - 8.5 - idx * lineH,
        rowFontSize,
        !!row.bold,
        [15, 23, 42]
      );
    });

    y = rowBottom;
  }

  // Blok Tanda Tangan (2 kolom)
  const sigTopY = Math.max(168, y - 28);
  const leftColCenter = marginX + contentW * 0.25;
  const rightColCenter = marginX + contentW * 0.75;

  // Kolom Kiri: Pemohon
  drawCenteredText('Pemohon Nomor Surat,', leftColCenter, sigTopY, 9, false, [71, 85, 105]);
  const namaPemohon = cleanRawForWrap(surat.namaPegawai || '-');
  drawCenteredText(namaPemohon, leftColCenter, sigTopY - 56, 9.5, true, [15, 23, 42]);
  const namaW = Math.min(contentW * 0.42, estimateTextWidth(namaPemohon, 9.5, true));
  setStrokeRgb(15, 23, 42);
  drawLine(leftColCenter - namaW / 2, sigTopY - 59, leftColCenter + namaW / 2, sigTopY - 59, 0.7);
  drawCenteredText(
    `Tim Kerja: ${cleanRawForWrap(surat.timKerja || '-')}`,
    leftColCenter,
    sigTopY - 72,
    8,
    false,
    [100, 116, 139]
  );

  // Kolom Kanan: Petugas Verifikator
  const verifikatorNama = resolveReceiptVerifikatorNama(surat, config, meta);
  const tglFormatted = formatTanggalIndo(surat.tanggalSurat) || surat.tanggalSurat || '-';
  drawCenteredText(`Pontianak, ${tglFormatted}`, rightColCenter, sigTopY, 9, false, [71, 85, 105]);
  drawCenteredText('Petugas Verifikator,', rightColCenter, sigTopY - 13, 9, true, [71, 85, 105]);

  // Lencana Terverifikasi Sistem
  const badgeW = 112;
  const badgeH = 18;
  setFillRgb(236, 253, 245);
  setStrokeRgb(167, 243, 208);
  drawRect(rightColCenter - badgeW / 2, sigTopY - 45, badgeW, badgeH, 'B', 0.7);
  drawCenteredText('TERVERIFIKASI SISTEM', rightColCenter, sigTopY - 39, 7.5, true, [6, 95, 70]);

  drawCenteredText(verifikatorNama, rightColCenter, sigTopY - 62, 9.2, true, [15, 23, 42]);
  const tuW = Math.min(contentW * 0.44, estimateTextWidth(verifikatorNama, 9.2, true));
  setStrokeRgb(15, 23, 42);
  drawLine(rightColCenter - tuW / 2, sigTopY - 65, rightColCenter + tuW / 2, sigTopY - 65, 0.7);

  // Garis & Catatan Footer Elektronik
  setStrokeRgb(226, 232, 240);
  drawLine(marginX, 66, pageW - marginX, 66, 0.7);
  drawCenteredText(
    `Lembar ini merupakan bukti elektronik yang sah dari Sistem Nomor Surat Keluar (Unit ${unitCode}).`,
    centerX,
    52,
    7.8,
    false,
    [100, 116, 139]
  );

  // Rakit struktur objek PDF 1.4 dengan pengkodean single-byte Latin-1 / WinAnsiEncoding
  const encodeLatin1 = (text: string): Uint8Array => {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      bytes[i] = code <= 0xff ? code : 0x3f;
    }
    return bytes;
  };

  const streamContent = `${ops.join('\n')}\n`;
  const streamByteLength = encodeLatin1(streamContent).length;

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamByteLength} >>\nstream\n${streamContent}endstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const parts: Uint8Array[] = [encodeLatin1(header)];
  let offset = parts[0].length;
  const offsets: number[] = [0];

  for (const objStr of objects) {
    offsets.push(offset);
    const bytes = encodeLatin1(objStr);
    parts.push(bytes);
    offset += bytes.length;
  }

  const xrefOffset = offset;
  let xref = `xref\n0 ${objects.length + 1}\n`;
  xref += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(encodeLatin1(xref + trailer));

  const totalLen = parts.reduce((acc, p) => acc + p.length, 0);
  const merged = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of parts) {
    merged.set(p, pos);
    pos += p.length;
  }

  return new Blob([merged], { type: 'application/pdf' });
}

export function buildReceiptPdfFilename(surat: SuratKeluar): string {
  const safeNomor = String(surat.nomorSuratLengkap || surat.id || 'Nomor_Surat')
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return `Bukti_Nomor_Surat_${safeNomor || 'BPS'}.pdf`;
}

/**
 * Mengunduh file PDF Tanda Bukti Penerbitan Nomor Surat langsung ke perangkat pengguna.
 */
export function downloadReceiptPdf(
  surat: SuratKeluar,
  config: AppConfig,
  meta?: ReceiptExtraMeta
): { ok: boolean; filename: string; error?: string } {
  const filename = buildReceiptPdfFilename(surat);
  try {
    const blob = generateReceiptPdfBlob(surat, config, meta);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return { ok: true, filename };
  } catch (err: any) {
    return { ok: false, filename, error: err?.message || 'Gagal membuat dokumen PDF bukti.' };
  }
}

/**
 * Membangun HTML dokumen cetak mandiri yang aman (anti-XSS dengan escapeHtml).
 */
export function buildPrintableReceiptHtml(
  surat: SuratKeluar,
  config: AppConfig,
  meta?: ReceiptExtraMeta
): string {
  const unitCode = escapeHtml(config.kodeUnit || '6100');
  const rows = buildReceiptRows(surat, meta);
  const rowsHtml = rows
    .map(
      (r) => `
      <tr>
        <td class="label">${escapeHtml(r.label)}</td>
        <td class="${r.bold ? 'val bold' : 'val'}">${escapeHtml(r.value)}</td>
      </tr>`
    )
    .join('');

  const subMetaHtml = meta?.nomorRegistrasi
    ? `ID Registrasi: ${escapeHtml(surat.id)} &middot; No. Reg Draf: ${escapeHtml(meta.nomorRegistrasi)} &middot; Waktu Input: ${escapeHtml(formatTanggalWaktuIndo(surat.waktuInput))}`
    : `ID Registrasi: ${escapeHtml(surat.id)} &middot; Waktu Input: ${escapeHtml(formatTanggalWaktuIndo(surat.waktuInput))}`;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Bukti Nomor Surat - ${escapeHtml(surat.nomorSuratLengkap)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
    }
    .sheet {
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 24px 28px;
      max-width: 720px;
      margin: 0 auto;
    }
    .kop {
      text-align: center;
      padding-bottom: 12px;
      border-bottom: 2px solid #0f172a;
      margin-bottom: 18px;
    }
    .kop h2 { margin: 0; font-size: 12px; letter-spacing: 0.08em; color: #334155; }
    .kop h1 { margin: 2px 0 4px; font-size: 17px; font-weight: 800; color: #0f172a; }
    .kop p { margin: 2px 0; font-size: 10.5px; color: #475569; }
    .title-wrap { text-align: center; margin-bottom: 16px; }
    .title-wrap h3 {
      margin: 0;
      font-size: 13.5px;
      font-weight: 800;
      letter-spacing: 0.04em;
      text-decoration: underline;
      text-underline-offset: 4px;
    }
    .title-wrap p { margin: 6px 0 0; font-size: 10.5px; color: #64748b; }
    .nomor-box {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 14px 16px;
      text-align: center;
      margin-bottom: 18px;
    }
    .nomor-box .cap {
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.12em;
      color: #64748b;
      text-transform: uppercase;
    }
    .nomor-box .num {
      margin-top: 4px;
      font-size: 20px;
      font-weight: 900;
      color: #0f4c82;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      word-break: break-all;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.5px;
      margin-bottom: 22px;
    }
    td {
      border: 1px solid #cbd5e1;
      padding: 8px 10px;
      vertical-align: top;
    }
    td.label {
      width: 34%;
      background: #f8fafc;
      font-weight: 600;
      color: #334155;
    }
    td.val { color: #0f172a; }
    td.val.bold { font-weight: 700; }
    .sigs {
      display: flex;
      justify-content: space-between;
      gap: 24px;
      text-align: center;
      font-size: 11px;
      margin-top: 22px;
    }
    .sig-col { flex: 1; }
    .sig-col .muted { color: #64748b; margin: 0; }
    .sig-space { height: 52px; display: flex; align-items: flex-end; justify-content: center; }
    .badge {
      display: inline-block;
      font-size: 9.5px;
      font-weight: 700;
      color: #065f46;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      border-radius: 4px;
      padding: 2px 8px;
      margin-bottom: 6px;
    }
    .sig-name { font-weight: 700; text-decoration: underline; margin: 0; }
    .sig-sub { font-size: 9.5px; color: #64748b; margin: 3px 0 0; }
    .footer {
      margin-top: 20px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
      text-align: center;
      font-size: 9.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="kop">
      <h2>BADAN PUSAT STATISTIK</h2>
      <h1>PROVINSI KALIMANTAN BARAT</h1>
      <p>Jl. Sutan Syahrir No. 24/42, Pontianak 78116 &middot; Telp: (0561) 732049</p>
      <p>Email: bps6100@bps.go.id &middot; Website: kalbar.bps.go.id &middot; Unit Kerja: ${unitCode}</p>
    </div>
    <div class="title-wrap">
      <h3>TANDA BUKTI PENERBITAN NOMOR SURAT KELUAR</h3>
      <p>${subMetaHtml}</p>
    </div>
    <div class="nomor-box">
      <div class="cap">Nomor Surat Dinas Resmi</div>
      <div class="num">${escapeHtml(surat.nomorSuratLengkap)}</div>
    </div>
    <table>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="sigs">
      <div class="sig-col">
        <p class="muted">Pemohon Nomor Surat,</p>
        <div class="sig-space">
          <p class="sig-name">${escapeHtml(surat.namaPegawai)}</p>
        </div>
        <p class="sig-sub">Tim Kerja: ${escapeHtml(surat.timKerja)}</p>
      </div>
      <div class="sig-col">
        <p class="muted">Pontianak, ${escapeHtml(formatTanggalIndo(surat.tanggalSurat))}</p>
        <p class="muted" style="font-weight:600;margin-top:2px;">Petugas Verifikator,</p>
        <div class="sig-space" style="height:40px;">
          <span class="badge">Terverifikasi Sistem</span>
        </div>
        <p class="sig-name">${escapeHtml(resolveReceiptVerifikatorNama(surat, config, meta))}</p>
      </div>
    </div>
    <div class="footer">
      Lembar ini merupakan bukti elektronik yang sah dari Sistem Nomor Surat Keluar (Unit ${unitCode}).
    </div>
  </div>
</body>
</html>`;
}

/**
 * Mencetak tanda bukti secara bersih melalui iframe terisolasi (tanpa chrome aplikasi/modal),
 * dengan fallback aman ke window.print().
 */
export function printReceiptHtml(
  surat: SuratKeluar,
  config: AppConfig,
  meta?: ReceiptExtraMeta
): boolean {
  try {
    const html = buildPrintableReceiptHtml(surat, config, meta);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      window.print();
      return true;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const cleanup = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const win = iframe.contentWindow;
    win.onafterprint = cleanup;
    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } catch {
        window.print();
      }
      setTimeout(cleanup, 60000);
    }, 150);

    return true;
  } catch {
    try {
      window.print();
      return true;
    } catch {
      return false;
    }
  }
}
