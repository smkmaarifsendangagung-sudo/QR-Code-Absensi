import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  Info,
  Keyboard,
  Lock,
  QrCode,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AppSettings,
  JenisAbsen,
  ScanFeedback,
} from '../types/attendance';
import { recordAttendanceScan } from '../lib/attendanceService';
import {
  formatTimeDisplay,
  getDefaultJenisAbsen,
  SCAN_COOLDOWN_MS,
} from '../utils/attendanceLogic';
import { playScanBeep } from '../utils/audioFeedback';
import {
  extractNisnFromQrPayload,
  isPrintableScannerChar,
  shouldIgnoreGlobalKeyTarget,
} from '../utils/scannerPayload';

interface ScannerViewProps {
  settings: AppSettings;
  onToggleSound: () => void;
  onAttendanceRecorded: () => void;
  onEnterKioskMode: (mode: JenisAbsen) => void;
}

const QR_READER_ELEMENT_ID = 'absenqr-camera-viewport';

export function ScannerView({
  settings,
  onToggleSound,
  onAttendanceRecorded,
  onEnterKioskMode,
}: ScannerViewProps) {
  const [jenisAbsen, setJenisAbsen] = useState<JenisAbsen>(() =>
    getDefaultJenisAbsen()
  );
  const [cameraState, setCameraState] = useState<
    'idle' | 'starting' | 'active' | 'error'
  >('idle');
  const [cameraError, setCameraError] = useState<string>('');
  const [manualNisn, setManualNisn] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [cooldownLeftMs, setCooldownLeftMs] = useState<number>(0);
  const [latestFeedback, setLatestFeedback] = useState<ScanFeedback | null>(
    null
  );
  const [recentScans, setRecentScans] = useState<ScanFeedback[]>([]);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const cooldownUntilRef = useRef<number>(0);
  const isProcessingRef = useRef<boolean>(false);
  const jenisAbsenRef = useRef<JenisAbsen>(jenisAbsen);
  const settingsRef = useRef<AppSettings>(settings);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const globalKeyBufferRef = useRef<string>('');
  const globalKeyLastAtRef = useRef<number>(0);

  useEffect(() => {
    jenisAbsenRef.current = jenisAbsen;
  }, [jenisAbsen]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (cooldownLeftMs <= 0) return;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, cooldownUntilRef.current - Date.now());
      setCooldownLeftMs(remaining);
      if (remaining === 0) {
        window.clearInterval(timer);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [cooldownLeftMs]);

  const stopCameraSafely = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) {
      setCameraState('idle');
      return;
    }
    scannerRef.current = null;
    try {
      const state = instance.getState();
      if (state === 2 || state === 3) {
        await instance.stop();
      }
    } catch {
      // Ignore already-stopped errors during unmount or rapid tab switches
    }
    try {
      instance.clear();
    } catch {
      // Ignore DOM clear errors when node is already detached
    }
    setCameraState('idle');
  }, []);

  useEffect(() => {
    return () => {
      void stopCameraSafely();
    };
  }, [stopCameraSafely]);

  const processNisnScan = useCallback(
    async (rawNisn: string, source: 'camera' | 'manual') => {
      const cleaned = extractNisnFromQrPayload(rawNisn);
      if (!cleaned) {
        setLatestFeedback({
          id: `err-${Date.now()}`,
          type: 'error',
          title: 'NISN Belum Diisi',
          message: 'Masukkan nomor NISN siswa terlebih dahulu.',
        });
        return;
      }

      const now = Date.now();
      if (source === 'camera') {
        if (isProcessingRef.current || now < cooldownUntilRef.current) {
          return;
        }
        cooldownUntilRef.current = now + SCAN_COOLDOWN_MS;
        setCooldownLeftMs(SCAN_COOLDOWN_MS);
      } else if (isProcessingRef.current) {
        return;
      }

      isProcessingRef.current = true;
      setIsSubmitting(true);

      const activeMode = jenisAbsenRef.current;
      const activeSettings = settingsRef.current;

      try {
        const result = await recordAttendanceScan({
          nisn: cleaned,
          jenisAbsen: activeMode,
          batasTerlambat: activeSettings.batasTerlambat,
        });

        let feedback: ScanFeedback;

        if (result.outcome === 'success') {
          if (activeSettings.soundEnabled) playScanBeep('success');
          feedback = {
            id: result.record.id,
            type: 'success',
            title:
              result.record.status === 'TERLAMBAT'
                ? 'Absensi Tercatat (Terlambat)'
                : 'Absensi Berhasil Tercatat',
            message: `${result.siswa.nama} (${result.siswa.kelas}) berhasil absen ${
              activeMode === 'MASUK' ? 'Masuk' : 'Pulang'
            }.`,
            siswa: result.siswa,
            waktu: formatTimeDisplay(result.record.waktu_scan),
            jenisAbsen: result.record.jenis_absen,
            status: result.record.status,
          };
          onAttendanceRecorded();
        } else if (result.outcome === 'duplicate') {
          if (activeSettings.soundEnabled) playScanBeep('duplicate');
          feedback = {
            id: `dup-${Date.now()}`,
            type: 'duplicate',
            title: 'Sudah Melakukan Absensi',
            message: result.message,
            siswa: result.siswa,
            waktu: formatTimeDisplay(new Date()),
            jenisAbsen: activeMode,
          };
        } else {
          if (activeSettings.soundEnabled) playScanBeep('error');
          feedback = {
            id: `nf-${Date.now()}`,
            type: 'error',
            title: 'Siswa Tidak Ditemukan',
            message: result.message,
            waktu: formatTimeDisplay(new Date()),
          };
        }

        setLatestFeedback(feedback);
        setRecentScans((prev) => [feedback, ...prev].slice(0, 8));
      } catch (err) {
        if (activeSettings.soundEnabled) playScanBeep('error');
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memproses absensi. Periksa koneksi internet Anda.';
        const errFeedback: ScanFeedback = {
          id: `net-${Date.now()}`,
          type: 'error',
          title: 'Gangguan Koneksi',
          message: msg,
          waktu: formatTimeDisplay(new Date()),
        };
        setLatestFeedback(errFeedback);
      } finally {
        isProcessingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [onAttendanceRecorded]
  );

  const startCamera = useCallback(async () => {
    setCameraError('');
    setCameraState('starting');

    await stopCameraSafely();
    setCameraState('starting');

    try {
      const html5QrCode = new Html5Qrcode(QR_READER_ELEMENT_ID, {
        verbose: false,
      });
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
            const size = Math.max(180, Math.min(260, Math.floor(minEdge * 0.72)));
            return { width: size, height: size };
          },
          aspectRatio: 1.333334,
        },
        (decodedText: string) => {
          void processNisnScan(decodedText, 'camera');
        },
        () => {
          // Per-frame scan misses are normal.
        }
      );

      setCameraState('active');
    } catch (err) {
      await stopCameraSafely();
      const rawMsg = err instanceof Error ? err.message : String(err);
      let friendlyMsg =
        'Kamera tidak dapat diakses. Pastikan izin kamera telah diberikan atau gunakan input NISN manual di bawah.';
      if (
        rawMsg.toLowerCase().includes('permission') ||
        rawMsg.toLowerCase().includes('notallowed')
      ) {
        friendlyMsg =
          'Izin kamera ditolak oleh browser. Aktifkan izin kamera pada pengaturan browser atau gunakan input NISN manual.';
      } else if (
        rawMsg.toLowerCase().includes('notfound') ||
        rawMsg.toLowerCase().includes('no camera')
      ) {
        friendlyMsg =
          'Perangkat kamera tidak terdeteksi. Anda tetap dapat mencatat kehadiran menggunakan kolom input NISN manual di bawah.';
      }
      setCameraError(friendlyMsg);
      setCameraState('error');
    }
  }, [processNisnScan, stopCameraSafely]);

  // Global Hardware USB / Wireless 2D QR Scanner Listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        shouldIgnoreGlobalKeyTarget(
          target?.tagName,
          Boolean(target?.isContentEditable)
        )
      ) {
        return;
      }

      const now = Date.now();
      if (now - globalKeyLastAtRef.current > 400) {
        globalKeyBufferRef.current = '';
      }
      globalKeyLastAtRef.current = now;

      if (e.key === 'Enter') {
        const buffered = globalKeyBufferRef.current;
        globalKeyBufferRef.current = '';
        if (buffered.trim().length >= 4) {
          e.preventDefault();
          void processNisnScan(buffered, 'manual');
        }
        return;
      }

      if (isPrintableScannerChar(e.key)) {
        globalKeyBufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [processNisnScan]);

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const value = manualNisn;
    await processNisnScan(value, 'manual');
    setManualNisn('');
    manualInputRef.current?.focus();
  };

  const cooldownSeconds = (cooldownLeftMs / 1000).toFixed(1);
  const cooldownPercent = Math.min(
    100,
    Math.round((cooldownLeftMs / SCAN_COOLDOWN_MS) * 100)
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Left/Primary Column: Mode Switch, QR Camera, Manual Fallback */}
      <div className="space-y-5 lg:col-span-7">
        {/* Scan Mode & Threshold Control Bar */}
        <section
          aria-label="Pengaturan mode absensi"
          className="glass-panel rounded-2xl p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
                Mode Pemindaian
              </h2>
              <p className="mt-0.5 text-xs text-[#B59E88] sm:text-sm">
                Batas masuk:{' '}
                <span className="font-mono font-medium text-[#F2C97D] tabular-nums">
                  {settings.batasTerlambat} WIB
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void stopCameraSafely();
                  onEnterKioskMode(jenisAbsen);
                }}
                aria-label="Aktifkan Mode Kiosk Siswa (Kunci Menu Aplikasi)"
                className="btn-gold inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-transform active:scale-[0.98] sm:text-sm whitespace-nowrap shrink-0"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>Mode Kiosk Siswa</span>
              </button>

              <button
                type="button"
                onClick={onToggleSound}
                aria-label={
                  settings.soundEnabled
                    ? 'Matikan suara beep scanner'
                    : 'Aktifkan suara beep scanner'
                }
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E5B869]/24 bg-[#261810]/85 px-3 py-2 text-xs font-medium text-[#F2E2CC] transition-colors hover:bg-[#362318] sm:text-sm whitespace-nowrap shrink-0"
              >
                {settings.soundEnabled ? (
                  <>
                    <Volume2
                      className="h-4 w-4 text-[#F2C97D]"
                      aria-hidden="true"
                    />
                    <span>Suara Aktif</span>
                  </>
                ) : (
                  <>
                    <VolumeX
                      className="h-4 w-4 text-[#9B8570]"
                      aria-hidden="true"
                    />
                    <span>Suara Mati</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div
            role="group"
            aria-label="Pilih jenis absen"
            className="mt-3.5 grid grid-cols-2 gap-2 rounded-xl border border-[#E5B869]/15 bg-[#150D08]/85 p-1.5"
          >
            {(['MASUK', 'PULANG'] as const).map((mode) => {
              const active = jenisAbsen === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setJenisAbsen(mode)}
                  aria-pressed={active}
                  className={`relative min-h-[48px] rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'text-[#1A1008]'
                      : 'text-[#C6B19B] hover:text-[#FFF7EA]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="scanner-mode-active"
                      transition={{
                        type: 'spring',
                        stiffness: 400,
                        damping: 32,
                      }}
                      className="btn-gold absolute inset-0 rounded-lg"
                    />
                  )}
                  <span className="relative z-10">
                    {mode === 'MASUK' ? 'Absen Masuk' : 'Absen Pulang'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* QR Camera Viewport Card */}
        <section
          aria-label="Kamera pemindai QR Code"
          className="glass-panel overflow-hidden rounded-2xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#E5B869]/14 px-4 py-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <QrCode
                className="h-5 w-5 shrink-0 text-[#F2C97D]"
                aria-hidden="true"
              />
              <span className="truncate text-sm font-semibold text-[#FFF7EA]">
                Kamera QR (Belakang)
              </span>
            </div>

            {cameraState === 'active' ? (
              <button
                type="button"
                onClick={() => void stopCameraSafely()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-red-400/35 bg-red-950/60 px-3.5 py-2 text-xs font-semibold text-red-200 transition-colors hover:bg-red-950/90 sm:text-sm whitespace-nowrap shrink-0"
              >
                <CameraOff className="h-4 w-4" aria-hidden="true" />
                <span>Hentikan Kamera</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                disabled={cameraState === 'starting'}
                className="btn-gold inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-transform active:scale-[0.98] disabled:opacity-60 sm:text-sm whitespace-nowrap shrink-0"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>
                  {cameraState === 'starting'
                    ? 'Membuka...'
                    : 'Aktifkan Kamera'}
                </span>
              </button>
            )}
          </div>

          <div className="relative bg-[#100906] p-4 sm:p-5">
            <div
              id={QR_READER_ELEMENT_ID}
              className={`mx-auto w-full max-w-md overflow-hidden rounded-xl bg-black ${
                cameraState === 'active' ? 'min-h-[280px]' : 'hidden'
              }`}
            />

            {cameraState !== 'active' && (
              <div className="flex min-h-[235px] flex-col items-center justify-center rounded-xl border border-[#E5B869]/20 bg-gradient-to-b from-[#23150E]/80 to-[#140C08]/95 px-5 py-8 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E5B869]/30 bg-[#E5B869]/12 text-[#F2C97D] shadow-[0_0_24px_rgba(229,184,105,0.18)]">
                  <Camera className="h-7 w-7" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-[#FFF7EA]">
                  {cameraState === 'starting'
                    ? 'Menyiapkan Kamera Belakang...'
                    : 'Kamera Pemindai Siap Diaktifkan'}
                </h3>
                <p className="mt-1.5 max-w-sm text-sm text-[#C1AB95]">
                  Arahkan kartu QR siswa ke layar untuk mencatat absensi{' '}
                  {jenisAbsen === 'MASUK' ? 'Masuk' : 'Pulang'} secara otomatis
                  dengan jeda anti-dobel 2,5 detik.
                </p>
                {cameraError && (
                  <div
                    role="alert"
                    className="mt-4 max-w-md rounded-xl border border-[#E5B869]/40 bg-[#3B2512]/80 px-4 py-3 text-left text-sm text-[#FDECC8]"
                  >
                    {cameraError}
                  </div>
                )}
              </div>
            )}

            {cooldownLeftMs > 0 && (
              <div
                aria-live="polite"
                className="mt-3 rounded-xl border border-[#E5B869]/35 bg-[#291A10]/90 px-4 py-3 text-[#FFF5E2]"
              >
                <div className="flex items-center justify-between text-xs font-medium text-[#F5D084]">
                  <span>Jeda anti-dobel scan aktif</span>
                  <span className="font-mono tabular-nums">
                    {cooldownSeconds} dtk
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#130B07]">
                  <div
                    className="h-full bg-gradient-to-r from-[#C8902D] to-[#F7D794] transition-all duration-100"
                    style={{ width: `${cooldownPercent}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Manual NISN Fallback Form */}
          <form
            onSubmit={handleManualSubmit}
            className="border-t border-[#E5B869]/15 bg-[#1B110C]/80 p-4 sm:p-5"
          >
            <label
              htmlFor="manual-nisn-input"
              className="flex items-center gap-2 text-sm font-semibold text-[#FFF5E6]"
            >
              <Keyboard
                className="h-4 w-4 text-[#F2C97D]"
                aria-hidden="true"
              />
              <span>Input NISN Manual (Cadangan / Scanner USB)</span>
            </label>
            <p className="mt-1 text-xs text-[#AE9781]">
              Gunakan kolom ini jika kartu QR rusak, lecek, atau kamera sedang
              tidak digunakan.
            </p>
            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
              <input
                ref={manualInputRef}
                id="manual-nisn-input"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={manualNisn}
                onChange={(e) => setManualNisn(e.target.value)}
                placeholder="Contoh: 0071234501"
                className="min-h-[48px] flex-1 rounded-xl border border-[#E5B869]/25 bg-[#130B07]/90 px-4 font-mono text-base text-[#FFF8EE] placeholder:font-sans placeholder:text-[#8E7763] focus:border-[#E5B869] focus:outline-none focus:ring-2 focus:ring-[#E5B869]/20"
              />
              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-gold min-h-[48px] rounded-xl px-6 py-2.5 text-sm font-semibold transition-transform active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {isSubmitting ? 'Menyimpan...' : 'Catat Absensi'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Right Column: Immediate Scan Result Card & Recent Session Feed */}
      <div className="space-y-5 lg:col-span-5">
        <section
          aria-label="Hasil pemindaian terakhir"
          aria-live="polite"
          className="glass-panel rounded-2xl p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
              Hasil Scan Terakhir
            </h2>
            <span className="text-xs text-[#B59E88]">Langsung ke Database</span>
          </div>

          {!latestFeedback ? (
            <div className="mt-4 rounded-xl border border-dashed border-[#E5B869]/22 bg-[#160E09]/65 px-4 py-8 text-center">
              <Clock
                className="mx-auto h-7 w-7 text-[#C89C52]"
                aria-hidden="true"
              />
              <p className="mt-2.5 text-sm font-medium text-[#F5E6D3]">
                Menunggu pemindaian siswa
              </p>
              <p className="mt-1 text-xs text-[#A8927D]">
                Pindai QR Code siswa atau masukkan NISN untuk melihat detail
                kehadiran secara instan.
              </p>
            </div>
          ) : (
            <div
              className={`mt-4 rounded-xl border p-4 ${
                latestFeedback.type === 'success'
                  ? latestFeedback.status === 'TERLAMBAT'
                    ? 'border-[#E5B869]/45 bg-[#3A2611]/70'
                    : 'border-emerald-400/35 bg-emerald-950/50'
                  : latestFeedback.type === 'duplicate'
                    ? 'border-sky-400/35 bg-sky-950/50'
                    : 'border-red-400/35 bg-red-950/55'
              }`}
            >
              <div className="flex items-start gap-3">
                {latestFeedback.type === 'success' ? (
                  <CheckCircle2
                    className={`mt-0.5 h-5 w-5 shrink-0 ${
                      latestFeedback.status === 'TERLAMBAT'
                        ? 'text-[#F5C563]'
                        : 'text-emerald-400'
                    }`}
                    aria-hidden="true"
                  />
                ) : latestFeedback.type === 'duplicate' ? (
                  <Info
                    className="mt-0.5 h-5 w-5 shrink-0 text-sky-300"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className="mt-0.5 h-5 w-5 shrink-0 text-red-300"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm font-semibold ${
                      latestFeedback.type === 'success'
                        ? latestFeedback.status === 'TERLAMBAT'
                          ? 'text-[#FDE7B6]'
                          : 'text-emerald-200'
                        : latestFeedback.type === 'duplicate'
                          ? 'text-sky-200'
                          : 'text-red-200'
                    }`}
                  >
                    {latestFeedback.title}
                  </p>
                  <p className="mt-1 text-sm text-[#EFE1CF]">
                    {latestFeedback.message}
                  </p>
                </div>
              </div>

              {latestFeedback.siswa && (
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-[#E5B869]/18 pt-3.5 text-sm">
                  <div className="col-span-2">
                    <dt className="text-xs text-[#B59E88]">Nama Siswa</dt>
                    <dd className="font-semibold text-[#FFF8EE]">
                      {latestFeedback.siswa.nama}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#B59E88]">Kelas</dt>
                    <dd className="font-medium text-[#EBD9C5]">
                      {latestFeedback.siswa.kelas}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#B59E88]">NISN</dt>
                    <dd className="font-mono text-[#F2C97D] tabular-nums">
                      {latestFeedback.siswa.nisn}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#B59E88]">Waktu Scan</dt>
                    <dd className="font-mono font-medium text-[#EFE1CF] tabular-nums">
                      {latestFeedback.waktu ?? '--:--:--'} WIB
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#B59E88]">Status</dt>
                    <dd
                      className={`font-semibold ${
                        latestFeedback.type === 'duplicate'
                          ? 'text-sky-300'
                          : latestFeedback.status === 'TERLAMBAT'
                            ? 'text-[#F5C563]'
                            : 'text-emerald-400'
                      }`}
                    >
                      {latestFeedback.type === 'duplicate'
                        ? 'Sudah Tercatat'
                        : latestFeedback.status ?? '-'}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          )}
        </section>

        <section
          aria-label="Riwayat scan sesi ini"
          className="glass-panel rounded-2xl p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-wide text-[#FFF7EA]">
              Aktivitas Sesi Ini
            </h2>
            <span className="font-mono text-xs text-[#E8BF73] tabular-nums">
              {recentScans.length} catatan
            </span>
          </div>

          {recentScans.length === 0 ? (
            <p className="mt-3 text-xs text-[#A8927D]">
              Belum ada pemindaian pada sesi ini. Ringkasan lengkap dan Batch
              Sync ke Google Sheets tersedia di halaman Dashboard.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#E5B869]/12">
              {recentScans.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#FFF8EE]">
                      {item.siswa ? item.siswa.nama : item.title}
                    </p>
                    <p className="mt-0.5 text-xs text-[#B59E88]">
                      {item.siswa ? (
                        <>
                          <span>{item.siswa.kelas}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{item.jenisAbsen ?? '-'}</span>
                        </>
                      ) : (
                        item.message
                      )}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`text-xs font-semibold ${
                        item.type === 'success'
                          ? item.status === 'TERLAMBAT'
                            ? 'text-[#F5C563]'
                            : 'text-emerald-400'
                          : item.type === 'duplicate'
                            ? 'text-sky-300'
                            : 'text-red-300'
                      }`}
                    >
                      {item.type === 'duplicate'
                        ? 'Duplikat'
                        : item.status ?? 'Gagal'}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-[#B59E88] tabular-nums">
                      {item.waktu ?? ''}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
