import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Info,
  Lock,
  QrCode,
  ScanBarcode,
  ShieldCheck,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  JenisAbsen,
  ScanFeedback,
} from '../types/attendance';
import { recordAttendanceScan } from '../lib/attendanceService';
import {
  formatDateIndonesian,
  formatTimeDisplay,
  getLocalDateString,
  SCAN_COOLDOWN_MS,
} from '../utils/attendanceLogic';
import { playScanBeep } from '../utils/audioFeedback';
import { getStudentInitials } from '../utils/qrExportHelpers';
import {
  extractNisnFromQrPayload,
  isPrintableScannerChar,
  KIOSK_RESULT_AUTO_CLEAR_MS,
  shouldIgnoreGlobalKeyTarget,
  verifyKioskPin,
} from '../utils/scannerPayload';

interface KioskScannerViewProps {
  settings: AppSettings;
  jenisAbsen: JenisAbsen;
  onToggleSound: () => void;
  onAttendanceRecorded: () => void;
  onUnlockKiosk: () => void;
}

const KIOSK_CAMERA_ID = 'absenqr-kiosk-camera-viewport';

export function KioskScannerView({
  settings,
  jenisAbsen,
  onToggleSound,
  onAttendanceRecorded,
  onUnlockKiosk,
}: KioskScannerViewProps) {
  const [clockText, setClockText] = useState<string>(() =>
    formatTimeDisplay(new Date())
  );
  const [usbInput, setUsbInput] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [latestFeedback, setLatestFeedback] = useState<ScanFeedback | null>(
    null
  );

  const [cameraState, setCameraState] = useState<
    'idle' | 'starting' | 'active' | 'error'
  >('idle');
  const [cameraError, setCameraError] = useState<string>('');

  const [unlockModalOpen, setUnlockModalOpen] = useState<boolean>(false);
  const [pinInput, setPinInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const usbInputRef = useRef<HTMLInputElement | null>(null);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const isProcessingRef = useRef<boolean>(false);
  const cameraCooldownUntilRef = useRef<number>(0);
  const clearResultTimerRef = useRef<number | null>(null);
  const globalKeyBufferRef = useRef<string>('');
  const globalKeyLastAtRef = useRef<number>(0);
  const settingsRef = useRef<AppSettings>(settings);
  const jenisAbsenRef = useRef<JenisAbsen>(jenisAbsen);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    jenisAbsenRef.current = jenisAbsen;
  }, [jenisAbsen]);

  // Live WIB digital clock
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(formatTimeDisplay(new Date()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-focus USB scanner field when PIN modal is closed
  useEffect(() => {
    if (!unlockModalOpen) {
      usbInputRef.current?.focus();
    } else {
      window.setTimeout(() => pinInputRef.current?.focus(), 60);
    }
  }, [unlockModalOpen]);

  const scheduleFeedbackClear = useCallback(() => {
    if (clearResultTimerRef.current !== null) {
      window.clearTimeout(clearResultTimerRef.current);
    }
    clearResultTimerRef.current = window.setTimeout(() => {
      setLatestFeedback(null);
      clearResultTimerRef.current = null;
    }, KIOSK_RESULT_AUTO_CLEAR_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (clearResultTimerRef.current !== null) {
        window.clearTimeout(clearResultTimerRef.current);
      }
    };
  }, []);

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
      // Ignore already-stopped errors
    }
    try {
      instance.clear();
    } catch {
      // Ignore clear errors
    }
    setCameraState('idle');
  }, []);

  useEffect(() => {
    return () => {
      void stopCameraSafely();
    };
  }, [stopCameraSafely]);

  const handleScanPayload = useCallback(
    async (rawPayload: string, source: 'camera' | 'usb') => {
      const cleanNisn = extractNisnFromQrPayload(rawPayload);
      if (!cleanNisn) return;

      const now = Date.now();
      if (source === 'camera') {
        if (isProcessingRef.current || now < cameraCooldownUntilRef.current) {
          return;
        }
        cameraCooldownUntilRef.current = now + SCAN_COOLDOWN_MS;
      } else if (isProcessingRef.current) {
        return;
      }

      isProcessingRef.current = true;
      setIsSubmitting(true);

      const activeSettings = settingsRef.current;
      const activeMode = jenisAbsenRef.current;

      try {
        const result = await recordAttendanceScan({
          nisn: cleanNisn,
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
                ? 'HADIR (TERLAMBAT)'
                : 'ABSEN HADIR BERHASIL',
            message: `Selamat ${
              activeMode === 'MASUK' ? 'pagi' : 'jalan'
            }, ${result.siswa.nama}. Kehadiran Anda telah tercatat otomatis.`,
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
            title: 'SUDAH MELAKUKAN ABSENSI',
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
            title: 'KARTU TIDAK TERDAFTAR',
            message: `NISN "${cleanNisn}" belum terdaftar. Silakan hubungi petugas piket.`,
            waktu: formatTimeDisplay(new Date()),
          };
        }

        setLatestFeedback(feedback);
        scheduleFeedbackClear();
      } catch (err) {
        if (activeSettings.soundEnabled) playScanBeep('error');
        setLatestFeedback({
          id: `err-${Date.now()}`,
          type: 'error',
          title: 'GANGGUAN JARINGAN',
          message:
            err instanceof Error
              ? err.message
              : 'Gagal menyimpan absensi. Coba tempelkan kartu lagi.',
          waktu: formatTimeDisplay(new Date()),
        });
        scheduleFeedbackClear();
      } finally {
        isProcessingRef.current = false;
        setIsSubmitting(false);
        if (!unlockModalOpen) {
          usbInputRef.current?.focus();
        }
      }
    },
    [onAttendanceRecorded, scheduleFeedbackClear, unlockModalOpen]
  );

  // Global Hardware USB / Wireless 2D QR Scanner Listener (works even if focus is outside the input)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (unlockModalOpen) return;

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
          void handleScanPayload(buffered, 'usb');
        }
        return;
      }

      if (isPrintableScannerChar(e.key)) {
        globalKeyBufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [handleScanPayload, unlockModalOpen]);

  const startCamera = useCallback(async () => {
    setCameraError('');
    setCameraState('starting');
    await stopCameraSafely();
    setCameraState('starting');

    try {
      const html5QrCode = new Html5Qrcode(KIOSK_CAMERA_ID, { verbose: false });
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: (w: number, h: number) => {
            const size = Math.max(170, Math.min(240, Math.floor(Math.min(w, h) * 0.72)));
            return { width: size, height: size };
          },
          aspectRatio: 1.333334,
        },
        (decodedText: string) => {
          void handleScanPayload(decodedText, 'camera');
        },
        () => {
          // Normal per-frame scan miss
        }
      );
      setCameraState('active');
    } catch (err) {
      await stopCameraSafely();
      const raw = err instanceof Error ? err.message : String(err);
      setCameraError(
        raw.toLowerCase().includes('notfound') ||
          raw.toLowerCase().includes('no camera')
          ? 'Kamera laptop tidak terdeteksi. Gunakan alat QR Scanner USB yang terhubung ke laptop.'
          : 'Kamera tidak dapat diakses. Gunakan alat QR Scanner USB atau periksa izin kamera.'
      );
      setCameraState('error');
    }
  }, [handleScanPayload, stopCameraSafely]);

  const handleUsbFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = usbInput;
    setUsbInput('');
    await handleScanPayload(raw, 'usb');
  };

  const handlePinSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (verifyKioskPin(pinInput, settings.kioskPin)) {
      setPinError('');
      setPinInput('');
      setUnlockModalOpen(false);
      void stopCameraSafely();
      onUnlockKiosk();
    } else {
      setPinError('PIN petugas salah. Silakan coba lagi.');
      setPinInput('');
      pinInputRef.current?.focus();
    }
  };

  const todayLabel = formatDateIndonesian(getLocalDateString());

  return (
    <div className="choco-canvas flex min-h-screen flex-col text-[#FAF5EE]">
      {/* Minimal Locked Header (Zero Admin Menus / Zero Data Tables) */}
      <header className="border-b border-[#E5B869]/18 bg-[#18100B]/88 px-4 py-3 backdrop-blur-xl sm:px-8">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            {settings.logoDataUrl ? (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E5B869]/45 bg-[#FFFDF8] p-1 shadow-[0_4px_14px_rgba(229,184,105,0.2)]">
                <img
                  src={settings.logoDataUrl}
                  alt={`Logo ${settings.namaSekolah}`}
                  className="h-full w-full object-contain"
                />
              </div>
            ) : (
              <div className="btn-gold flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                <QrCode className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-wide text-[#FFF8EE] sm:text-base">
                {settings.namaSekolah}
              </h1>
              <p className="flex items-center gap-1.5 text-[11px] text-[#BFA891]">
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0 text-[#F2C97D]"
                  aria-hidden="true"
                />
                <span className="truncate">
                  Terminal Absensi Mandiri (Menu Terkunci)
                </span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <div className="hidden text-right sm:block">
              <p className="font-mono text-base font-bold text-[#F3CA7F] tabular-nums">
                {clockText} WIB
              </p>
              <p className="text-[11px] text-[#B59E88]">{todayLabel}</p>
            </div>

            <button
              type="button"
              onClick={onToggleSound}
              aria-label={
                settings.soundEnabled
                  ? 'Matikan suara beep terminal'
                  : 'Aktifkan suara beep terminal'
              }
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E5B869]/24 bg-[#261810] text-[#F2C97D] transition-colors hover:bg-[#352217]"
            >
              {settings.soundEnabled ? (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4 text-[#9B8570]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setPinError('');
                setPinInput('');
                setUnlockModalOpen(true);
              }}
              aria-label="Buka Menu Admin (Perlu PIN)"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E5B869]/28 bg-[#241710] px-3 text-xs font-semibold text-[#EAD8C4] transition-colors hover:bg-[#342117] whitespace-nowrap"
            >
              <Lock className="h-3.5 w-3.5 text-[#F2C97D]" aria-hidden="true" />
              <span>Menu Admin</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Single-Purpose Student Check-in Stage */}
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-5 px-4 py-6 sm:px-6">
        {/* Active Session Status Bar */}
        <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
            <span className="text-sm font-semibold text-[#FFF7EA]">
              {jenisAbsen === 'MASUK'
                ? 'Sesi Aktif: Absen Masuk'
                : 'Sesi Aktif: Absen Pulang'}
            </span>
            {jenisAbsen === 'MASUK' && (
              <span className="text-xs text-[#C8B29A]">
                · Batas tepat waktu {settings.batasTerlambat} WIB
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {cameraState === 'active' ? (
              <button
                type="button"
                onClick={() => void stopCameraSafely()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-400/35 bg-red-950/55 px-3 text-xs font-semibold text-red-200 hover:bg-red-950/85"
              >
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Matikan Kamera</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={cameraState === 'starting'}
                onClick={() => void startCamera()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5B869]/30 bg-[#2B1C13] px-3 text-xs font-semibold text-[#F6E6CE] hover:bg-[#3A271B] disabled:opacity-60"
              >
                <Camera className="h-3.5 w-3.5 text-[#F2C97D]" aria-hidden="true" />
                <span>
                  {cameraState === 'starting'
                    ? 'Membuka Kamera...'
                    : 'Kamera Laptop (Opsional)'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Instant Student Confirmation Card OR Ready-to-Scan Hardware Prompt */}
        <AnimatePresence mode="wait">
          {latestFeedback ? (
            <motion.section
              key={latestFeedback.id}
              aria-label="Konfirmasi absensi siswa"
              aria-live="polite"
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.2 }}
              className={`glass-panel overflow-hidden rounded-3xl border p-6 sm:p-8 ${
                latestFeedback.type === 'success'
                  ? latestFeedback.status === 'TERLAMBAT'
                    ? 'border-[#E5B869]/55 bg-gradient-to-br from-[#3C2711]/90 to-[#22150C]/95'
                    : 'border-emerald-400/50 bg-gradient-to-br from-emerald-950/75 to-[#161E18]/95'
                  : latestFeedback.type === 'duplicate'
                    ? 'border-sky-400/45 bg-gradient-to-br from-sky-950/75 to-[#121C24]/95'
                    : 'border-red-400/45 bg-gradient-to-br from-red-950/75 to-[#241111]/95'
              }`}
            >
              <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
                {latestFeedback.siswa ? (
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border-2 border-[#E5B869]/50 bg-[#1B110B] shadow-lg">
                    {latestFeedback.siswa.foto_url ? (
                      <img
                        src={latestFeedback.siswa.foto_url}
                        alt={latestFeedback.siswa.nama}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#3D2818] to-[#21140C] text-2xl font-bold text-[#F5D084]">
                        {getStudentInitials(latestFeedback.siswa.nama)}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-red-400/40 bg-red-950/60">
                    <AlertCircle
                      className="h-10 w-10 text-red-300"
                      aria-hidden="true"
                    />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-2 text-xs font-bold tracking-wider uppercase">
                    {latestFeedback.type === 'success' ? (
                      <CheckCircle2
                        className={`h-5 w-5 ${
                          latestFeedback.status === 'TERLAMBAT'
                            ? 'text-[#F5C563]'
                            : 'text-emerald-400'
                        }`}
                        aria-hidden="true"
                      />
                    ) : latestFeedback.type === 'duplicate' ? (
                      <Info
                        className="h-5 w-5 text-sky-300"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertCircle
                        className="h-5 w-5 text-red-300"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={
                        latestFeedback.type === 'success'
                          ? latestFeedback.status === 'TERLAMBAT'
                            ? 'text-[#F5C563]'
                            : 'text-emerald-300'
                          : latestFeedback.type === 'duplicate'
                            ? 'text-sky-300'
                            : 'text-red-300'
                      }
                    >
                      {latestFeedback.title}
                    </span>
                  </div>

                  {latestFeedback.siswa ? (
                    <>
                      <h2 className="mt-1.5 text-2xl font-bold tracking-wide text-[#FFF9F0] sm:text-3xl">
                        {latestFeedback.siswa.nama}
                      </h2>
                      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm text-[#E5D3BE] sm:justify-start">
                        <span>
                          Kelas:{' '}
                          <strong className="font-semibold text-[#FFF7EA]">
                            {latestFeedback.siswa.kelas}
                          </strong>
                        </span>
                        <span>
                          NISN:{' '}
                          <strong className="font-mono text-[#F2C97D] tabular-nums">
                            {latestFeedback.siswa.nisn}
                          </strong>
                        </span>
                        <span>
                          Jam:{' '}
                          <strong className="font-mono text-[#FFF7EA] tabular-nums">
                            {latestFeedback.waktu ?? '--:--:--'} WIB
                          </strong>
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="mt-2 text-base text-[#FBE9E7]">
                      {latestFeedback.message}
                    </p>
                  )}
                </div>
              </div>

              {/* Privacy Auto-Clear Progress Bar */}
              <div className="mt-5">
                <p className="mb-1.5 text-center text-[11px] text-[#C8B29A] sm:text-left">
                  Layar otomatis kembali siap scan demi menjaga privasi data siswa...
                </p>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/35">
                  <motion.div
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{
                      duration: KIOSK_RESULT_AUTO_CLEAR_MS / 1000,
                      ease: 'linear',
                    }}
                    style={{ transformOrigin: 'left center' }}
                    className="h-full w-full bg-gradient-to-r from-[#E5B869] to-emerald-400"
                  />
                </div>
              </div>
            </motion.section>
          ) : (
            <motion.section
              key="kiosk-idle"
              aria-label="Siap memindai kartu pelajar elektrik"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="glass-panel rounded-3xl p-6 text-center sm:p-10"
            >
              <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border border-[#E5B869]/35 bg-[#E5B869]/12 text-[#F3CA7F] shadow-[0_0_32px_rgba(229,184,105,0.2)]">
                <ScanBarcode className="h-10 w-10" aria-hidden="true" />
              </div>
              <h2 className="mt-5 text-xl font-bold tracking-wide text-[#FFF8EE] sm:text-2xl">
                Silakan Scan QR Kartu Pelajar Elektrik Anda
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm text-[#C8B29A]">
                Tempelkan stiker QR Code pada Kartu Pelajar ke alat scanner yang
                terhubung ke laptop. Kehadiran{' '}
                <strong className="font-semibold text-[#F5D084]">
                  {jenisAbsen === 'MASUK' ? 'Absen Masuk' : 'Absen Pulang'}
                </strong>{' '}
                akan langsung tercatat otomatis.
              </p>
            </motion.section>
          )}
        </AnimatePresence>

        {/* Optional Camera Viewport when activated */}
        <div
          id={KIOSK_CAMERA_ID}
          className={`mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-[#E5B869]/30 bg-black ${
            cameraState === 'active' ? 'min-h-[260px]' : 'hidden'
          }`}
        />

        {cameraError && (
          <p
            role="alert"
            className="rounded-xl border border-[#E5B869]/35 bg-[#362211]/85 px-4 py-3 text-center text-xs text-[#FDECC8]"
          >
            {cameraError}
          </p>
        )}

        {/* Always-Ready USB / Wireless 2D Hardware Scanner Input */}
        <form
          onSubmit={(e) => void handleUsbFormSubmit(e)}
          className="glass-panel-subtle rounded-2xl p-4 sm:p-5"
        >
          <label
            htmlFor="kiosk-usb-input"
            className="flex items-center justify-between gap-2 text-xs font-semibold text-[#DEC9B0]"
          >
            <span>Penerima Alat Scanner USB / Input NISN Cepat</span>
            <span className="font-mono text-[11px] text-emerald-400">
              ● Siap Scan Otomatis
            </span>
          </label>
          <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
            <input
              ref={usbInputRef}
              id="kiosk-usb-input"
              type="text"
              autoFocus
              autoComplete="off"
              value={usbInput}
              onChange={(e) => setUsbInput(e.target.value)}
              placeholder="Arahkan alat scanner QR USB ke Kartu Pelajar Elektrik..."
              className="min-h-[48px] flex-1 rounded-xl border border-[#E5B869]/28 bg-[#120B07]/90 px-4 font-mono text-sm text-[#FFF8EE] placeholder:font-sans placeholder:text-[#8E7763] focus:border-[#E5B869] focus:outline-none focus:ring-2 focus:ring-[#E5B869]/20"
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="btn-gold min-h-[48px] rounded-xl px-5 text-sm font-semibold transition-transform active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isSubmitting ? 'Mencatat...' : 'Absen Otomatis'}
            </button>
          </div>
        </form>
      </main>

      {/* Admin Unlock PIN Modal */}
      {unlockModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Masukkan PIN Petugas untuk keluar dari Mode Kiosk"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div className="glass-panel w-full max-w-sm rounded-2xl p-5">
            <div className="flex items-center justify-between border-b border-[#E5B869]/18 pb-3">
              <div className="flex items-center gap-2">
                <Unlock
                  className="h-4 w-4 text-[#F2C97D]"
                  aria-hidden="true"
                />
                <h3 className="text-base font-semibold text-[#FFF7EA]">
                  Buka Menu Admin
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUnlockModalOpen(false)}
                aria-label="Tutup dialog PIN"
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl text-[#C8B29A] hover:bg-[#E5B869]/12 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handlePinSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="kiosk-unlock-pin"
                  className="block text-xs font-medium text-[#DEC9B0]"
                >
                  Masukkan PIN Petugas / Operator Sekolah
                </label>
                <input
                  ref={pinInputRef}
                  id="kiosk-unlock-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="PIN keluar Kiosk (default: 1234)"
                  className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[#E5B869]/28 bg-[#120B07]/90 px-4 text-center font-mono text-lg tracking-[0.35em] text-[#FFF8EE] placeholder:text-xs placeholder:tracking-normal placeholder:text-[#8E7763] focus:border-[#E5B869] focus:outline-none"
                />
                {pinError && (
                  <p role="alert" className="mt-2 text-xs font-medium text-red-300">
                    {pinError}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUnlockModalOpen(false)}
                  className="min-h-[42px] rounded-xl border border-[#E5B869]/24 bg-[#261810] px-4 text-xs font-semibold text-[#EBD9C5] hover:bg-[#352217]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-gold min-h-[42px] rounded-xl px-5 text-xs font-semibold"
                >
                  Buka Akses Menu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
