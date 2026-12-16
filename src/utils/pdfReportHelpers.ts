import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  DailySummaryMetrics,
  JenisAbsen,
  StatusAbsen,
} from '../types/attendance';
import {
  formatDateIndonesian,
  formatTimeDisplay,
  type ClassAttendanceSummary,
} from './attendanceLogic';
import {
  extractPngDimensions,
  fitBoxPreserveAspect,
} from './logoImageHelper';

export interface AttendancePdfRow {
  nisn: string;
  nama: string;
  kelas: string;
  jenis_absen: JenisAbsen | '-';
  waktu_scan: string | null;
  status: StatusAbsen | 'BELUM ABSEN';
}

export interface DailyAttendancePdfOptions {
  namaSekolah: string;
  alamatSingkat?: string;
  kepalaSekolah?: string;
  logoDataUrl?: string | null;
  tanggal: string;
  batasTerlambat: string;
  selectedKelas: string;
  jenisFilter: 'SEMUA' | JenisAbsen;
  statusFilter: 'SEMUA' | StatusAbsen | 'BELUM_ABSEN';
  searchQuery?: string;
  summary: DailySummaryMetrics;
  classBreakdown: ClassAttendanceSummary[];
  rows: AttendancePdfRow[];
  generatedAt?: Date;
}

type DocWithAutoTable = jsPDF & {
  lastAutoTable?: {
    finalY?: number;
  };
};

const JENIS_LABELS: Record<'SEMUA' | JenisAbsen, string> = {
  SEMUA: 'Masuk & Pulang',
  MASUK: 'Absen Masuk',
  PULANG: 'Absen Pulang',
};

const STATUS_LABELS: Record<'SEMUA' | StatusAbsen | 'BELUM_ABSEN', string> = {
  SEMUA: 'Semua Status',
  HADIR: 'Hadir',
  TERLAMBAT: 'Terlambat',
  IZIN: 'Izin',
  SAKIT: 'Sakit',
  ALPA: 'Alpa',
  BELUM_ABSEN: 'Belum Absen',
};

function slugifySegment(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Generates a clean, filesystem-safe PDF filename for the daily attendance recap.
 */
export function buildAttendancePdfFilename(
  tanggal: string,
  selectedKelas: string,
  statusFilter: 'SEMUA' | StatusAbsen | 'BELUM_ABSEN' = 'SEMUA'
): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(tanggal) ? tanggal : 'harian';
  const kelasSlug =
    selectedKelas === 'SEMUA'
      ? 'semua-kelas'
      : slugifySegment(selectedKelas) || 'kelas';
  const statusSuffix =
    statusFilter === 'SEMUA'
      ? ''
      : `-${slugifySegment(statusFilter.replace('_', '-'))}`;

  return `rekap-absensi-${safeDate}-${kelasSlug}${statusSuffix}.pdf`;
}

/**
 * Builds human-readable filter labels for the PDF metadata block.
 */
export function buildAttendancePdfFilterSummary(options: {
  selectedKelas: string;
  jenisFilter: 'SEMUA' | JenisAbsen;
  statusFilter: 'SEMUA' | StatusAbsen | 'BELUM_ABSEN';
  searchQuery?: string;
}): {
  kelasLabel: string;
  jenisLabel: string;
  statusLabel: string;
  pencarianLabel: string | null;
} {
  const q = options.searchQuery?.trim() ?? '';
  return {
    kelasLabel:
      options.selectedKelas === 'SEMUA'
        ? 'Semua Kelas'
        : options.selectedKelas,
    jenisLabel: JENIS_LABELS[options.jenisFilter] ?? 'Masuk & Pulang',
    statusLabel: STATUS_LABELS[options.statusFilter] ?? 'Semua Status',
    pencarianLabel: q ? `"${q}"` : null,
  };
}

/**
 * Maps display attendance rows into formatted PDF table cell arrays.
 */
export function buildAttendancePdfTableRows(
  rows: AttendancePdfRow[]
): string[][] {
  return rows.map((row, index) => [
    String(index + 1),
    row.nisn,
    row.nama,
    row.kelas,
    row.jenis_absen,
    row.waktu_scan ? `${formatTimeDisplay(row.waktu_scan)} WIB` : '—',
    row.status,
  ]);
}

function getStatusTextColor(status: string): [number, number, number] {
  switch (status) {
    case 'HADIR':
      return [4, 120, 87];
    case 'TERLAMBAT':
      return [180, 83, 9];
    case 'IZIN':
    case 'SAKIT':
      return [3, 105, 161];
    case 'ALPA':
      return [185, 28, 28];
    default:
      return [107, 114, 128];
  }
}

function getLogoImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return 'JPEG';
  }
  if (dataUrl.startsWith('data:image/webp')) {
    return 'WEBP';
  }
  return 'PNG';
}

/**
 * Creates a formatted A4 PDF document containing the daily attendance summary,
 * optional per-class breakdown, detailed student rows, and official signature block.
 */
export function createDailyAttendancePdfDoc(
  options: DailyAttendancePdfOptions
): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as DocWithAutoTable;

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const generatedAt = options.generatedAt ?? new Date();

  const tanggalFormatted = formatDateIndonesian(options.tanggal);
  const filters = buildAttendancePdfFilterSummary({
    selectedKelas: options.selectedKelas,
    jenisFilter: options.jenisFilter,
    statusFilter: options.statusFilter,
    searchQuery: options.searchQuery,
  });

  // Top accent bar (espresso + gold)
  doc.setFillColor(43, 27, 18);
  doc.rect(0, 0, pageWidth, 4.5, 'F');
  doc.setFillColor(201, 146, 53);
  doc.rect(0, 4.5, pageWidth, 1.2, 'F');

  // Header / Kop Laporan
  let cursorY = 14;
  let hasLogo = false;
  if (options.logoDataUrl && options.logoDataUrl.startsWith('data:image/')) {
    try {
      const fmt = getLogoImageFormat(options.logoDataUrl);
      const dims =
        fmt === 'PNG' ? extractPngDimensions(options.logoDataUrl) : null;
      const box = dims
        ? fitBoxPreserveAspect(dims.width, dims.height, 16, 16)
        : { width: 16, height: 16, offsetX: 0, offsetY: 0 };

      doc.addImage(
        options.logoDataUrl,
        fmt,
        marginX + box.offsetX,
        cursorY - 2 + box.offsetY,
        box.width,
        box.height
      );
      hasLogo = true;
    } catch {
      hasLogo = false;
    }
  }

  const headerCenterX = hasLogo ? pageWidth / 2 + 5 : pageWidth / 2;

  doc.setTextColor(43, 27, 18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(options.namaSekolah.toUpperCase(), headerCenterX, cursorY + 3, {
    align: 'center',
  });

  if (options.alamatSingkat?.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(102, 85, 72);
    doc.text(options.alamatSingkat.trim(), headerCenterX, cursorY + 8, {
      align: 'center',
    });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(148, 101, 27);
  doc.text(
    'LAPORAN REKAP ABSENSI HARIAN SISWA',
    headerCenterX,
    cursorY + (options.alamatSingkat?.trim() ? 13.5 : 10),
    { align: 'center' }
  );

  cursorY += options.alamatSingkat?.trim() ? 17 : 13.5;

  // Kop Surat double divider
  doc.setDrawColor(43, 27, 18);
  doc.setLineWidth(0.7);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  doc.setDrawColor(201, 146, 53);
  doc.setLineWidth(0.3);
  doc.line(marginX, cursorY + 1.1, pageWidth - marginX, cursorY + 1.1);

  cursorY += 5.5;

  // Report Metadata Panel
  doc.setFillColor(250, 246, 240);
  doc.setDrawColor(227, 211, 186);
  doc.setLineWidth(0.25);
  const metaHeight = filters.pencarianLabel ? 20.5 : 16.5;
  doc.roundedRect(marginX, cursorY, contentWidth, metaHeight, 1.8, 1.8, 'FD');

  doc.setFontSize(8.5);
  const colRightX = marginX + contentWidth / 2 + 4;

  const drawMetaRow = (
    x: number,
    y: number,
    label: string,
    value: string
  ) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(115, 96, 80);
    doc.text(label, x, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(43, 27, 18);
    doc.text(`: ${value}`, x + 23, y);
  };

  drawMetaRow(marginX + 3.5, cursorY + 5.2, 'Tanggal', tanggalFormatted);
  drawMetaRow(marginX + 3.5, cursorY + 9.8, 'Kelas', filters.kelasLabel);
  drawMetaRow(marginX + 3.5, cursorY + 14.4, 'Jenis Absen', filters.jenisLabel);

  drawMetaRow(colRightX, cursorY + 5.2, 'Status', filters.statusLabel);
  drawMetaRow(
    colRightX,
    cursorY + 9.8,
    'Batas Masuk',
    `${options.batasTerlambat} WIB`
  );
  drawMetaRow(
    colRightX,
    cursorY + 14.4,
    'Dicetak',
    `${formatTimeDisplay(generatedAt)} WIB`
  );

  if (filters.pencarianLabel) {
    drawMetaRow(
      marginX + 3.5,
      cursorY + 18.8,
      'Pencarian',
      filters.pencarianLabel
    );
  }

  cursorY += metaHeight + 4.5;

  // KPI Summary Strip (5 compact cards)
  const kpis: Array<{
    label: string;
    value: string;
    sub: string;
    accent: [number, number, number];
  }> = [
    {
      label: 'TOTAL SISWA',
      value: String(options.summary.totalSiswa),
      sub: filters.kelasLabel,
      accent: [43, 27, 18],
    },
    {
      label: 'HADIR',
      value: String(options.summary.hadir),
      sub: `Kehadiran ${options.summary.persentaseHadir}%`,
      accent: [4, 120, 87],
    },
    {
      label: 'TERLAMBAT',
      value: String(options.summary.terlambat),
      sub: `> ${options.batasTerlambat} WIB`,
      accent: [180, 83, 9],
    },
    {
      label: 'IZIN / SAKIT / ALPA',
      value: String(options.summary.izinSakit + options.summary.alpa),
      sub: `I/S: ${options.summary.izinSakit} · A: ${options.summary.alpa}`,
      accent: [3, 105, 161],
    },
    {
      label: 'BELUM ABSEN',
      value: String(options.summary.belumAbsen),
      sub: 'Belum tercatat',
      accent: [120, 98, 82],
    },
  ];

  const cardGap = 2.5;
  const cardWidth = (contentWidth - cardGap * (kpis.length - 1)) / kpis.length;
  const cardHeight = 17.5;

  kpis.forEach((kpi, index) => {
    const x = marginX + index * (cardWidth + cardGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(225, 209, 185);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, cursorY, cardWidth, cardHeight, 1.5, 1.5, 'FD');

    // Subtle colored top bar
    doc.setFillColor(...kpi.accent);
    doc.rect(x, cursorY, cardWidth, 1.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(122, 103, 88);
    doc.text(kpi.label, x + 2.5, cursorY + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...kpi.accent);
    doc.text(kpi.value, x + 2.5, cursorY + 11.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(122, 103, 88);
    doc.text(kpi.sub, x + 2.5, cursorY + 15.4, { maxWidth: cardWidth - 4 });
  });

  cursorY += cardHeight + 6;

  // Per-Class Summary Table (only when viewing all classes)
  if (options.selectedKelas === 'SEMUA' && options.classBreakdown.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(43, 27, 18);
    doc.text('A. Ringkasan Kehadiran per Kelas', marginX, cursorY);

    autoTable(doc, {
      startY: cursorY + 2.2,
      margin: { left: marginX, right: marginX },
      head: [['Kelas', 'Total', 'Hadir', 'Terlambat', 'Belum Absen', 'Persentase']],
      body: options.classBreakdown.map((item) => [
        item.kelas,
        String(item.totalSiswa),
        String(item.hadir),
        String(item.terlambat),
        String(item.belumAbsen),
        `${item.persentase}%`,
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2,
        textColor: [43, 27, 18],
        lineColor: [228, 215, 195],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [56, 36, 24],
        textColor: [250, 245, 238],
        fontStyle: 'bold',
        halign: 'center',
      },
      alternateRowStyles: {
        fillColor: [251, 248, 243],
      },
      columnStyles: {
        0: { halign: 'left', fontStyle: 'bold' },
        1: { halign: 'center' },
        2: { halign: 'center', textColor: [4, 120, 87] },
        3: { halign: 'center', textColor: [180, 83, 9] },
        4: { halign: 'center' },
        5: { halign: 'center', fontStyle: 'bold' },
      },
    });

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY + 20) + 6.5;
  }

  // Detailed Attendance Log Table
  const detailHeading =
    options.selectedKelas === 'SEMUA' && options.classBreakdown.length > 0
      ? `B. Daftar Detail Kehadiran (${options.rows.length} baris)`
      : `Daftar Detail Kehadiran (${options.rows.length} baris)`;

  // Ensure heading doesn't orphan at bottom of page
  if (cursorY > pageHeight - 36) {
    doc.addPage();
    cursorY = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(43, 27, 18);
  doc.text(detailHeading, marginX, cursorY);

  const tableRows = buildAttendancePdfTableRows(options.rows);
  const bodyRows =
    tableRows.length > 0
      ? tableRows
      : [
          [
            {
              content:
                'Tidak ada data kehadiran yang sesuai dengan filter yang dipilih.',
              colSpan: 7,
              styles: {
                halign: 'center' as const,
                textColor: [120, 105, 92] as [number, number, number],
                fontStyle: 'italic' as const,
                cellPadding: 6,
              },
            },
          ],
        ];

  autoTable(doc, {
    startY: cursorY + 2.2,
    margin: { left: marginX, right: marginX, bottom: 18 },
    head: [['No', 'NISN', 'Nama Siswa', 'Kelas', 'Jenis', 'Waktu Scan', 'Status']],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [38, 25, 17],
      lineColor: [228, 215, 195],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [43, 27, 18],
      textColor: [248, 232, 196],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [251, 248, 243],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 26, font: 'courier', fontSize: 7.5 },
      2: { cellWidth: 'auto', fontStyle: 'bold' },
      3: { cellWidth: 24 },
      4: { cellWidth: 16, halign: 'center' },
      5: { cellWidth: 25, halign: 'center', font: 'courier', fontSize: 7.5 },
      6: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 6) {
        const rawText = String(data.cell.raw ?? '');
        data.cell.styles.textColor = getStatusTextColor(rawText);
      }
    },
  });

  // Official Signature Block
  let sigY = (doc.lastAutoTable?.finalY ?? cursorY + 25) + 10;
  if (sigY > pageHeight - 40) {
    doc.addPage();
    sigY = 20;
  }

  const sigCenterX = pageWidth - marginX - 34;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(43, 27, 18);
  doc.text(`Sendang Agung, ${tanggalFormatted}`, sigCenterX, sigY, {
    align: 'center',
  });
  doc.text('Kepala Sekolah / Guru Piket,', sigCenterX, sigY + 4.8, {
    align: 'center',
  });

  const signerName = options.kepalaSekolah?.trim();
  doc.setFont('helvetica', signerName ? 'bold' : 'normal');
  doc.text(
    signerName || '( ............................................ )',
    sigCenterX,
    sigY + 23,
    { align: 'center' }
  );

  // Page Footers on every page
  const totalPages = doc.getNumberOfPages();
  for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
    doc.setPage(pageNum);
    doc.setDrawColor(225, 209, 185);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 11.5, pageWidth - marginX, pageHeight - 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(128, 110, 95);
    doc.text(
      `AbsenQR Sekolah · ${options.namaSekolah}`,
      marginX,
      pageHeight - 7.5
    );
    doc.text(
      `Halaman ${pageNum} dari ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 7.5,
      { align: 'right' }
    );
  }

  return doc;
}

/**
 * Generates and triggers immediate browser download of the daily attendance PDF.
 */
export function exportDailyAttendancePdf(
  options: DailyAttendancePdfOptions
): { filename: string; rowCount: number } {
  const filename = buildAttendancePdfFilename(
    options.tanggal,
    options.selectedKelas,
    options.statusFilter
  );
  const doc = createDailyAttendancePdfDoc(options);
  doc.save(filename);
  return { filename, rowCount: options.rows.length };
}
