import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudUpload,
  Download,
  FileDown,
  QrCode,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import type {
  Absensi,
  JenisAbsen,
  NavRoute,
  Siswa,
  StatusAbsen,
} from '../types/attendance';
import {
  fetchAttendanceByDate,
  recordManualAttendanceStatus,
} from '../lib/attendanceService';
import { loadCardTemplate } from '../lib/settingsStorage';
import { syncDailyAttendanceToSheets } from '../lib/sheetsSync';
import { isSheetsWebhookConfigured } from '../lib/supabase';
import {
  computeClassBreakdown,
  computeDailySummary,
  formatDateIndonesian,
  formatTimeDisplay,
  getLocalDateString,
  paginateItems,
} from '../utils/attendanceLogic';
import { generateAttendanceCsv } from '../utils/csvHelpers';
import { exportDailyAttendancePdf } from '../utils/pdfReportHelpers';

interface DashboardViewProps {
  students: Siswa[];
  refreshToken: number;
  batasTerlambat: string;
  namaSekolah: string;
  logoDataUrl: string | null;
  onNavigate: (route: NavRoute) => void;
}

type StatusFilter = 'SEMUA' | StatusAbsen | 'BELUM_ABSEN';
type JenisFilter = 'SEMUA' | JenisAbsen;

interface DisplayRow {
  key: string;
  siswa?: Siswa;
  nisn: string;
  nama: string;
  kelas: string;
  jenis_absen: JenisAbsen | '-';
  waktu_scan: string | null;
  status: StatusAbsen | 'BELUM ABSEN';
}

const RING_RADIUS = 50;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function DashboardView({
  students,
  refreshToken,
  batasTerlambat,
  namaSekolah,
  logoDataUrl,
  onNavigate,
}: DashboardViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getLocalDateString()
  );
  const [selectedKelas, setSelectedKelas] = useState<string>('SEMUA');
  const [jenisFilter, setJenisFilter] = useState<JenisFilter>('SEMUA');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('SEMUA');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [records, setRecords] = useState<Absensi[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>('');

  const [isSyncingSheets, setIsSyncingSheets] = useState<boolean>(false);
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [updatingNisn, setUpdatingNisn] = useState<string | null>(null);

  const loadDailyAttendance = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const data = await fetchAttendanceByDate(selectedDate);
      setRecords(data);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat data absensi harian.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    void loadDailyAttendance();
  }, [loadDailyAttendance, refreshToken]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    selectedDate,
    selectedKelas,
    jenisFilter,
    statusFilter,
    searchQuery,
    pageSize,
  ]);

  const kelasList = useMemo(() => {
    const unique = new Set(students.map((s) => s.kelas));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [students]);

  const scopedStudents = useMemo(() => {
    if (selectedKelas === 'SEMUA') return students;
    return students.filter((s) => s.kelas === selectedKelas);
  }, [students, selectedKelas]);

  const scopedRecords = useMemo(() => {
    if (selectedKelas === 'SEMUA') return records;
    return records.filter((r) => r.kelas === selectedKelas);
  }, [records, selectedKelas]);

  const summary = useMemo(
    () => computeDailySummary(scopedStudents, scopedRecords, jenisFilter),
    [scopedStudents, scopedRecords, jenisFilter]
  );

  const classBreakdown = useMemo(
    () => computeClassBreakdown(students, records, jenisFilter),
    [students, records, jenisFilter]
  );

  const filteredRows = useMemo<DisplayRow[]>(() => {
    const q = searchQuery.trim().toLowerCase();

    if (statusFilter === 'BELUM_ABSEN') {
      const relevantRecs =
        jenisFilter === 'SEMUA'
          ? scopedRecords
          : scopedRecords.filter((r) => r.jenis_absen === jenisFilter);
      const scannedNisn = new Set(relevantRecs.map((r) => r.nisn));

      return scopedStudents
        .filter((s) => !scannedNisn.has(s.nisn))
        .filter((s) => {
          if (!q) return true;
          return (
            s.nama.toLowerCase().includes(q) ||
            s.nisn.toLowerCase().includes(q) ||
            s.kelas.toLowerCase().includes(q)
          );
        })
        .map((s) => ({
          key: `unscanned-${s.id}`,
          siswa: s,
          nisn: s.nisn,
          nama: s.nama,
          kelas: s.kelas,
          jenis_absen: '-',
          waktu_scan: null,
          status: 'BELUM ABSEN',
        }));
    }

    const byNisn = new Map(students.map((s) => [s.nisn, s]));

    return scopedRecords
      .filter((r) =>
        jenisFilter === 'SEMUA' ? true : r.jenis_absen === jenisFilter
      )
      .filter((r) =>
        statusFilter === 'SEMUA' ? true : r.status === statusFilter
      )
      .filter((r) => {
        if (!q) return true;
        return (
          r.nama.toLowerCase().includes(q) ||
          r.nisn.toLowerCase().includes(q) ||
          r.kelas.toLowerCase().includes(q)
        );
      })
      .map((r) => ({
        key: r.id,
        siswa: byNisn.get(r.nisn),
        nisn: r.nisn,
        nama: r.nama,
        kelas: r.kelas,
        jenis_absen: r.jenis_absen,
        waktu_scan: r.waktu_scan,
        status: r.status,
      }));
  }, [
    scopedRecords,
    scopedStudents,
    students,
    jenisFilter,
    statusFilter,
    searchQuery,
  ]);

  const pagination = useMemo(
    () => paginateItems(filteredRows, currentPage, pageSize),
    [filteredRows, currentPage, pageSize]
  );

  const handleBatchSyncSheets = async () => {
    setIsSyncingSheets(true);
    setSyncNotice(null);
    try {
      const allDailyRecords = await fetchAttendanceByDate(selectedDate);
      const res = await syncDailyAttendanceToSheets(
        selectedDate,
        allDailyRecords
      );
      setSyncNotice({
        type: 'success',
        message: `Berhasil mengirim ${res.sentCount} data absensi tanggal ${res.tanggal} ke Google Sheets (pukul ${res.syncedAt} WIB).`,
      });
    } catch (err) {
      setSyncNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal mengirim rekap ke Google Sheets.',
      });
    } finally {
      setIsSyncingSheets(false);
    }
  };

  const handleExportPdf = () => {
    setIsExportingPdf(true);
    setSyncNotice(null);
    try {
      const cardTemplate = loadCardTemplate(namaSekolah, logoDataUrl);
      const result = exportDailyAttendancePdf({
        namaSekolah,
        alamatSingkat: cardTemplate.alamatSingkat,
        kepalaSekolah: cardTemplate.kepalaSekolah,
        logoDataUrl: logoDataUrl ?? cardTemplate.logoDataUrl,
        tanggal: selectedDate,
        batasTerlambat,
        selectedKelas,
        jenisFilter,
        statusFilter,
        searchQuery,
        summary,
        classBreakdown,
        rows: filteredRows.map((row) => ({
          nisn: row.nisn,
          nama: row.nama,
          kelas: row.kelas,
          jenis_absen: row.jenis_absen,
          waktu_scan: row.waktu_scan,
          status: row.status,
        })),
      });

      setSyncNotice({
        type: 'success',
        message: `Berhasil mengekspor rekap PDF (${result.filename}) berisi ${result.rowCount} baris data kehadiran.`,
      });
    } catch (err) {
      setSyncNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Gagal membuat file PDF rekap absensi.',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportCsv = () => {
    const exportSource =
      statusFilter === 'BELUM_ABSEN'
        ? scopedRecords
        : scopedRecords
            .filter((r) =>
              jenisFilter === 'SEMUA' ? true : r.jenis_absen === jenisFilter
            )
            .filter((r) =>
              statusFilter === 'SEMUA' ? true : r.status === statusFilter
            );

    const csvContent = generateAttendanceCsv(exportSource);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rekap-absensi-${selectedDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleQuickManualStatus = async (
    siswa: Siswa,
    status: 'IZIN' | 'SAKIT' | 'ALPA'
  ) => {
    setUpdatingNisn(siswa.nisn);
    try {
      await recordManualAttendanceStatus({
        siswa,
        tanggal: selectedDate,
        jenisAbsen: jenisFilter === 'PULANG' ? 'PULANG' : 'MASUK',
        status,
      });
      await loadDailyAttendance();
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Gagal mencatat status siswa.'
      );
    } finally {
      setUpdatingNisn(null);
    }
  };

  const ringStrokeOffset =
    RING_CIRCUMFERENCE - (RING_CIRCUMFERENCE * summary.persentaseHadir) / 100;

  const kpiCards = [
    {
      label: 'Total Siswa',
      value: summary.totalSiswa,
      detail:
        selectedKelas === 'SEMUA'
          ? `${kelasList.length} rombel terdaftar`
          : `Filter kelas ${selectedKelas}`,
      valueClass: 'text-[#FFF7EA]',
      icon: Users,
      iconClass: 'text-[#F2C97D]',
    },
    {
      label: 'Hadir',
      value: summary.hadir,
      detail: `Tingkat hadir ${summary.persentaseHadir}%`,
      valueClass: 'text-emerald-400',
      icon: UserCheck,
      iconClass: 'text-emerald-400',
    },
    {
      label: 'Terlambat',
      value: summary.terlambat,
      detail: `Lewat batas ${batasTerlambat} WIB`,
      valueClass: 'text-[#F5C563]',
      icon: Clock,
      iconClass: 'text-[#F5C563]',
    },
    {
      label: 'Belum Absen',
      value: summary.belumAbsen,
      detail:
        summary.izinSakit > 0 || summary.alpa > 0
          ? `Izin/Sakit: ${summary.izinSakit} · Alpa: ${summary.alpa}`
          : 'Belum tercatat scan',
      valueClass: 'text-[#EBD8C3]',
      icon: UserX,
      iconClass: 'text-[#C2A88D]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Animated Glassy KPI Summary Cards */}
      <section
        aria-label="Ringkasan kehadiran harian"
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        {kpiCards.map((card, index) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.28,
                delay: index * 0.05,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="glass-panel rounded-2xl p-4 sm:p-5"
            >
              <div className="flex items-center justify-between text-[#C4AE97]">
                <span className="text-xs font-medium sm:text-sm">
                  {card.label}
                </span>
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#E5B869]/12">
                  <Icon
                    className={`h-4 w-4 ${card.iconClass}`}
                    aria-hidden="true"
                  />
                </div>
              </div>
              <p
                className={`mt-2.5 font-mono text-2xl font-bold tabular-nums sm:text-3xl ${card.valueClass}`}
              >
                {card.value}
              </p>
              <p className="mt-1 text-xs text-[#A8927D]">{card.detail}</p>
            </motion.div>
          );
        })}
      </section>

      {/* 2. Modern Executive Overview Bento: Attendance Donut Ring + Class-by-Class Breakdown */}
      <section
        aria-label="Analitik ringkasan data aplikasi"
        className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      >
        {/* Left: Attendance Rate Radial Ring & Distribution */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.12 }}
          className="glass-panel flex flex-col justify-between rounded-2xl p-5 lg:col-span-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
                Persentase Kehadiran
              </h2>
              <p className="mt-0.5 text-xs text-[#B59E88]">
                {selectedKelas === 'SEMUA'
                  ? 'Seluruh rombel aktif'
                  : `Fokus kelas ${selectedKelas}`}{' '}
                · {formatDateIndonesian(selectedDate)}
              </p>
            </div>
            <span className="font-mono text-xs text-[#E8BF73] tabular-nums">
              {records.length} log
            </span>
          </div>

          <div className="my-5 flex flex-col items-center gap-6 sm:flex-row">
            {/* Animated Golden Radial Progress Ring */}
            <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
              <svg
                className="h-32 w-32 -rotate-90"
                viewBox="0 0 120 120"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id="goldRingGradient"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#F6D58E" />
                    <stop offset="55%" stopColor="#D89E3C" />
                    <stop offset="100%" stopColor="#A96F1F" />
                  </linearGradient>
                </defs>
                <circle
                  cx="60"
                  cy="60"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="rgba(229, 184, 105, 0.14)"
                  strokeWidth="10"
                />
                <motion.circle
                  cx="60"
                  cy="60"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="url(#goldRingGradient)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  initial={{ strokeDashoffset: RING_CIRCUMFERENCE }}
                  animate={{ strokeDashoffset: ringStrokeOffset }}
                  transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-2xl font-bold text-[#FFF7EA] tabular-nums">
                  {summary.persentaseHadir}%
                </span>
                <span className="text-[11px] text-[#B8A18B]">Hadir</span>
              </div>
            </div>

            {/* Clean Unboxed Status Breakdown */}
            <dl className="w-full flex-1 space-y-2.5 text-sm">
              <div className="flex items-center justify-between border-b border-[#E5B869]/10 pb-2">
                <dt className="text-xs text-[#C7B29C]">Tepat Waktu</dt>
                <dd className="font-mono font-semibold text-emerald-400 tabular-nums">
                  {summary.hadir} siswa
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E5B869]/10 pb-2">
                <dt className="text-xs text-[#C7B29C]">Terlambat</dt>
                <dd className="font-mono font-semibold text-[#F5C563] tabular-nums">
                  {summary.terlambat} siswa
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[#E5B869]/10 pb-2">
                <dt className="text-xs text-[#C7B29C]">Izin / Sakit / Alpa</dt>
                <dd className="font-mono font-semibold text-sky-300 tabular-nums">
                  {summary.izinSakit + summary.alpa} siswa
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs text-[#C7B29C]">Belum Scan</dt>
                <dd className="font-mono font-semibold text-[#E8D7C5] tabular-nums">
                  {summary.belumAbsen} siswa
                </dd>
              </div>
            </dl>
          </div>

          {/* Quick Jump Actions */}
          <div className="grid grid-cols-2 gap-2.5 border-t border-[#E5B869]/14 pt-4">
            <button
              type="button"
              onClick={() => onNavigate('scanner')}
              className="btn-gold inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition-transform active:scale-[0.98] whitespace-nowrap"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>Mulai Scan QR</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('siswa')}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#E5B869]/25 bg-[#2B1C13]/75 px-3 text-xs font-semibold text-[#F6E6CE] transition-colors hover:bg-[#3A271B] whitespace-nowrap"
            >
              <span>Kelola Siswa</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#E8BF73]" aria-hidden="true" />
            </button>
          </div>
        </motion.div>

        {/* Right: Interactive Class-by-Class Attendance Progress */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.16 }}
          className="glass-panel flex flex-col justify-between rounded-2xl p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
                Ringkasan Kehadiran per Kelas
              </h2>
              <p className="mt-0.5 text-xs text-[#B59E88]">
                Klik salah satu kelas untuk memfilter tabel rekap di bawah.
              </p>
            </div>
            {selectedKelas !== 'SEMUA' && (
              <button
                type="button"
                onClick={() => setSelectedKelas('SEMUA')}
                className="min-h-[36px] rounded-xl border border-[#E5B869]/30 bg-[#E5B869]/12 px-3 text-xs font-semibold text-[#F6D58E] transition-colors hover:bg-[#E5B869]/22 whitespace-nowrap"
              >
                Tampilkan Semua Kelas
              </button>
            )}
          </div>

          {classBreakdown.length === 0 ? (
            <div className="my-auto py-10 text-center text-sm text-[#A8927D]">
              Belum ada data rombel siswa terdaftar.
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {classBreakdown.map((item, idx) => {
                const isSelected = selectedKelas === item.kelas;
                const presentCount = item.hadir + item.terlambat;
                return (
                  <button
                    key={item.kelas}
                    type="button"
                    onClick={() =>
                      setSelectedKelas(isSelected ? 'SEMUA' : item.kelas)
                    }
                    aria-pressed={isSelected}
                    className={`group rounded-xl border p-3.5 text-left transition-all ${
                      isSelected
                        ? 'border-[#E5B869]/65 bg-[#E5B869]/14 shadow-[0_0_20px_rgba(229,184,105,0.12)]'
                        : 'border-[#E5B869]/14 bg-[#1B110B]/65 hover:border-[#E5B869]/35 hover:bg-[#241710]/85'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-[#FFF7EA]">
                        {item.kelas}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[#F2C97D] tabular-nums">
                        {item.persentase}%
                      </span>
                    </div>

                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#120B07]">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: item.persentase / 100 }}
                        transition={{
                          duration: 0.55,
                          delay: 0.1 + idx * 0.04,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        style={{ transformOrigin: 'left center' }}
                        className="h-full w-full rounded-full bg-gradient-to-r from-[#B87E25] via-[#E5B869] to-[#F7DC9C]"
                      />
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] text-[#B59E88] tabular-nums">
                      <span>
                        Hadir {presentCount}/{item.totalSiswa}
                      </span>
                      <span>
                        {item.terlambat > 0
                          ? `Telat ${item.terlambat}`
                          : `Belum ${item.belumAbsen}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </motion.div>
      </section>

      {/* 3. Batch Sync & Export Bar */}
      <section
        aria-label="Sinkronisasi dan ekspor rekap"
        className="glass-panel rounded-2xl p-4 sm:p-5"
      >
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
              Rekap Harian — {formatDateIndonesian(selectedDate)}
            </h2>
            <p className="mt-0.5 text-xs text-[#B59E88]">
              Batch Sync mengirim seluruh data absensi tanggal terpilih
              sekaligus dalam satu permintaan ke Google Sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 xl:flex-nowrap xl:shrink-0">
            <button
              type="button"
              onClick={() => void handleBatchSyncSheets()}
              disabled={isSyncingSheets || isLoading}
              aria-label="Kirim Rekap ke Google Sheets (Batch Sync)"
              className="btn-gold inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-transform active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <CloudUpload
                className={`h-4 w-4 ${isSyncingSheets ? 'animate-bounce' : ''}`}
                aria-hidden="true"
              />
              <span>
                {isSyncingSheets
                  ? 'Mengirim ke Sheets...'
                  : 'Kirim ke Google Sheets (Batch Sync)'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isExportingPdf || isLoading}
              aria-label="Ekspor rekap absensi harian ke PDF"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E5B869]/40 bg-[#322014]/90 px-4 py-2.5 text-sm font-semibold text-[#FDECC8] transition-colors hover:bg-[#412B1B] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <FileDown
                className="h-4 w-4 text-[#F3C876]"
                aria-hidden="true"
              />
              <span>{isExportingPdf ? 'Membuat PDF...' : 'Export PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E5B869]/28 bg-[#2A1B12]/80 px-4 py-2.5 text-sm font-semibold text-[#F7E9D4] transition-colors hover:bg-[#382419] whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4 text-[#E8BF73]" aria-hidden="true" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => void loadDailyAttendance()}
              disabled={isLoading}
              aria-label="Muat ulang data absensi"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E5B869]/22 bg-[#23160F]/80 text-[#DFC7A8] transition-colors hover:bg-[#332117] shrink-0"
            >
              <RefreshCw
                className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {!isSheetsWebhookConfigured && !syncNotice && (
          <p className="mt-3 text-xs text-[#AE9680]">
            Catatan: URL Webhook Google Sheets (
            <code className="font-mono text-[#EBC47A]">
              VITE_SHEETS_WEBHOOK_URL
            </code>
            ) belum diatur. Gunakan tombol{' '}
            <strong className="font-medium text-[#F5E4CA]">Export PDF</strong>{' '}
            atau{' '}
            <strong className="font-medium text-[#F5E4CA]">Export CSV</strong>{' '}
            untuk arsip offline atau lihat panduan setup di menu Pengaturan.
          </p>
        )}

        {syncNotice && (
          <div
            role="status"
            className={`mt-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
              syncNotice.type === 'success'
                ? 'border-emerald-400/35 bg-emerald-950/60 text-emerald-100'
                : 'border-[#E5B869]/40 bg-[#3B2613]/80 text-[#FDEAC7]'
            }`}
          >
            {syncNotice.type === 'success' ? (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#F2C97D]"
                aria-hidden="true"
              />
            )}
            <span>{syncNotice.message}</span>
          </div>
        )}
      </section>

      {/* 4. Filters & Paginated Attendance Table */}
      <section
        aria-label="Tabel daftar kehadiran"
        className="glass-panel overflow-hidden rounded-2xl"
      >
        <div className="grid grid-cols-1 gap-3 border-b border-[#E5B869]/14 bg-[#1A110C]/65 p-4 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-2">
            <label
              htmlFor="filter-tanggal"
              className="block text-xs font-medium text-[#C5AF98]"
            >
              Tanggal
            </label>
            <input
              id="filter-tanggal"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/85 px-3 text-sm text-[#FAF5EE] focus:border-[#E5B869] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="filter-kelas"
              className="block text-xs font-medium text-[#C5AF98]"
            >
              Kelas
            </label>
            <select
              id="filter-kelas"
              value={selectedKelas}
              onChange={(e) => setSelectedKelas(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/85 px-3 text-sm text-[#FAF5EE] focus:border-[#E5B869] focus:outline-none"
            >
              <option value="SEMUA">Semua Kelas</option>
              {kelasList.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="filter-jenis"
              className="block text-xs font-medium text-[#C5AF98]"
            >
              Jenis Absen
            </label>
            <select
              id="filter-jenis"
              value={jenisFilter}
              onChange={(e) => setJenisFilter(e.target.value as JenisFilter)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/85 px-3 text-sm text-[#FAF5EE] focus:border-[#E5B869] focus:outline-none"
            >
              <option value="SEMUA">Masuk & Pulang</option>
              <option value="MASUK">Masuk</option>
              <option value="PULANG">Pulang</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="filter-status"
              className="block text-xs font-medium text-[#C5AF98]"
            >
              Status
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/85 px-3 text-sm text-[#FAF5EE] focus:border-[#E5B869] focus:outline-none"
            >
              <option value="SEMUA">Semua Status</option>
              <option value="HADIR">Hadir</option>
              <option value="TERLAMBAT">Terlambat</option>
              <option value="IZIN">Izin</option>
              <option value="SAKIT">Sakit</option>
              <option value="ALPA">Alpa</option>
              <option value="BELUM_ABSEN">Belum Absen</option>
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label
              htmlFor="filter-search"
              className="block text-xs font-medium text-[#C5AF98]"
            >
              Cari Nama / NISN
            </label>
            <div className="relative mt-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9E8772]"
                aria-hidden="true"
              />
              <input
                id="filter-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ketik nama siswa atau NISN..."
                className="min-h-[44px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/85 pl-9 pr-3 text-sm text-[#FAF5EE] placeholder:text-[#8E7864] focus:border-[#E5B869] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {loadError && (
          <div
            role="alert"
            className="border-b border-red-400/30 bg-red-950/60 px-5 py-3 text-sm text-red-200"
          >
            {loadError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5B869]/14 bg-[#18100B]/60 text-xs font-semibold text-[#C9B29A]">
                <th className="px-4 py-3">NISN</th>
                <th className="px-4 py-3">Nama Siswa</th>
                <th className="px-4 py-3">Kelas</th>
                <th className="px-4 py-3">Jenis</th>
                <th className="px-4 py-3">Waktu Scan</th>
                <th className="px-4 py-3">Status</th>
                {statusFilter === 'BELUM_ABSEN' && (
                  <th className="px-4 py-3 text-right">Catat Keterangan</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5B869]/10">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={`skeleton-${idx}`} className="h-12">
                    <td className="px-4 py-3">
                      <div className="h-4 w-24 animate-pulse rounded bg-[#E5B869]/15" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 w-40 animate-pulse rounded bg-[#E5B869]/15" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 w-16 animate-pulse rounded bg-[#E5B869]/15" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 w-14 animate-pulse rounded bg-[#E5B869]/15" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 w-20 animate-pulse rounded bg-[#E5B869]/15" />
                    </td>
                    <td className="px-4 py-3">
                      <div className="h-4 w-16 animate-pulse rounded bg-[#E5B869]/15" />
                    </td>
                  </tr>
                ))
              ) : pagination.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={statusFilter === 'BELUM_ABSEN' ? 7 : 6}
                    className="px-4 py-12 text-center text-sm text-[#A8927D]"
                  >
                    Tidak ada data kehadiran yang sesuai dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                pagination.items.map((row) => (
                  <tr
                    key={row.key}
                    className="transition-colors hover:bg-[#E5B869]/6"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-[#E8C584] tabular-nums">
                      {row.nisn}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#FFF8EE]">
                      {row.nama}
                    </td>
                    <td className="px-4 py-3 text-[#D5C2AE]">{row.kelas}</td>
                    <td className="px-4 py-3 text-xs font-medium text-[#BFA891]">
                      {row.jenis_absen}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#DFCDB9] tabular-nums">
                      {row.waktu_scan
                        ? `${formatTimeDisplay(row.waktu_scan)} WIB`
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs font-semibold ${
                          row.status === 'HADIR'
                            ? 'text-emerald-400'
                            : row.status === 'TERLAMBAT'
                              ? 'text-[#F5C563]'
                              : row.status === 'IZIN' || row.status === 'SAKIT'
                                ? 'text-sky-300'
                                : row.status === 'ALPA'
                                  ? 'text-red-300'
                                  : 'text-[#A8927D]'
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    {statusFilter === 'BELUM_ABSEN' && row.siswa && (
                      <td className="px-4 py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {(['IZIN', 'SAKIT', 'ALPA'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={updatingNisn === row.nisn}
                              onClick={() =>
                                void handleQuickManualStatus(row.siswa!, st)
                              }
                              aria-label={`Tandai ${row.nama} sebagai ${st}`}
                              className="min-h-[34px] rounded-lg border border-[#E5B869]/24 bg-[#261810] px-2.5 text-xs font-medium text-[#F3E2CA] transition-colors hover:bg-[#382519] disabled:opacity-50"
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5B869]/14 bg-[#18100B]/60 px-4 py-3 text-xs text-[#BFA995]">
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              Menampilkan{' '}
              <strong className="font-semibold text-[#FFF7EA]">
                {filteredRows.length === 0 ? 0 : pagination.startIndex + 1}–
                {pagination.endIndex}
              </strong>{' '}
              dari{' '}
              <strong className="font-semibold text-[#FFF7EA]">
                {filteredRows.length}
              </strong>{' '}
              baris
            </span>

            <label className="inline-flex items-center gap-1.5">
              <span>Per halaman:</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-lg border border-[#E5B869]/24 bg-[#140C08] px-2 py-1 text-xs font-medium text-[#FAF5EE]"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pagination.safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              aria-label="Halaman sebelumnya"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#E5B869]/22 bg-[#23160F] px-3 text-xs font-medium text-[#F2E2CC] transition-colors hover:bg-[#332117] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Sebelumnya</span>
            </button>
            <span className="px-2 font-mono text-xs font-medium text-[#F0C778] tabular-nums">
              {pagination.safePage} / {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={pagination.safePage >= pagination.totalPages}
              onClick={() =>
                setCurrentPage((p) => Math.min(pagination.totalPages, p + 1))
              }
              aria-label="Halaman berikutnya"
              className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#E5B869]/22 bg-[#23160F] px-3 text-xs font-medium text-[#F2E2CC] transition-colors hover:bg-[#332117] disabled:opacity-40"
            >
              <span>Berikutnya</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
