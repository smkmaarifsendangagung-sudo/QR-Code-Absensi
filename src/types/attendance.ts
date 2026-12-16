export type JenisAbsen = 'MASUK' | 'PULANG';

export type StatusAbsen = 'HADIR' | 'TERLAMBAT' | 'IZIN' | 'SAKIT' | 'ALPA';

export type NavRoute = 'scanner' | 'dashboard' | 'siswa' | 'pengaturan';

export interface Siswa {
  id: string;
  nisn: string;
  nama: string;
  kelas: string;
  jurusan: string | null;
  foto_url?: string | null;
}

export interface SiswaInput {
  nisn: string;
  nama: string;
  kelas: string;
  jurusan: string;
  foto_url?: string;
}

export type CardOrientation = 'landscape' | 'portrait';

export interface StudentCardTemplate {
  namaSekolah: string;
  alamatSingkat: string;
  tahunAjaran: string;
  kepalaSekolah: string;
  accentColor: string;
  goldColor: string;
  orientation: CardOrientation;
  logoDataUrl: string | null;
}

export interface Absensi {
  id: string;
  siswa_id: string;
  nisn: string;
  nama: string;
  kelas: string;
  tanggal: string;
  waktu_scan: string;
  jenis_absen: JenisAbsen;
  status: StatusAbsen;
}

export interface AppSettings {
  namaSekolah: string;
  batasTerlambat: string; // HH:mm format, e.g. "07:15"
  soundEnabled: boolean;
  logoDataUrl: string | null;
  kioskPin: string;
}

export interface ScanFeedback {
  id: string;
  type: 'success' | 'duplicate' | 'error';
  title: string;
  message: string;
  siswa?: Siswa;
  waktu?: string;
  jenisAbsen?: JenisAbsen;
  status?: StatusAbsen;
}

export interface DailySummaryMetrics {
  totalSiswa: number;
  hadir: number;
  terlambat: number;
  izinSakit: number;
  alpa: number;
  belumAbsen: number;
  persentaseHadir: number;
}
