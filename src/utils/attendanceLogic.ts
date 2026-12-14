import type {
  Absensi,
  DailySummaryMetrics,
  JenisAbsen,
  Siswa,
  StatusAbsen,
} from '../types/attendance';

export const SCAN_COOLDOWN_MS = 2500;

/**
 * Formats a Date into local YYYY-MM-DD (avoids UTC day-shift bugs in WIB/WITA/WIT).
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Determines default scan mode based on local hour:
 * Before 12:00 -> MASUK, 12:00 and after -> PULANG.
 */
export function getDefaultJenisAbsen(date: Date = new Date()): JenisAbsen {
  return date.getHours() < 12 ? 'MASUK' : 'PULANG';
}

/**
 * Parses HH:mm string into minutes from midnight. Falls back to 07:15 (435) if invalid.
 */
export function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return 7 * 60 + 15;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return 7 * 60 + 15;
  }
  return hours * 60 + minutes;
}

/**
 * Computes attendance status for a QR scan.
 * - For MASUK: strictly after batasTerlambat -> TERLAMBAT, otherwise HADIR.
 * - For PULANG: always HADIR.
 */
export function evaluateAttendanceStatus(
  jenisAbsen: JenisAbsen,
  scanDate: Date,
  batasTerlambat: string
): StatusAbsen {
  if (jenisAbsen === 'PULANG') {
    return 'HADIR';
  }
  const thresholdMinutes = parseTimeToMinutes(batasTerlambat);
  const scanMinutes = scanDate.getHours() * 60 + scanDate.getMinutes();
  return scanMinutes > thresholdMinutes ? 'TERLAMBAT' : 'HADIR';
}

/**
 * Checks if a Supabase/PostgreSQL error is a unique constraint violation (23505).
 */
export function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: unknown; message?: unknown };
  if (String(errObj.code ?? '') === '23505') return true;
  if (typeof errObj.message === 'string' && errObj.message.includes('23505')) {
    return true;
  }
  return false;
}

/**
 * Friendly Indonesian notification text when a duplicate attendance scan occurs.
 */
export function formatDuplicateMessage(nama: string, jenisAbsen: JenisAbsen): string {
  const label = jenisAbsen === 'MASUK' ? 'Masuk' : 'Pulang';
  return `Info: ${nama} sudah melakukan absen ${label} hari ini.`;
}

/**
 * Formats an ISO timestamp or Date into HH:mm:ss WIB display.
 */
export function formatTimeDisplay(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '--:--:--';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/**
 * Formats YYYY-MM-DD into a human-readable Indonesian date.
 */
export function formatDateIndonesian(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateStr;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/**
 * Computes deduplicated daily summary metrics for a set of students and attendance logs.
 * Deduplicates by student NISN so a student scanning both MASUK and PULANG is counted once.
 */
export function computeDailySummary(
  students: Siswa[],
  records: Absensi[],
  jenisFilter: 'SEMUA' | JenisAbsen = 'SEMUA'
): DailySummaryMetrics {
  const filteredRecords =
    jenisFilter === 'SEMUA'
      ? records
      : records.filter((r) => r.jenis_absen === jenisFilter);

  // Pick one representative record per NISN (preferring MASUK when viewing SEMUA)
  const statusByNisn = new Map<string, StatusAbsen>();
  const sorted = [...filteredRecords].sort((a, b) => {
    if (a.jenis_absen === b.jenis_absen) return 0;
    return a.jenis_absen === 'MASUK' ? -1 : 1;
  });

  for (const rec of sorted) {
    if (!statusByNisn.has(rec.nisn)) {
      statusByNisn.set(rec.nisn, rec.status);
    }
  }

  let hadir = 0;
  let terlambat = 0;
  let izinSakit = 0;
  let alpa = 0;

  for (const status of statusByNisn.values()) {
    if (status === 'HADIR') hadir += 1;
    else if (status === 'TERLAMBAT') terlambat += 1;
    else if (status === 'IZIN' || status === 'SAKIT') izinSakit += 1;
    else if (status === 'ALPA') alpa += 1;
  }

  const totalSiswa = students.length;
  const recordedCount = statusByNisn.size;
  const belumAbsen = Math.max(0, totalSiswa - recordedCount);
  const hadirTotal = hadir + terlambat;
  const persentaseHadir =
    totalSiswa > 0 ? Math.round((hadirTotal / totalSiswa) * 100) : 0;

  return {
    totalSiswa,
    hadir,
    terlambat,
    izinSakit,
    alpa,
    belumAbsen,
    persentaseHadir,
  };
}

/**
 * Slices an array safely for pagination.
 */
export function paginateItems<T>(
  items: T[],
  currentPage: number,
  pageSize: number
): {
  items: T[];
  totalPages: number;
  safePage: number;
  startIndex: number;
  endIndex: number;
} {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, items.length);

  return {
    items: items.slice(startIndex, endIndex),
    totalPages,
    safePage,
    startIndex,
    endIndex,
  };
}

/**
 * Cleans scanned or typed NISN string (strips whitespace/control characters).
 */
export function normalizeNisn(raw: string): string {
  return raw.trim().replace(/\s+/g, '');
}

export interface ClassAttendanceSummary {
  kelas: string;
  totalSiswa: number;
  hadir: number;
  terlambat: number;
  belumAbsen: number;
  persentase: number;
}

/**
 * Computes per-class attendance breakdown for Dashboard overview bars.
 */
export function computeClassBreakdown(
  students: Siswa[],
  records: Absensi[],
  jenisFilter: 'SEMUA' | JenisAbsen = 'SEMUA'
): ClassAttendanceSummary[] {
  const byKelas = new Map<string, Siswa[]>();
  for (const s of students) {
    const existing = byKelas.get(s.kelas) ?? [];
    existing.push(s);
    byKelas.set(s.kelas, existing);
  }

  return Array.from(byKelas.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([kelas, classStudents]) => {
      const classRecords = records.filter((r) => r.kelas === kelas);
      const metrics = computeDailySummary(
        classStudents,
        classRecords,
        jenisFilter
      );
      return {
        kelas,
        totalSiswa: metrics.totalSiswa,
        hadir: metrics.hadir,
        terlambat: metrics.terlambat,
        belumAbsen: metrics.belumAbsen,
        persentase: metrics.persentaseHadir,
      };
    });
}

