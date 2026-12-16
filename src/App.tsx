import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertTriangle,
  LayoutDashboard,
  Lock,
  QrCode,
  Settings,
  Users,
} from 'lucide-react';
import type {
  AppSettings,
  JenisAbsen,
  NavRoute,
  Siswa,
} from './types/attendance';
import { isSupabaseConfigured } from './lib/supabase';
import { fetchAllStudents } from './lib/attendanceService';
import {
  fetchCloudSchoolProfile,
  saveCloudSchoolProfile,
} from './lib/schoolProfileSync';
import {
  loadCardTemplate,
  loadKioskLocked,
  loadSettings,
  saveCardTemplate,
  saveKioskLocked,
  saveSettings,
} from './lib/settingsStorage';
import {
  formatDateIndonesian,
  formatTimeDisplay,
  getDefaultJenisAbsen,
  getLocalDateString,
} from './utils/attendanceLogic';
import { ScannerView } from './components/ScannerView';
import { DashboardView } from './components/DashboardView';
import { StudentsView } from './components/StudentsView';
import { SettingsView } from './components/SettingsView';
import { KioskScannerView } from './components/KioskScannerView';

const ROUTE_PATHS: Record<NavRoute, string> = {
  dashboard: '/',
  scanner: '/scanner',
  siswa: '/siswa',
  pengaturan: '/pengaturan',
};

function resolveRouteFromPath(pathname: string): NavRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/scanner') return 'scanner';
  if (clean === '/siswa') return 'siswa';
  if (clean === '/pengaturan' || clean === '/settings') return 'pengaturan';
  if (clean === '/rekap' || clean === '/dashboard' || clean === '/') {
    return 'dashboard';
  }
  return 'dashboard';
}

const NAV_ITEMS: Array<{
  id: NavRoute;
  label: string;
  mobileLabel: string;
  title: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    mobileLabel: 'Dashboard',
    title: 'Dashboard & Ringkasan Absensi',
    subtitle:
      'Ikhtisar kehadiran harian, progres per rombel, dan sinkronisasi Google Sheets.',
    icon: LayoutDashboard,
  },
  {
    id: 'scanner',
    label: 'Scanner QR',
    mobileLabel: 'Scanner',
    title: 'Scanner QR Absensi',
    subtitle:
      'Pindai kartu QR siswa atau masukkan NISN manual untuk pencatatan cepat.',
    icon: QrCode,
  },
  {
    id: 'siswa',
    label: 'Data Siswa',
    mobileLabel: 'Siswa',
    title: 'Data Siswa, Kartu Pelajar & Export QR',
    subtitle:
      'Kelola direktori siswa, cetak Kartu Pelajar CR80 (A4), dan unduh QR PNG massal (.ZIP).',
    icon: Users,
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan',
    mobileLabel: 'Atur',
    title: 'Pengaturan Sistem',
    subtitle:
      'Atur batas jam terlambat, identitas sekolah, dan status koneksi database.',
    icon: Settings,
  },
];

export default function App() {
  const [isKioskMode, setIsKioskMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const clean = window.location.pathname.replace(/\/+$/, '');
    return clean === '/kiosk' || loadKioskLocked();
  });
  const [kioskJenisAbsen, setKioskJenisAbsen] = useState<JenisAbsen>(() =>
    getDefaultJenisAbsen()
  );
  const [activeRoute, setActiveRoute] = useState<NavRoute>(() =>
    typeof window !== 'undefined'
      ? resolveRouteFromPath(window.location.pathname)
      : 'dashboard'
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [students, setStudents] = useState<Siswa[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState<boolean>(true);
  const [studentsError, setStudentsError] = useState<string>('');
  const [attendanceRefreshToken, setAttendanceRefreshToken] =
    useState<number>(0);
  const [clockText, setClockText] = useState<string>(() =>
    formatTimeDisplay(new Date())
  );

  // Sync browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      setActiveRoute(resolveRouteFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Update live WIB clock every second
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(formatTimeDisplay(new Date()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshStudents = useCallback(async () => {
    setIsLoadingStudents(true);
    setStudentsError('');
    try {
      const list = await fetchAllStudents();
      setStudents(list);
    } catch (err) {
      setStudentsError(
        err instanceof Error ? err.message : 'Gagal memuat data siswa.'
      );
    } finally {
      setIsLoadingStudents(false);
    }
  }, []);

  useEffect(() => {
    void refreshStudents();
  }, [refreshStudents]);

  // Sync school logo & settings from Supabase when deployed across multiple PCs/browsers
  useEffect(() => {
    let cancelled = false;
    const syncProfile = async () => {
      const cloud = await fetchCloudSchoolProfile();
      if (!cloud || cancelled) return;

      setSettings((prev) => {
        const next: AppSettings = {
          namaSekolah: cloud.nama_sekolah ?? prev.namaSekolah,
          batasTerlambat: cloud.batas_terlambat ?? prev.batasTerlambat,
          soundEnabled: prev.soundEnabled,
          logoDataUrl:
            cloud.logo_data_url !== undefined
              ? cloud.logo_data_url
              : prev.logoDataUrl,
          kioskPin: prev.kioskPin,
        };
        return saveSettings(next);
      });

      if (
        cloud.alamat_singkat !== undefined ||
        cloud.kepala_sekolah !== undefined ||
        cloud.logo_data_url !== undefined ||
        cloud.nama_sekolah !== undefined
      ) {
        const currentCard = loadCardTemplate();
        saveCardTemplate({
          ...currentCard,
          namaSekolah: cloud.nama_sekolah ?? currentCard.namaSekolah,
          alamatSingkat: cloud.alamat_singkat ?? currentCard.alamatSingkat,
          kepalaSekolah: cloud.kepala_sekolah ?? currentCard.kepalaSekolah,
          logoDataUrl:
            cloud.logo_data_url !== undefined
              ? cloud.logo_data_url
              : currentCard.logoDataUrl,
        });
      }
    };
    void syncProfile();
    return () => {
      cancelled = true;
    };
  }, []);

  // Update browser tab icon when school logo is set
  useEffect(() => {
    if (typeof document === 'undefined') return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (settings.logoDataUrl) {
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = settings.logoDataUrl;
    } else if (link) {
      link.remove();
    }
  }, [settings.logoDataUrl]);

  const navigate = useCallback((route: NavRoute) => {
    setActiveRoute(route);
    const targetPath = ROUTE_PATHS[route];
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleSaveSettings = useCallback(
    async (next: AppSettings): Promise<{ cloudSynced: boolean }> => {
      const saved = saveSettings(next);
      setSettings(saved);
      const res = await saveCloudSchoolProfile({
        nama_sekolah: saved.namaSekolah,
        batas_terlambat: saved.batasTerlambat,
        logo_data_url: saved.logoDataUrl,
      });
      return { cloudSynced: res.synced };
    },
    []
  );

  const handleLogoChange = useCallback(
    async (logoDataUrl: string | null): Promise<{ cloudSynced: boolean }> => {
      let savedLogo: string | null = logoDataUrl;
      setSettings((prev) => {
        const saved = saveSettings({ ...prev, logoDataUrl });
        savedLogo = saved.logoDataUrl;
        return saved;
      });
      const res = await saveCloudSchoolProfile({
        logo_data_url: savedLogo,
      });
      return { cloudSynced: res.synced };
    },
    []
  );

  const handleToggleSound = () => {
    const next = saveSettings({
      ...settings,
      soundEnabled: !settings.soundEnabled,
    });
    setSettings(next);
  };

  const handleAttendanceRecorded = useCallback(() => {
    setAttendanceRefreshToken((prev) => prev + 1);
  }, []);

  const handleDataReset = useCallback(async () => {
    await refreshStudents();
    setAttendanceRefreshToken((prev) => prev + 1);
  }, [refreshStudents]);

  const handleEnterKioskMode = useCallback((mode?: JenisAbsen) => {
    setKioskJenisAbsen(mode ?? getDefaultJenisAbsen());
    saveKioskLocked(true);
    setIsKioskMode(true);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const handleUnlockKiosk = useCallback(() => {
    saveKioskLocked(false);
    setIsKioskMode(false);
    if (window.location.pathname.replace(/\/+$/, '') === '/kiosk') {
      window.history.replaceState({}, '', '/scanner');
      setActiveRoute('scanner');
    }
  }, []);

  const activeMeta =
    NAV_ITEMS.find((item) => item.id === activeRoute) ?? NAV_ITEMS[0];
  const todayLabel = formatDateIndonesian(getLocalDateString());

  if (isKioskMode) {
    return (
      <MotionConfig reducedMotion="user">
        <KioskScannerView
          settings={settings}
          jenisAbsen={kioskJenisAbsen}
          onToggleSound={handleToggleSound}
          onAttendanceRecorded={handleAttendanceRecorded}
          onUnlockKiosk={handleUnlockKiosk}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="choco-canvas min-h-screen text-[#FAF5EE] lg:flex">
        {/* Desktop Left Sidebar (260px Velvety Espresso Glass) */}
        <aside className="glass-sidebar hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[260px] lg:shrink-0 lg:flex-col lg:justify-between print:hidden">
          <div>
            {/* Single-line Brand Wordmark + School Logo Space */}
            <div className="flex h-16 items-center gap-3 border-b border-[#E5B869]/15 px-5">
              {settings.logoDataUrl ? (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E5B869]/45 bg-[#FFFDF8] p-1 shadow-[0_4px_14px_rgba(229,184,105,0.2)]">
                  <img
                    src={settings.logoDataUrl}
                    alt={`Logo ${settings.namaSekolah}`}
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
                <div className="btn-gold flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                  <QrCode className="h-5 w-5" aria-hidden="true" />
                </div>
              )}
              <span className="truncate text-base font-bold tracking-wide text-[#FDF6EC] whitespace-nowrap">
                AbsenQR Sekolah
              </span>
            </div>

            <nav aria-label="Navigasi utama" className="space-y-1.5 p-3.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'text-[#FFF7E8] font-semibold'
                        : 'text-[#C5B09B] hover:bg-[#E5B869]/8 hover:text-[#FAF2E6]'
                    }`}
                  >
                    {isActive && (
                      <motion.div
                        layoutId="desktop-nav-active-pill"
                        transition={{
                          type: 'spring',
                          stiffness: 380,
                          damping: 32,
                        }}
                        className="absolute inset-0 rounded-xl border border-[#E5B869]/35 bg-gradient-to-r from-[#E5B869]/22 via-[#C99235]/14 to-transparent shadow-[inset_0_1px_0_rgba(255,235,190,0.18)]"
                      />
                    )}
                    <Icon
                      className={`relative z-10 h-4 w-4 shrink-0 transition-colors ${
                        isActive ? 'text-[#F2C97D]' : 'text-[#9F8872]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="relative z-10">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Quiet School & Clock Summary */}
          <div className="border-t border-[#E5B869]/15 bg-[#120B07]/60 p-4 text-xs">
            <p className="truncate font-semibold tracking-wide text-[#F7ECE0]">
              {settings.namaSekolah}
            </p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#F0C778] tabular-nums">
              {clockText} WIB
            </p>
            <p className="mt-0.5 text-[#A8927E]">
              Batas masuk {settings.batasTerlambat} WIB
            </p>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Mobile Compact Sticky Top Bar (52px) */}
          <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-3 border-b border-[#E5B869]/18 bg-[#1A110B]/90 px-4 text-[#FAF5EE] backdrop-blur-xl lg:hidden print:hidden">
            <div className="flex min-w-0 items-center gap-2.5">
              {settings.logoDataUrl ? (
                <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#E5B869]/45 bg-[#FFFDF8] p-0.5">
                  <img
                    src={settings.logoDataUrl}
                    alt={`Logo ${settings.namaSekolah}`}
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
                <QrCode
                  className="h-5 w-5 shrink-0 text-[#F0C778]"
                  aria-hidden="true"
                />
              )}
              <span className="truncate text-sm font-bold tracking-wide whitespace-nowrap">
                {settings.namaSekolah}
              </span>
            </div>
            <span className="shrink-0 font-mono text-xs font-semibold text-[#F0C778] tabular-nums">
              {clockText}
            </span>
          </header>

          {/* Desktop Contextual Header */}
          <header className="hidden border-b border-[#E5B869]/14 bg-[#1C120C]/65 px-8 py-4 backdrop-blur-xl lg:flex lg:items-center lg:justify-between lg:gap-8 print:hidden">
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-wide text-[#FFF8EE]">
                {activeMeta.title}
              </h1>
              <p className="mt-0.5 text-sm text-[#BFA995]">
                {activeMeta.subtitle}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-5">
              <div className="text-right">
                <p className="text-xs font-medium text-[#B8A18D]">
                  {todayLabel}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[#F3CA7F]">
                  {settings.namaSekolah}
                </p>
              </div>
              {activeRoute !== 'scanner' && (
                <button
                  type="button"
                  onClick={() => navigate('scanner')}
                  className="btn-gold inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-transform active:scale-[0.98] whitespace-nowrap shrink-0"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span>Buka Scanner</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleEnterKioskMode()}
                aria-label="Kunci layar ke Mode Kiosk Siswa"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#E5B869]/32 bg-[#2B1C13] px-3.5 text-sm font-semibold text-[#FDECC8] transition-colors hover:bg-[#3B271B] whitespace-nowrap shrink-0"
              >
                <Lock className="h-4 w-4 text-[#F2C97D]" aria-hidden="true" />
                <span>Mode Kiosk</span>
              </button>
            </div>
          </header>

          {/* Main Workspace Container */}
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-4 sm:px-6 lg:px-8 lg:pb-10 lg:pt-6 print:max-w-none print:p-0">
            {/* Mobile Section Title */}
            <div className="mb-3 lg:hidden print:hidden">
              <h1 className="text-lg font-bold tracking-wide text-[#FFF8EE]">
                {activeMeta.title}
              </h1>
              <p className="mt-0.5 text-xs text-[#B8A18D]">{todayLabel}</p>
            </div>

            {/* Defensive Warning Banner when Supabase Env Vars are not configured */}
            {!isSupabaseConfigured && (
              <div
                role="region"
                aria-label="Peringatan konfigurasi Supabase"
                className="mb-5 flex flex-col gap-2.5 rounded-2xl border border-[#E5B869]/35 bg-[#2F1E11]/80 px-4 py-3 text-sm text-[#FDECC8] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between print:hidden"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#F2C97D]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#FFF4DC] sm:text-sm">
                      Supabase belum terkonfigurasi — Mode Simulasi Lokal aktif
                    </p>
                    <p className="mt-0.5 text-xs text-[#DFC49C]">
                      Isi{' '}
                      <code className="font-mono font-semibold text-[#F6D38C]">
                        VITE_SUPABASE_URL
                      </code>{' '}
                      &{' '}
                      <code className="font-mono font-semibold text-[#F6D38C]">
                        VITE_SUPABASE_ANON_KEY
                      </code>{' '}
                      untuk database produksi.
                    </p>
                  </div>
                </div>
                {activeRoute !== 'pengaturan' && (
                  <button
                    type="button"
                    onClick={() => navigate('pengaturan')}
                    className="min-h-[38px] self-start rounded-xl border border-[#E5B869]/40 bg-[#E5B869]/15 px-3 text-xs font-semibold text-[#FFF4DC] transition-colors hover:bg-[#E5B869]/25 sm:self-center whitespace-nowrap shrink-0"
                  >
                    Panduan Setup
                  </button>
                )}
              </div>
            )}

            {studentsError && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-red-400/35 bg-red-950/60 px-4 py-3 text-sm text-red-200 print:hidden"
              >
                {studentsError}
              </div>
            )}

            {/* Animated Route View Transitions */}
            <AnimatePresence mode="wait">
              <motion.div
                key={activeRoute}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeRoute === 'dashboard' && (
                  <DashboardView
                    students={students}
                    refreshToken={attendanceRefreshToken}
                    batasTerlambat={settings.batasTerlambat}
                    namaSekolah={settings.namaSekolah}
                    logoDataUrl={settings.logoDataUrl}
                    onNavigate={navigate}
                  />
                )}

                {activeRoute === 'scanner' && (
                  <ScannerView
                    settings={settings}
                    onToggleSound={handleToggleSound}
                    onAttendanceRecorded={handleAttendanceRecorded}
                    onEnterKioskMode={handleEnterKioskMode}
                  />
                )}

                {activeRoute === 'siswa' && (
                  <StudentsView
                    students={students}
                    isLoading={isLoadingStudents}
                    namaSekolah={settings.namaSekolah}
                    logoDataUrl={settings.logoDataUrl}
                    onLogoChange={handleLogoChange}
                    onStudentsChanged={refreshStudents}
                  />
                )}

                {activeRoute === 'pengaturan' && (
                  <SettingsView
                    settings={settings}
                    onSaveSettings={handleSaveSettings}
                    onLogoChange={handleLogoChange}
                    onDataReset={handleDataReset}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* Mobile Fixed Bottom Navigation Bar with Sliding Golden Active Indicator (64px) */}
        <nav
          aria-label="Navigasi bawah mobile"
          className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#E5B869]/20 bg-[#1A110B]/92 backdrop-blur-xl lg:hidden print:hidden"
        >
          <div className="grid h-16 grid-cols-4 items-center">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex min-h-[52px] flex-col items-center justify-center gap-1 px-1 transition-colors ${
                    isActive
                      ? 'text-[#F5CE82] font-semibold'
                      : 'text-[#A68F7B] hover:text-[#EAD8C4]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="mobile-nav-active-indicator"
                      transition={{
                        type: 'spring',
                        stiffness: 420,
                        damping: 34,
                      }}
                      className="absolute top-0 h-[2.5px] w-10 rounded-full bg-gradient-to-r from-[#C99235] via-[#F7D794] to-[#C99235]"
                    />
                  )}
                  <Icon
                    className={`h-5 w-5 ${
                      isActive ? 'text-[#F5CE82]' : 'text-[#967F6C]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-[11px] leading-none whitespace-nowrap">
                    {item.mobileLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </MotionConfig>
  );
}
