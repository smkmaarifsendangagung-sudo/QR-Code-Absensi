import type {
  Absensi,
  JenisAbsen,
  Siswa,
  SiswaInput,
  StatusAbsen,
} from '../types/attendance';
import { isSupabaseConfigured, supabase } from './supabase';
import {
  evaluateAttendanceStatus,
  formatDuplicateMessage,
  getLocalDateString,
  isDuplicateKeyError,
  normalizeNisn,
} from '../utils/attendanceLogic';

const DEMO_STUDENTS_KEY = 'absenqr_demo_students_v1';
const DEMO_ATTENDANCE_KEY = 'absenqr_demo_attendance_v1';

const SEED_STUDENTS: Siswa[] = [
  { id: 'st-01', nisn: '0071234501', nama: 'Ahmad Fauzi Pratama', kelas: 'X TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-02', nisn: '0071234502', nama: 'Aisyah Nur Hidayah', kelas: 'X TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-03', nisn: '0071234503', nama: 'Bagas Saputra', kelas: 'X TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-04', nisn: '0071234504', nama: 'Citra Dewi Lestari', kelas: 'X TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-05', nisn: '0071234505', nama: 'Dimas Aditya Nugroho', kelas: 'X TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-06', nisn: '0071234506', nama: 'Eka Putri Ramadhani', kelas: 'X TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-07', nisn: '0071234507', nama: 'Fajar Maulana', kelas: 'X TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-08', nisn: '0071234508', nama: 'Gita Purnama Sari', kelas: 'X TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-09', nisn: '0071234509', nama: 'Hendra Wijaya', kelas: 'X RPL 1', jurusan: 'Rekayasa Perangkat Lunak' },
  { id: 'st-10', nisn: '0071234510', nama: 'Intan Permata', kelas: 'X RPL 1', jurusan: 'Rekayasa Perangkat Lunak' },
  { id: 'st-11', nisn: '0071234511', nama: 'Joko Santoso', kelas: 'X RPL 1', jurusan: 'Rekayasa Perangkat Lunak' },
  { id: 'st-12', nisn: '0071234512', nama: 'Kartika Sari', kelas: 'X RPL 1', jurusan: 'Rekayasa Perangkat Lunak' },
  { id: 'st-13', nisn: '0071234513', nama: 'Lukman Hakim', kelas: 'X RPL 1', jurusan: 'Rekayasa Perangkat Lunak' },
  { id: 'st-14', nisn: '0071234514', nama: 'Maya Anggraini', kelas: 'X RPL 1', jurusan: 'Rekayasa Perangkat Lunak' },
  { id: 'st-15', nisn: '0071234515', nama: 'Nadia Kusuma', kelas: 'X RPL 1', jurusan: 'Rekayasa Perangkat Lunak' },
  { id: 'st-16', nisn: '0071234516', nama: 'Oki Setiawan', kelas: 'X RPL 1', jurusan: 'Rekayasa Perangkat Lunak' },
  { id: 'st-17', nisn: '0069876501', nama: 'Putri Wulandari', kelas: 'XI TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-18', nisn: '0069876502', nama: 'Rafi Akbar', kelas: 'XI TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-19', nisn: '0069876503', nama: 'Rina Melati', kelas: 'XI TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-20', nisn: '0069876504', nama: 'Siti Rahmawati', kelas: 'XI TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-21', nisn: '0069876505', nama: 'Taufik Hidayat', kelas: 'XI TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-22', nisn: '0069876506', nama: 'Umi Kulsum', kelas: 'XI TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-23', nisn: '0069876507', nama: 'Vino Bastian Putra', kelas: 'XI TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-24', nisn: '0069876508', nama: 'Wulan Dari', kelas: 'XI TKJ 1', jurusan: 'Teknik Komputer & Jaringan' },
  { id: 'st-25', nisn: '0058765401', nama: 'Yusuf Ramadhan', kelas: 'XII AKL 1', jurusan: 'Akuntansi & Keuangan Lembaga' },
  { id: 'st-26', nisn: '0058765402', nama: 'Zahra Aulia', kelas: 'XII AKL 1', jurusan: 'Akuntansi & Keuangan Lembaga' },
  { id: 'st-27', nisn: '0058765403', nama: 'Arif Budiman', kelas: 'XII AKL 1', jurusan: 'Akuntansi & Keuangan Lembaga' },
  { id: 'st-28', nisn: '0058765404', nama: 'Bella Oktaviani', kelas: 'XII AKL 1', jurusan: 'Akuntansi & Keuangan Lembaga' },
  { id: 'st-29', nisn: '0058765405', nama: 'Cahyo Wibowo', kelas: 'XII AKL 1', jurusan: 'Akuntansi & Keuangan Lembaga' },
  { id: 'st-30', nisn: '0058765406', nama: 'Dina Safitri', kelas: 'XII AKL 1', jurusan: 'Akuntansi & Keuangan Lembaga' },
];

function buildInitialDemoAttendance(students: Siswa[]): Absensi[] {
  const today = getLocalDateString();
  const [y, m, d] = today.split('-').map(Number);
  const makeIso = (hour: number, minute: number, second: number) =>
    new Date(y, m - 1, d, hour, minute, second).toISOString();

  // Seed 14 sample records for today (leaving st-01..st-05 unscanned for easy testing!)
  const sampleEntries: Array<{
    idx: number;
    hour: number;
    minute: number;
    second: number;
    status: StatusAbsen;
  }> = [
    { idx: 5, hour: 6, minute: 48, second: 12, status: 'HADIR' },
    { idx: 6, hour: 6, minute: 52, second: 34, status: 'HADIR' },
    { idx: 7, hour: 6, minute: 55, second: 8, status: 'HADIR' },
    { idx: 8, hour: 6, minute: 58, second: 45, status: 'HADIR' },
    { idx: 9, hour: 7, minute: 1, second: 19, status: 'HADIR' },
    { idx: 10, hour: 7, minute: 5, second: 40, status: 'HADIR' },
    { idx: 11, hour: 7, minute: 9, second: 3, status: 'HADIR' },
    { idx: 12, hour: 7, minute: 12, second: 28, status: 'HADIR' },
    { idx: 13, hour: 7, minute: 19, second: 51, status: 'TERLAMBAT' },
    { idx: 14, hour: 7, minute: 24, second: 16, status: 'TERLAMBAT' },
    { idx: 16, hour: 6, minute: 54, second: 22, status: 'HADIR' },
    { idx: 17, hour: 7, minute: 3, second: 11, status: 'HADIR' },
    { idx: 18, hour: 7, minute: 28, second: 5, status: 'TERLAMBAT' },
    { idx: 24, hour: 6, minute: 50, second: 30, status: 'HADIR' },
    { idx: 25, hour: 7, minute: 6, second: 14, status: 'HADIR' },
    { idx: 26, hour: 7, minute: 10, second: 0, status: 'IZIN' },
  ];

  return sampleEntries
    .map((entry, idx) => {
      const s = students[entry.idx];
      if (!s) return null;
      return {
        id: `demo-abs-${idx + 1}`,
        siswa_id: s.id,
        nisn: s.nisn,
        nama: s.nama,
        kelas: s.kelas,
        tanggal: today,
        waktu_scan: makeIso(entry.hour, entry.minute, entry.second),
        jenis_absen: 'MASUK' as JenisAbsen,
        status: entry.status,
      };
    })
    .filter((item): item is Absensi => item !== null);
}

function loadDemoStudents(): Siswa[] {
  if (typeof window === 'undefined') return [...SEED_STUDENTS];
  try {
    const raw = window.localStorage.getItem(DEMO_STUDENTS_KEY);
    if (!raw) {
      window.localStorage.setItem(DEMO_STUDENTS_KEY, JSON.stringify(SEED_STUDENTS));
      return [...SEED_STUDENTS];
    }
    const parsed = JSON.parse(raw) as Siswa[];
    return Array.isArray(parsed) ? parsed : [...SEED_STUDENTS];
  } catch {
    return [...SEED_STUDENTS];
  }
}

function saveDemoStudents(students: Siswa[]): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(DEMO_STUDENTS_KEY, JSON.stringify(students));
  }
}

function loadDemoAttendance(): Absensi[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_ATTENDANCE_KEY);
    if (!raw) {
      const seeded = buildInitialDemoAttendance(loadDemoStudents());
      window.localStorage.setItem(DEMO_ATTENDANCE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as Absensi[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveDemoAttendance(records: Absensi[]): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(DEMO_ATTENDANCE_KEY, JSON.stringify(records));
  }
}

export function resetDemoData(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(DEMO_STUDENTS_KEY, JSON.stringify(SEED_STUDENTS));
  const seeded = buildInitialDemoAttendance(SEED_STUDENTS);
  window.localStorage.setItem(DEMO_ATTENDANCE_KEY, JSON.stringify(seeded));
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function formatSupabaseError(err: unknown, fallback: string): Error {
  if (err && typeof err === 'object' && 'message' in err) {
    const message = String((err as { message: unknown }).message);
    if (message.toLowerCase().includes('failed to fetch')) {
      return new Error(
        'Tidak dapat terhubung ke server Supabase. Periksa koneksi internet atau URL Supabase Anda.'
      );
    }
    return new Error(`${fallback}: ${message}`);
  }
  return new Error(fallback);
}

function normalizeSiswaRow(row: Record<string, unknown>): Siswa {
  return {
    id: String(row.id ?? ''),
    nisn: String(row.nisn ?? ''),
    nama: String(row.nama ?? ''),
    kelas: String(row.kelas ?? ''),
    jurusan: row.jurusan != null ? String(row.jurusan) : null,
    foto_url:
      typeof row.foto_url === 'string' && row.foto_url.trim()
        ? row.foto_url.trim()
        : null,
  };
}

function isMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: unknown; message?: unknown };
  const code = String(errObj.code ?? '');
  const msg = String(errObj.message ?? '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('foto_url') && (msg.includes('column') || msg.includes('schema')))
  );
}

export async function fetchAllStudents(): Promise<Siswa[]> {
  if (!isSupabaseConfigured || !supabase) {
    return loadDemoStudents().sort(
      (a, b) => a.kelas.localeCompare(b.kelas) || a.nama.localeCompare(b.nama)
    );
  }

  try {
    const { data, error } = await supabase
      .from('siswa')
      .select('*')
      .order('kelas', { ascending: true })
      .order('nama', { ascending: true })
      .limit(2000);

    if (error) {
      throw formatSupabaseError(error, 'Gagal mengambil data siswa');
    }
    return ((data ?? []) as Array<Record<string, unknown>>).map(
      normalizeSiswaRow
    );
  } catch (err) {
    throw formatSupabaseError(err, 'Gagal memuat daftar siswa');
  }
}

export async function createStudent(input: SiswaInput): Promise<Siswa> {
  const clean: SiswaInput = {
    nisn: normalizeNisn(input.nisn),
    nama: input.nama.trim(),
    kelas: input.kelas.trim(),
    jurusan: input.jurusan.trim(),
    foto_url: (input.foto_url ?? '').trim(),
  };

  if (!clean.nisn || !clean.nama || !clean.kelas) {
    throw new Error('NISN, Nama, dan Kelas wajib diisi.');
  }

  if (!isSupabaseConfigured || !supabase) {
    const current = loadDemoStudents();
    if (current.some((s) => s.nisn === clean.nisn)) {
      throw new Error(`NISN ${clean.nisn} sudah terdaftar di sistem.`);
    }
    const created: Siswa = {
      id: createId(),
      nisn: clean.nisn,
      nama: clean.nama,
      kelas: clean.kelas,
      jurusan: clean.jurusan || null,
      foto_url: clean.foto_url || null,
    };
    saveDemoStudents([...current, created]);
    return created;
  }

  try {
    const basePayload: Record<string, unknown> = {
      nisn: clean.nisn,
      nama: clean.nama,
      kelas: clean.kelas,
      jurusan: clean.jurusan || null,
    };
    const payloadWithPhoto = clean.foto_url
      ? { ...basePayload, foto_url: clean.foto_url }
      : basePayload;

    let { data, error } = await supabase
      .from('siswa')
      .insert(payloadWithPhoto)
      .select('*')
      .single();

    if (error && clean.foto_url && isMissingColumnError(error)) {
      const retry = await supabase
        .from('siswa')
        .insert(basePayload)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (isDuplicateKeyError(error)) {
        throw new Error(`NISN ${clean.nisn} sudah terdaftar di database.`);
      }
      throw formatSupabaseError(error, 'Gagal menambahkan data siswa');
    }
    return normalizeSiswaRow(data as Record<string, unknown>);
  } catch (err) {
    if (err instanceof Error) throw err;
    throw formatSupabaseError(err, 'Gagal menambahkan data siswa');
  }
}

export async function updateStudent(id: string, input: SiswaInput): Promise<Siswa> {
  const clean: SiswaInput = {
    nisn: normalizeNisn(input.nisn),
    nama: input.nama.trim(),
    kelas: input.kelas.trim(),
    jurusan: input.jurusan.trim(),
    foto_url: (input.foto_url ?? '').trim(),
  };

  if (!clean.nisn || !clean.nama || !clean.kelas) {
    throw new Error('NISN, Nama, dan Kelas wajib diisi.');
  }

  if (!isSupabaseConfigured || !supabase) {
    const current = loadDemoStudents();
    if (current.some((s) => s.nisn === clean.nisn && s.id !== id)) {
      throw new Error(`NISN ${clean.nisn} sudah digunakan oleh siswa lain.`);
    }
    const updatedList = current.map((s) =>
      s.id === id
        ? {
            ...s,
            nisn: clean.nisn,
            nama: clean.nama,
            kelas: clean.kelas,
            jurusan: clean.jurusan || null,
            foto_url: clean.foto_url || null,
          }
        : s
    );
    saveDemoStudents(updatedList);
    const updated = updatedList.find((s) => s.id === id);
    if (!updated) throw new Error('Data siswa tidak ditemukan.');
    return updated;
  }

  try {
    const basePayload: Record<string, unknown> = {
      nisn: clean.nisn,
      nama: clean.nama,
      kelas: clean.kelas,
      jurusan: clean.jurusan || null,
    };
    const payloadWithPhoto =
      input.foto_url !== undefined
        ? { ...basePayload, foto_url: clean.foto_url || null }
        : basePayload;

    let { data, error } = await supabase
      .from('siswa')
      .update(payloadWithPhoto)
      .eq('id', id)
      .select('*')
      .single();

    if (error && input.foto_url !== undefined && isMissingColumnError(error)) {
      const retry = await supabase
        .from('siswa')
        .update(basePayload)
        .eq('id', id)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (isDuplicateKeyError(error)) {
        throw new Error(`NISN ${clean.nisn} sudah digunakan oleh siswa lain.`);
      }
      throw formatSupabaseError(error, 'Gagal memperbarui data siswa');
    }
    return normalizeSiswaRow(data as Record<string, unknown>);
  } catch (err) {
    if (err instanceof Error) throw err;
    throw formatSupabaseError(err, 'Gagal memperbarui data siswa');
  }
}

export async function deleteStudent(id: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    const current = loadDemoStudents();
    saveDemoStudents(current.filter((s) => s.id !== id));
    const attendance = loadDemoAttendance();
    saveDemoAttendance(attendance.filter((a) => a.siswa_id !== id));
    return;
  }

  try {
    const { error } = await supabase.from('siswa').delete().eq('id', id);
    if (error) {
      throw formatSupabaseError(error, 'Gagal menghapus data siswa');
    }
  } catch (err) {
    throw formatSupabaseError(err, 'Gagal menghapus data siswa');
  }
}

export async function bulkUpsertStudents(
  rows: SiswaInput[]
): Promise<{ importedCount: number }> {
  if (rows.length === 0) {
    throw new Error('Tidak ada baris valid untuk diimpor.');
  }

  if (!isSupabaseConfigured || !supabase) {
    const current = loadDemoStudents();
    const byNisn = new Map(current.map((s) => [s.nisn, s]));
    for (const row of rows) {
      const existing = byNisn.get(row.nisn);
      if (existing) {
        byNisn.set(row.nisn, {
          ...existing,
          nama: row.nama,
          kelas: row.kelas,
          jurusan: row.jurusan || null,
        });
      } else {
        byNisn.set(row.nisn, {
          id: createId(),
          nisn: row.nisn,
          nama: row.nama,
          kelas: row.kelas,
          jurusan: row.jurusan || null,
        });
      }
    }
    saveDemoStudents(Array.from(byNisn.values()));
    return { importedCount: rows.length };
  }

  try {
    // Batch in chunks of 200 to smoothly handle 500–800+ student imports
    const chunkSize = 200;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize).map((r) => ({
        nisn: r.nisn,
        nama: r.nama,
        kelas: r.kelas,
        jurusan: r.jurusan || null,
      }));
      const { error } = await supabase
        .from('siswa')
        .upsert(chunk, { onConflict: 'nisn' });
      if (error) {
        throw formatSupabaseError(error, 'Gagal mengimpor sebagian data siswa');
      }
    }
    return { importedCount: rows.length };
  } catch (err) {
    throw formatSupabaseError(err, 'Gagal mengimpor data massal siswa');
  }
}

export async function fetchAttendanceByDate(tanggal: string): Promise<Absensi[]> {
  if (!isSupabaseConfigured || !supabase) {
    return loadDemoAttendance()
      .filter((r) => r.tanggal === tanggal)
      .sort((a, b) => b.waktu_scan.localeCompare(a.waktu_scan));
  }

  try {
    const { data, error } = await supabase
      .from('absensi')
      .select(
        'id, siswa_id, nisn, nama, kelas, tanggal, waktu_scan, jenis_absen, status'
      )
      .eq('tanggal', tanggal)
      .order('waktu_scan', { ascending: false })
      .limit(3000);

    if (error) {
      throw formatSupabaseError(error, 'Gagal mengambil data absensi');
    }
    return (data ?? []) as Absensi[];
  } catch (err) {
    throw formatSupabaseError(err, 'Gagal memuat rekap absensi');
  }
}

export type ScanAttendanceResult =
  | {
      outcome: 'success';
      siswa: Siswa;
      record: Absensi;
    }
  | {
      outcome: 'duplicate';
      siswa: Siswa;
      message: string;
    }
  | {
      outcome: 'not_found';
      nisn: string;
      message: string;
    };

/**
 * Records a QR/manual attendance scan ONLY into Supabase (never calls Google Sheets).
 * Catches PostgreSQL unique constraint code 23505 gracefully with a friendly info message.
 */
export async function recordAttendanceScan(params: {
  nisn: string;
  jenisAbsen: JenisAbsen;
  batasTerlambat: string;
}): Promise<ScanAttendanceResult> {
  const cleanNisn = normalizeNisn(params.nisn);
  if (!cleanNisn) {
    return {
      outcome: 'not_found',
      nisn: '',
      message: 'NISN kosong. Silakan scan ulang QR Code atau masukkan NISN.',
    };
  }

  const now = new Date();
  const tanggal = getLocalDateString(now);
  const status = evaluateAttendanceStatus(
    params.jenisAbsen,
    now,
    params.batasTerlambat
  );

  // Local simulation mode (when Supabase env vars are not configured yet)
  if (!isSupabaseConfigured || !supabase) {
    const students = loadDemoStudents();
    const siswa = students.find((s) => s.nisn === cleanNisn);
    if (!siswa) {
      return {
        outcome: 'not_found',
        nisn: cleanNisn,
        message: `NISN "${cleanNisn}" tidak terdaftar di data siswa.`,
      };
    }

    const records = loadDemoAttendance();
    const isDup = records.some(
      (r) =>
        r.nisn === siswa.nisn &&
        r.tanggal === tanggal &&
        r.jenis_absen === params.jenisAbsen
    );

    if (isDup) {
      // Mirrors PostgreSQL 23505 unique constraint on (nisn, tanggal, jenis_absen)
      const simError = { code: '23505', message: 'duplicate key value violates unique constraint' };
      if (isDuplicateKeyError(simError)) {
        return {
          outcome: 'duplicate',
          siswa,
          message: formatDuplicateMessage(siswa.nama, params.jenisAbsen),
        };
      }
    }

    const newRecord: Absensi = {
      id: createId(),
      siswa_id: siswa.id,
      nisn: siswa.nisn,
      nama: siswa.nama,
      kelas: siswa.kelas,
      tanggal,
      waktu_scan: now.toISOString(),
      jenis_absen: params.jenisAbsen,
      status,
    };

    saveDemoAttendance([newRecord, ...records]);
    return { outcome: 'success', siswa, record: newRecord };
  }

  // Real Supabase production mode
  try {
    const { data: siswaData, error: siswaErr } = await supabase
      .from('siswa')
      .select('*')
      .eq('nisn', cleanNisn)
      .maybeSingle();

    if (siswaErr) {
      throw formatSupabaseError(siswaErr, 'Gagal memeriksa data siswa');
    }

    if (!siswaData) {
      return {
        outcome: 'not_found',
        nisn: cleanNisn,
        message: `NISN "${cleanNisn}" tidak ditemukan di database siswa.`,
      };
    }

    const siswa = normalizeSiswaRow(siswaData as Record<string, unknown>);

    const { data: insertedData, error: insertErr } = await supabase
      .from('absensi')
      .insert({
        siswa_id: siswa.id,
        nisn: siswa.nisn,
        nama: siswa.nama,
        kelas: siswa.kelas,
        tanggal,
        waktu_scan: now.toISOString(),
        jenis_absen: params.jenisAbsen,
        status,
      })
      .select(
        'id, siswa_id, nisn, nama, kelas, tanggal, waktu_scan, jenis_absen, status'
      )
      .single();

    if (insertErr) {
      if (isDuplicateKeyError(insertErr)) {
        return {
          outcome: 'duplicate',
          siswa,
          message: formatDuplicateMessage(siswa.nama, params.jenisAbsen),
        };
      }
      throw formatSupabaseError(insertErr, 'Gagal menyimpan absensi');
    }

    return {
      outcome: 'success',
      siswa,
      record: insertedData as Absensi,
    };
  } catch (err) {
    if (err instanceof Error) throw err;
    throw formatSupabaseError(err, 'Terjadi gangguan jaringan saat mencatat absensi');
  }
}

/**
 * Allows teachers/admins to record manual IZIN / SAKIT / ALPA / HADIR status from Dashboard.
 */
export async function recordManualAttendanceStatus(params: {
  siswa: Siswa;
  tanggal: string;
  jenisAbsen: JenisAbsen;
  status: StatusAbsen;
}): Promise<Absensi> {
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured || !supabase) {
    const records = loadDemoAttendance();
    const existingIdx = records.findIndex(
      (r) =>
        r.nisn === params.siswa.nisn &&
        r.tanggal === params.tanggal &&
        r.jenis_absen === params.jenisAbsen
    );
    const updatedRec: Absensi = {
      id: existingIdx >= 0 ? records[existingIdx].id : createId(),
      siswa_id: params.siswa.id,
      nisn: params.siswa.nisn,
      nama: params.siswa.nama,
      kelas: params.siswa.kelas,
      tanggal: params.tanggal,
      waktu_scan: nowIso,
      jenis_absen: params.jenisAbsen,
      status: params.status,
    };
    const next =
      existingIdx >= 0
        ? records.map((r, i) => (i === existingIdx ? updatedRec : r))
        : [updatedRec, ...records];
    saveDemoAttendance(next);
    return updatedRec;
  }

  try {
    const { data, error } = await supabase
      .from('absensi')
      .upsert(
        {
          siswa_id: params.siswa.id,
          nisn: params.siswa.nisn,
          nama: params.siswa.nama,
          kelas: params.siswa.kelas,
          tanggal: params.tanggal,
          waktu_scan: nowIso,
          jenis_absen: params.jenisAbsen,
          status: params.status,
        },
        { onConflict: 'nisn,tanggal,jenis_absen' }
      )
      .select(
        'id, siswa_id, nisn, nama, kelas, tanggal, waktu_scan, jenis_absen, status'
      )
      .single();

    if (error) {
      throw formatSupabaseError(error, 'Gagal menyimpan status kehadiran');
    }
    return data as Absensi;
  } catch (err) {
    throw formatSupabaseError(err, 'Gagal memperbarui status kehadiran');
  }
}

export async function testSupabaseConnection(): Promise<{
  ok: boolean;
  message: string;
  studentCount?: number;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      message:
        'Environment variables VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum dikonfigurasi.',
    };
  }

  try {
    const { count, error } = await supabase
      .from('siswa')
      .select('id', { count: 'exact', head: true });

    if (error) {
      return {
        ok: false,
        message: `Gagal terhubung ke tabel siswa: ${error.message}`,
      };
    }

    return {
      ok: true,
      message: `Koneksi berhasil. Terdeteksi ${count ?? 0} data siswa di Supabase.`,
      studentCount: count ?? 0,
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Koneksi ke Supabase gagal.';
    return { ok: false, message: msg };
  }
}
