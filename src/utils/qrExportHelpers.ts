import type { Siswa } from '../types/attendance';

export const QR_SPEC = {
  errorCorrectionLevel: 'Q' as const,
  margin: 4,
  pngWidth: 500,
  darkColor: '#000000',
  lightColor: '#FFFFFF',
};

/**
 * Sanitizes folder or filename segments so ZIP paths never fail on Windows/macOS/Linux.
 * Strips / \ : * ? " < > | and control characters, normalizes whitespace to underscores.
 */
export function sanitizePathSegment(raw: string, fallback: string = 'UMUM'): string {
  const cleaned = String(raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\\/:*?"<>|\x00-\x1F]/g, ' ')
    .replace(/[^a-zA-Z0-9._\-\s]/g, ' ')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '');

  return cleaned || fallback;
}

/**
 * Builds the exact ZIP internal path: [KELAS]/[NISN]_[NAMA_SISWA].png
 */
export function buildStudentQrZipPath(siswa: Pick<Siswa, 'nisn' | 'nama' | 'kelas'>): {
  folder: string;
  fileName: string;
  zipPath: string;
} {
  const folder = sanitizePathSegment(siswa.kelas, 'TANPA_KELAS');
  const safeNisn = sanitizePathSegment(siswa.nisn, 'NISN');
  const safeNama = sanitizePathSegment(siswa.nama, 'SISWA');
  const fileName = `${safeNisn}_${safeNama}.png`;
  return {
    folder,
    fileName,
    zipPath: `${folder}/${fileName}`,
  };
}

function escapeCsvField(value: string): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates daftar_siswa_qr.csv (UTF-8 BOM) for Canva Bulk Create / CorelDraw Mail Merge.
 * Exact columns: nisn, nama, kelas, jurusan, nama_file_qr
 */
export function generateMailMergeQrCsv(students: Siswa[]): string {
  const header = ['nisn', 'nama', 'kelas', 'jurusan', 'nama_file_qr'].join(',');
  const rows = students.map((s) => {
    const { zipPath } = buildStudentQrZipPath(s);
    return [
      escapeCsvField(s.nisn),
      escapeCsvField(s.nama),
      escapeCsvField(s.kelas),
      escapeCsvField(s.jurusan ?? ''),
      escapeCsvField(zipPath),
    ].join(',');
  });
  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

/**
 * Extracts 1-2 uppercase initials from a student name for clean photo placeholders.
 */
export function getStudentInitials(nama: string): string {
  const words = nama
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'S';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}
