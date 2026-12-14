import type { Absensi, SiswaInput } from '../types/attendance';
import { formatTimeDisplay, normalizeNisn } from './attendanceLogic';

export interface ParsedCsvResult {
  validRows: SiswaInput[];
  errors: Array<{ line: number; raw: string; reason: string }>;
  duplicateInBatch: string[];
}

/**
 * Parses bulk student CSV text in format: nisn,nama,kelas,jurusan
 * Supports comma or semicolon delimiters and optional header row.
 */
export function parseBulkStudentsCsv(rawText: string): ParsedCsvResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const validRows: SiswaInput[] = [];
  const errors: Array<{ line: number; raw: string; reason: string }> = [];
  const seenNisn = new Set<string>();
  const duplicateInBatch: string[] = [];

  lines.forEach((raw, idx) => {
    const lineNum = idx + 1;
    // Detect semicolon vs comma
    const delimiter = raw.includes(';') && !raw.includes(',') ? ';' : ',';
    const cols = raw.split(delimiter).map((col) => col.trim().replace(/^"|"$/g, ''));

    // Skip header row if first line starts with "nisn"
    if (idx === 0 && cols[0]?.toLowerCase() === 'nisn') {
      return;
    }

    if (cols.length < 3) {
      errors.push({
        line: lineNum,
        raw,
        reason: 'Minimal 3 kolom wajib diisi (nisn, nama, kelas).',
      });
      return;
    }

    const nisn = normalizeNisn(cols[0] ?? '');
    const nama = (cols[1] ?? '').trim();
    const kelas = (cols[2] ?? '').trim();
    const jurusan = (cols[3] ?? '').trim();

    if (!nisn || nisn.length < 4) {
      errors.push({
        line: lineNum,
        raw,
        reason: 'NISN kosong atau terlalu pendek (minimal 4 karakter).',
      });
      return;
    }

    if (!nama) {
      errors.push({ line: lineNum, raw, reason: 'Nama siswa wajib diisi.' });
      return;
    }

    if (!kelas) {
      errors.push({ line: lineNum, raw, reason: 'Kelas wajib diisi.' });
      return;
    }

    if (seenNisn.has(nisn)) {
      duplicateInBatch.push(nisn);
      errors.push({
        line: lineNum,
        raw,
        reason: `NISN ${nisn} duplikat di dalam daftar impor.`,
      });
      return;
    }

    seenNisn.add(nisn);
    validRows.push({ nisn, nama, kelas, jurusan });
  });

  return { validRows, errors, duplicateInBatch };
}

/**
 * Sanitizes CSV fields to prevent formula injection in spreadsheet apps and escapes quotes.
 */
function escapeCsvCell(value: string): string {
  const cleaned = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates a UTF-8 BOM CSV string for offline attendance export.
 */
export function generateAttendanceCsv(records: Absensi[]): string {
  const headers = [
    'Tanggal',
    'NISN',
    'Nama Siswa',
    'Kelas',
    'Jenis Absen',
    'Waktu Scan',
    'Status',
  ];

  const rows = records.map((rec) => [
    escapeCsvCell(rec.tanggal),
    escapeCsvCell(rec.nisn),
    escapeCsvCell(rec.nama),
    escapeCsvCell(rec.kelas),
    escapeCsvCell(rec.jenis_absen),
    escapeCsvCell(formatTimeDisplay(rec.waktu_scan)),
    escapeCsvCell(rec.status),
  ]);

  const lines = [headers.join(','), ...rows.map((r) => r.join(','))];
  return `\uFEFF${lines.join('\r\n')}`;
}
