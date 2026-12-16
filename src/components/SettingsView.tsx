import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  FileSpreadsheet,
  ImagePlus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import type { AppSettings } from '../types/attendance';
import { getEnvDiagnostics, isSupabaseConfigured } from '../lib/supabase';
import { resetDemoData, testSupabaseConnection } from '../lib/attendanceService';
import { processSchoolLogoFile } from '../utils/logoImageHelper';

interface SettingsViewProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => Promise<{ cloudSynced: boolean }>;
  onLogoChange: (logoDataUrl: string | null) => Promise<{ cloudSynced: boolean }>;
  onDataReset: () => Promise<void>;
}

const SUPABASE_SQL_SCHEMA = `-- 1. Tabel Master Siswa
CREATE TABLE IF NOT EXISTS public.siswa (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nisn text UNIQUE NOT NULL,
  nama text NOT NULL,
  kelas text NOT NULL,
  jurusan text,
  foto_url text -- Opsional: URL pas foto siswa untuk Kartu Pelajar
);

-- 2. Tabel Transaksi Absensi Harian
CREATE TABLE IF NOT EXISTS public.absensi (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  siswa_id uuid REFERENCES public.siswa(id) ON DELETE CASCADE,
  nisn text NOT NULL,
  nama text NOT NULL,
  kelas text NOT NULL,
  tanggal date NOT NULL DEFAULT CURRENT_DATE,
  waktu_scan timestamptz NOT NULL DEFAULT now(),
  jenis_absen text NOT NULL CHECK (jenis_absen IN ('MASUK', 'PULANG')),
  status text NOT NULL CHECK (status IN ('HADIR', 'TERLAMBAT', 'IZIN', 'SAKIT', 'ALPA')),
  CONSTRAINT absensi_unique_harian UNIQUE (nisn, tanggal, jenis_absen)
);

-- 3. Tabel Profil & Logo Sekolah (Sinkronisasi Antar-PC setelah Deploy)
CREATE TABLE IF NOT EXISTS public.pengaturan_sekolah (
  id text PRIMARY KEY DEFAULT 'default',
  nama_sekolah text NOT NULL,
  batas_terlambat text NOT NULL DEFAULT '07:15',
  logo_data_url text,
  alamat_singkat text,
  kepala_sekolah text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Indeks untuk performa cepat pada 500–800+ siswa
CREATE INDEX IF NOT EXISTS idx_absensi_tanggal ON public.absensi (tanggal);
CREATE INDEX IF NOT EXISTS idx_siswa_kelas ON public.siswa (kelas);`;

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var payload = JSON.parse(e.postData.contents);
  var records = payload.records || [];

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['Tanggal', 'NISN', 'Nama', 'Kelas', 'Jenis Absen', 'Waktu Scan', 'Status']);
  }

  var rows = records.map(function(r) {
    return [r.tanggal, "'" + r.nisn, r.nama, r.kelas, r.jenis_absen, r.waktu_scan, r.status];
  });

  if (rows.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 7).setValues(rows);
  }

  return ContentService.createTextOutput(JSON.stringify({ ok: true, count: rows.length }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export function SettingsView({
  settings,
  onSaveSettings,
  onLogoChange,
  onDataReset,
}: SettingsViewProps) {
  const [namaSekolah, setNamaSekolah] = useState<string>(settings.namaSekolah);
  const [batasTerlambat, setBatasTerlambat] = useState<string>(
    settings.batasTerlambat
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    settings.soundEnabled
  );
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(
    settings.logoDataUrl
  );
  const [kioskPin, setKioskPin] = useState<string>(settings.kioskPin);
  const [isProcessingLogo, setIsProcessingLogo] = useState<boolean>(false);
  const [logoStatus, setLogoStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState<string>('');
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNamaSekolah(settings.namaSekolah);
    setBatasTerlambat(settings.batasTerlambat);
    setSoundEnabled(settings.soundEnabled);
    setLogoDataUrl(settings.logoDataUrl);
    setKioskPin(settings.kioskPin);
  }, [
    settings.namaSekolah,
    settings.batasTerlambat,
    settings.soundEnabled,
    settings.logoDataUrl,
    settings.kioskPin,
  ]);

  const [isTestingDb, setIsTestingDb] = useState<boolean>(false);
  const [dbTestResult, setDbTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [copiedKey, setCopiedKey] = useState<'sql' | 'script' | null>(null);
  const [resetNotice, setResetNotice] = useState<string>('');

  const diagnostics = getEnvDiagnostics();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await onSaveSettings({
      namaSekolah,
      batasTerlambat,
      soundEnabled,
      logoDataUrl,
      kioskPin,
    });
    setSavedNotice(
      res.cloudSynced
        ? 'Pengaturan & logo tersimpan ke perangkat dan Supabase.'
        : 'Pengaturan disimpan di perangkat.'
    );
    window.setTimeout(() => setSavedNotice(''), 3500);
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsProcessingLogo(true);
    setLogoStatus(null);
    try {
      const processedPng = await processSchoolLogoFile(file);
      setLogoDataUrl(processedPng);
      const syncRes = await onLogoChange(processedPng);
      setLogoStatus({
        type: 'success',
        message: syncRes.cloudSynced
          ? 'Logo sekolah aktif di header aplikasi, PDF & kartu (tersinkron ke Supabase).'
          : 'Logo sekolah aktif di header aplikasi, laporan PDF & kartu pelajar.',
      });
    } catch (err) {
      setLogoStatus({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal memproses file logo sekolah.',
      });
    } finally {
      setIsProcessingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    setLogoDataUrl(null);
    setLogoStatus(null);
    await onLogoChange(null);
    setLogoStatus({
      type: 'success',
      message: 'Logo sekolah dihapus dan dikembalikan ke ikon bawaan.',
    });
  };

  const handleTestSupabase = async () => {
    setIsTestingDb(true);
    setDbTestResult(null);
    const result = await testSupabaseConnection();
    setDbTestResult(result);
    setIsTestingDb(false);
  };

  const handleResetDemo = async () => {
    resetDemoData();
    await onDataReset();
    setResetNotice('Data simulasi lokal berhasil dikembalikan ke kondisi awal.');
    window.setTimeout(() => setResetNotice(''), 3500);
  };

  const handleCopy = async (key: 'sql' | 'script', content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore clipboard API failure in restricted iframes
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Column: General School Settings */}
      <div className="space-y-6 lg:col-span-6">
        <section className="glass-panel rounded-2xl p-5">
          <h2 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
            Konfigurasi Sekolah & Aturan Absensi
          </h2>
          <p className="mt-1 text-xs text-[#B59E88]">
            Pengaturan ini tersimpan di perangkat petugas dan langsung berlaku
            pada halaman Scanner QR serta cetakan kartu QR.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            {/* Upload Logo Sekolah untuk Space Logo Aplikasi & PDF */}
            <div className="rounded-xl border border-[#E5B869]/22 bg-[#18100B]/75 p-4">
              <span className="block text-xs font-semibold text-[#DEC9B0]">
                Logo Sekolah (Header Aplikasi, Laporan PDF & Kartu Pelajar)
              </span>
              <p className="mt-0.5 text-[11px] text-[#A8927D]">
                Format PNG/JPG/WebP/SVG otomatis dioptimalkan menjadi aset
                portabel agar tampil tajam & stabil setelah aplikasi di-deploy.
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-3.5">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#E5B869]/35 bg-[#FFFDF8] p-1.5 shadow-inner">
                  {logoDataUrl ? (
                    <img
                      src={logoDataUrl}
                      alt={`Pratinjau logo ${namaSekolah}`}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <QrCode
                      className="h-7 w-7 text-[#8F6526]"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoInputRef}
                    id="setting-upload-logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,image/*"
                    onChange={(e) => void handleLogoUpload(e)}
                    aria-label="Upload logo sekolah untuk aplikasi dan PDF"
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isProcessingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#E5B869]/35 bg-[#2B1C13] px-3.5 text-xs font-semibold text-[#FDECC8] transition-colors hover:bg-[#3A271B] disabled:opacity-60"
                  >
                    <ImagePlus
                      className="h-4 w-4 text-[#F2C97D]"
                      aria-hidden="true"
                    />
                    <span>
                      {isProcessingLogo
                        ? 'Memproses Logo...'
                        : logoDataUrl
                          ? 'Ganti Logo Sekolah'
                          : 'Upload Logo Sekolah'}
                    </span>
                  </button>

                  {logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveLogo()}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-red-400/28 bg-red-950/45 px-3 text-xs font-medium text-red-200 transition-colors hover:bg-red-950/75"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hapus</span>
                    </button>
                  )}
                </div>
              </div>

              {logoStatus && (
                <p
                  role="status"
                  className={`mt-2.5 text-xs font-medium ${
                    logoStatus.type === 'success'
                      ? 'text-emerald-400'
                      : 'text-red-300'
                  }`}
                >
                  {logoStatus.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="setting-nama-sekolah"
                className="block text-xs font-semibold text-[#DEC9B0]"
              >
                Nama Sekolah
              </label>
              <input
                id="setting-nama-sekolah"
                type="text"
                required
                value={namaSekolah}
                onChange={(e) => setNamaSekolah(e.target.value)}
                placeholder="Contoh: SMK Ma'arif 1 Sendang Agung"
                className="mt-1 min-h-[46px] w-full rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 px-3.5 text-sm text-[#FFF8EE] placeholder:text-[#8A735F] focus:border-[#E5B869] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="setting-batas-terlambat"
                className="block text-xs font-semibold text-[#DEC9B0]"
              >
                Jam Batas Terlambat (WIB)
              </label>
              <input
                id="setting-batas-terlambat"
                type="time"
                required
                value={batasTerlambat}
                onChange={(e) => setBatasTerlambat(e.target.value)}
                className="mt-1 min-h-[46px] w-full max-w-[200px] rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 px-3.5 font-mono text-sm text-[#FFF8EE] tabular-nums focus:border-[#E5B869] focus:outline-none"
              />
              <p className="mt-1 text-xs text-[#A8927D]">
                Scan Absen Masuk yang melewati jam ini akan otomatis berstatus{' '}
                <strong className="font-semibold text-[#F5C563]">
                  TERLAMBAT
                </strong>
                .
              </p>
            </div>

            <div>
              <label
                htmlFor="setting-kiosk-pin"
                className="block text-xs font-semibold text-[#DEC9B0]"
              >
                PIN Keluar Mode Kiosk (4–8 Angka)
              </label>
              <input
                id="setting-kiosk-pin"
                type="text"
                inputMode="numeric"
                pattern="\d{4,8}"
                maxLength={8}
                required
                value={kioskPin}
                onChange={(e) =>
                  setKioskPin(e.target.value.replace(/\D+/g, '').slice(0, 8))
                }
                placeholder="1234"
                className="mt-1 min-h-[46px] w-full max-w-[200px] rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 px-3.5 font-mono text-sm tracking-[0.2em] text-[#FFF8EE] tabular-nums focus:border-[#E5B869] focus:outline-none"
              />
              <p className="mt-1 text-xs text-[#A8927D]">
                Digunakan petugas saat membuka kembali menu admin dari layar
                Kiosk Siswa (default:{' '}
                <code className="font-mono text-[#F2C97D]">1234</code>).
              </p>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[#E5B869]/18 bg-[#18100B]/70 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-[#FFF5E6]">
                  Suara Beep Scanner
                </p>
                <p className="text-xs text-[#AE9680]">
                  Bunyi notifikasi singkat menggunakan Web Audio API saat QR
                  terbaca.
                </p>
              </div>
              <input
                id="setting-sound"
                type="checkbox"
                aria-label="Aktifkan suara beep scanner"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="h-5 w-5 rounded border-[#E5B869]/40 accent-[#E5B869]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                className="btn-gold inline-flex min-h-[46px] items-center gap-2 rounded-xl px-5 text-sm font-semibold transition-transform active:scale-[0.98]"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>Simpan Pengaturan</span>
              </button>

              {savedNotice && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-400"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {savedNotice}
                </span>
              )}
            </div>
          </form>
        </section>

        {/* Connection Diagnostics */}
        <section className="glass-panel rounded-2xl p-5">
          <h2 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
            Status Koneksi Integrasi
          </h2>
          <p className="mt-1 text-xs text-[#B59E88]">
            Kredensial dibaca aman dari environment variables Vite saat build
            Vercel.
          </p>

          <div className="mt-4 divide-y divide-[#E5B869]/14">
            <div className="py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Database
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#F2C97D]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#FFF8EE]">
                      Database Supabase
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[#B59E88]">
                      {diagnostics.maskedSupabaseUrl}
                    </p>
                  </div>
                </div>

                {diagnostics.supabaseConfigured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 whitespace-nowrap">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Terkonfigurasi
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F5C563] whitespace-nowrap">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    Mode Simulasi
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isTestingDb}
                  onClick={() => void handleTestSupabase()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5B869]/24 bg-[#261810] px-3.5 text-xs font-semibold text-[#F2E2CC] hover:bg-[#352217] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 text-[#F2C97D] ${
                      isTestingDb ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  />
                  <span>Uji Koneksi Supabase</span>
                </button>

                {!isSupabaseConfigured && (
                  <button
                    type="button"
                    onClick={() => void handleResetDemo()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5B869]/24 bg-[#261810] px-3.5 text-xs font-semibold text-[#F2E2CC] hover:bg-[#352217]"
                  >
                    <RotateCcw
                      className="h-3.5 w-3.5 text-[#F2C97D]"
                      aria-hidden="true"
                    />
                    <span>Reset Data Simulasi</span>
                  </button>
                )}
              </div>

              {dbTestResult && (
                <p
                  role="status"
                  className={`mt-2.5 text-xs font-medium ${
                    dbTestResult.ok ? 'text-emerald-400' : 'text-[#F5C563]'
                  }`}
                >
                  {dbTestResult.message}
                </p>
              )}

              {resetNotice && (
                <p
                  role="status"
                  className="mt-2.5 text-xs font-medium text-emerald-400"
                >
                  {resetNotice}
                </p>
              )}
            </div>

            <div className="py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <FileSpreadsheet
                    className="mt-0.5 h-5 w-5 shrink-0 text-[#F2C97D]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#FFF8EE]">
                      Google Sheets Webhook (Batch Sync)
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[#B59E88]">
                      {diagnostics.maskedWebhookUrl}
                    </p>
                  </div>
                </div>

                {diagnostics.sheetsWebhookConfigured ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 whitespace-nowrap">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Tersedia
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#F5C563] whitespace-nowrap">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    Belum Diatur
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Right Column: Production Setup Reference (SQL & Apps Script) */}
      <div className="space-y-6 lg:col-span-6">
        <section className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-wide text-[#FFF7EA]">
                Skema SQL Supabase (Acuan Produksi)
              </h2>
              <p className="mt-0.5 text-xs text-[#B59E88]">
                Jalankan di SQL Editor Supabase untuk membuat tabel{' '}
                <code className="font-mono text-[#F2C97D]">siswa</code> dan{' '}
                <code className="font-mono text-[#F2C97D]">absensi</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy('sql', SUPABASE_SQL_SCHEMA)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5B869]/24 bg-[#261810] px-3 text-xs font-semibold text-[#F2E2CC] hover:bg-[#352217] whitespace-nowrap"
            >
              {copiedKey === 'sql' ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>Disalin</span>
                </>
              ) : (
                <>
                  <Copy
                    className="h-3.5 w-3.5 text-[#F2C97D]"
                    aria-hidden="true"
                  />
                  <span>Salin SQL</span>
                </>
              )}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-xl border border-[#E5B869]/16 bg-[#100906] p-4 font-mono text-xs leading-relaxed text-[#EFE0CE]">
            <code>{SUPABASE_SQL_SCHEMA}</code>
          </pre>
        </section>

        <section className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-wide text-[#FFF7EA]">
                Google Apps Script Webhook (Batch Sync)
              </h2>
              <p className="mt-0.5 text-xs text-[#B59E88]">
                Deploy sebagai Web App (Execute as: Me, Access: Anyone) lalu
                simpan URL-nya di{' '}
                <code className="font-mono text-[#F2C97D]">
                  VITE_SHEETS_WEBHOOK_URL
                </code>
                .
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy('script', APPS_SCRIPT_SNIPPET)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5B869]/24 bg-[#261810] px-3 text-xs font-semibold text-[#F2E2CC] hover:bg-[#352217] whitespace-nowrap"
            >
              {copiedKey === 'script' ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span>Disalin</span>
                </>
              ) : (
                <>
                  <Copy
                    className="h-3.5 w-3.5 text-[#F2C97D]"
                    aria-hidden="true"
                  />
                  <span>Salin Script</span>
                </>
              )}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-xl border border-[#E5B869]/16 bg-[#100906] p-4 font-mono text-xs leading-relaxed text-[#EFE0CE]">
            <code>{APPS_SCRIPT_SNIPPET}</code>
          </pre>
        </section>
      </div>
    </div>
  );
}
