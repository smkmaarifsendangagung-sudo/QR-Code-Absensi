import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckSquare,
  CreditCard,
  ImagePlus,
  Printer,
  RotateCcw,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  CardOrientation,
  Siswa,
  StudentCardTemplate,
} from '../types/attendance';
import {
  DEFAULT_CARD_TEMPLATE,
  loadCardTemplate,
  saveCardTemplate,
} from '../lib/settingsStorage';
import { saveCloudSchoolProfile } from '../lib/schoolProfileSync';
import { processSchoolLogoFile } from '../utils/logoImageHelper';
import { StudentIdCard } from './StudentIdCard';

interface StudentCardGeneratorProps {
  students: Siswa[];
  schoolName: string;
  schoolLogoUrl: string | null;
  onSchoolLogoChange: (
    logoDataUrl: string | null
  ) => Promise<{ cloudSynced: boolean }>;
  initialSelectedStudentId?: string | null;
}

const ACCENT_PRESETS: Array<{ label: string; color: string; gold: string }> = [
  { label: 'Biru Tua & Emas', color: '#0F2A5F', gold: '#D4AF37' },
  { label: 'Hijau Ma\'arif', color: '#0F4C3A', gold: '#D4AF37' },
  { label: 'Coklat Elegan', color: '#2B180E', gold: '#D4AF37' },
  { label: 'Merah Marun', color: '#5E1625', gold: '#D4AF37' },
];

export function StudentCardGenerator({
  students,
  schoolName,
  schoolLogoUrl,
  onSchoolLogoChange,
  initialSelectedStudentId,
}: StudentCardGeneratorProps) {
  const [template, setTemplate] = useState<StudentCardTemplate>(() =>
    loadCardTemplate(schoolName, schoolLogoUrl)
  );
  const [selectedKelas, setSelectedKelas] = useState<string>('SEMUA');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectionMode, setSelectionMode] = useState<'class' | 'custom'>(() =>
    initialSelectedStudentId ? 'custom' : 'class'
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() =>
    initialSelectedStudentId ? new Set([initialSelectedStudentId]) : new Set()
  );
  const [logoError, setLogoError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialSelectedStudentId) {
      setSelectionMode('custom');
      setSelectedIds(new Set([initialSelectedStudentId]));
    }
  }, [initialSelectedStudentId]);

  useEffect(() => {
    setTemplate((prev) => {
      if (prev.logoDataUrl === schoolLogoUrl) return prev;
      return saveCardTemplate({ ...prev, logoDataUrl: schoolLogoUrl });
    });
  }, [schoolLogoUrl]);

  const updateTemplate = (patch: Partial<StudentCardTemplate>) => {
    setTemplate((prev) => {
      const next = saveCardTemplate({ ...prev, ...patch });
      if (
        patch.alamatSingkat !== undefined ||
        patch.kepalaSekolah !== undefined
      ) {
        void saveCloudSchoolProfile({
          alamat_singkat: next.alamatSingkat,
          kepala_sekolah: next.kepalaSekolah,
        });
      }
      return next;
    });
  };

  const kelasList = useMemo(() => {
    const unique = new Set(students.map((s) => s.kelas));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [students]);

  const filteredPool = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students
      .filter((s) =>
        selectedKelas === 'SEMUA' ? true : s.kelas === selectedKelas
      )
      .filter((s) => {
        if (!q) return true;
        return (
          s.nama.toLowerCase().includes(q) ||
          s.nisn.toLowerCase().includes(q) ||
          s.kelas.toLowerCase().includes(q)
        );
      });
  }, [students, selectedKelas, searchQuery]);

  // Cards rendered in preview & printed on A4
  const targetCards = useMemo(() => {
    if (selectionMode === 'custom') {
      return students.filter((s) => selectedIds.has(s.id));
    }
    return filteredPool;
  }, [selectionMode, students, selectedIds, filteredPool]);

  const handleToggleStudent = (id: string) => {
    setSelectionMode('custom');
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectionMode('custom');
    setSelectedIds(new Set(filteredPool.map((s) => s.id)));
  };

  const handleClearSelection = () => {
    setSelectionMode('custom');
    setSelectedIds(new Set());
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    setLogoError('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const pngDataUrl = await processSchoolLogoFile(file);
      updateTemplate({ logoDataUrl: pngDataUrl });
      await onSchoolLogoChange(pngDataUrl);
    } catch (err) {
      setLogoError(
        err instanceof Error
          ? err.message
          : 'Gagal memproses file gambar logo.'
      );
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const cardsPerA4 = template.orientation === 'landscape' ? 8 : 9;
  const estimatedPages = Math.max(1, Math.ceil(targetCards.length / cardsPerA4));

  return (
    <div className="space-y-5">
      {/* Top Customization & Filter Panel (Hidden when printing A4) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 print:hidden">
        {/* Left: Template Customizer */}
        <section
          aria-label="Kustomisasi template kartu pelajar"
          className="glass-panel rounded-2xl p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
                Kustomisasi Template Kartu Pelajar
              </h3>
              <p className="mt-0.5 text-xs text-[#B59E88]">
                Standar CR80 PVC · QR Level Q (25% toleransi gores) · Isi QR
                khusus NISN.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                updateTemplate({
                  ...DEFAULT_CARD_TEMPLATE,
                  namaSekolah: schoolName,
                })
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E5B869]/22 bg-[#23160F] px-3 text-xs font-medium text-[#EBD9C5] hover:bg-[#332117]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#F2C97D]" aria-hidden="true" />
              <span>Reset Template</span>
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Orientation Selector */}
            <div className="sm:col-span-2">
              <span className="block text-xs font-semibold text-[#DEC9B0]">
                Orientasi Kartu (CR80 / PVC)
              </span>
              <div
                role="group"
                aria-label="Pilih orientasi kartu pelajar"
                className="mt-1.5 grid grid-cols-2 gap-2 rounded-xl border border-[#E5B869]/18 bg-[#150D08]/85 p-1"
              >
                {(
                  [
                    {
                      id: 'landscape',
                      label: 'Landscape (85,6 × 54 mm)',
                      sub: '8 kartu / halaman A4',
                    },
                    {
                      id: 'portrait',
                      label: 'Portrait (54 × 85,6 mm)',
                      sub: '9 kartu / halaman A4',
                    },
                  ] as Array<{
                    id: CardOrientation;
                    label: string;
                    sub: string;
                  }>
                ).map((opt) => {
                  const active = template.orientation === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateTemplate({ orientation: opt.id })}
                      aria-pressed={active}
                      className={`min-h-[46px] rounded-lg px-3 py-2 text-left transition-all ${
                        active
                          ? 'btn-gold'
                          : 'text-[#C8B29A] hover:bg-[#E5B869]/10 hover:text-[#FFF7EA]'
                      }`}
                    >
                      <span className="block text-xs font-semibold">
                        {opt.label}
                      </span>
                      <span
                        className={`block text-[10px] ${
                          active ? 'text-[#2B180A]/80' : 'text-[#9F8872]'
                        }`}
                      >
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Logo Sekolah Upload */}
            <div className="sm:col-span-2">
              <span className="block text-xs font-semibold text-[#DEC9B0]">
                Logo Sekolah (Tersimpan Lokal untuk Sesi Cetak)
              </span>
              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-[#E5B869]/25 bg-[#150D08]">
                  {template.logoDataUrl ? (
                    <img
                      src={template.logoDataUrl}
                      alt="Pratinjau logo sekolah"
                      className="h-full w-full bg-white object-contain p-1"
                    />
                  ) : (
                    <CreditCard
                      className="h-5 w-5 text-[#A8927D]"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleLogoUpload(e)}
                  aria-label="Upload logo sekolah"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#E5B869]/28 bg-[#2A1B12] px-3.5 text-xs font-semibold text-[#F6E6CE] hover:bg-[#382419]"
                >
                  <ImagePlus
                    className="h-4 w-4 text-[#F2C97D]"
                    aria-hidden="true"
                  />
                  <span>
                    {template.logoDataUrl ? 'Ganti Logo' : 'Upload Logo Sekolah'}
                  </span>
                </button>
                {template.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      updateTemplate({ logoDataUrl: null });
                      void onSchoolLogoChange(null);
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-red-400/25 bg-red-950/40 px-3 text-xs font-medium text-red-200 hover:bg-red-950/70"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hapus Logo</span>
                  </button>
                )}
              </div>
              {logoError && (
                <p role="alert" className="mt-1.5 text-xs text-red-300">
                  {logoError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="card-nama-sekolah"
                className="block text-xs font-semibold text-[#DEC9B0]"
              >
                Nama Sekolah
              </label>
              <input
                id="card-nama-sekolah"
                type="text"
                value={template.namaSekolah}
                onChange={(e) =>
                  updateTemplate({ namaSekolah: e.target.value })
                }
                className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/90 px-3 text-sm text-[#FFF8EE] focus:border-[#E5B869] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="card-tahun-ajaran"
                className="block text-xs font-semibold text-[#DEC9B0]"
              >
                Tahun Ajaran
              </label>
              <input
                id="card-tahun-ajaran"
                type="text"
                value={template.tahunAjaran}
                onChange={(e) =>
                  updateTemplate({ tahunAjaran: e.target.value })
                }
                placeholder="2026/2027"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/90 px-3 text-sm text-[#FFF8EE] focus:border-[#E5B869] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="card-alamat"
                className="block text-xs font-semibold text-[#DEC9B0]"
              >
                Alamat Singkat
              </label>
              <input
                id="card-alamat"
                type="text"
                value={template.alamatSingkat}
                onChange={(e) =>
                  updateTemplate({ alamatSingkat: e.target.value })
                }
                placeholder="Sendang Agung, Lampung Tengah"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/90 px-3 text-sm text-[#FFF8EE] focus:border-[#E5B869] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="card-kepsek"
                className="block text-xs font-semibold text-[#DEC9B0]"
              >
                Nama Kepala Sekolah (Opsional)
              </label>
              <input
                id="card-kepsek"
                type="text"
                value={template.kepalaSekolah}
                onChange={(e) =>
                  updateTemplate({ kepalaSekolah: e.target.value })
                }
                placeholder="Contoh: Drs. H. Ahmad Supriyatno"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/90 px-3 text-sm text-[#FFF8EE] placeholder:text-[#8A735F] focus:border-[#E5B869] focus:outline-none"
              />
            </div>

            {/* Accent Color Presets + Custom Picker */}
            <div className="sm:col-span-2">
              <span className="block text-xs font-semibold text-[#DEC9B0]">
                Warna Aksen Kartu (Garis Emas #D4AF37)
              </span>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const isActive =
                    template.accentColor.toLowerCase() ===
                    preset.color.toLowerCase();
                  return (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() =>
                        updateTemplate({
                          accentColor: preset.color,
                          goldColor: preset.gold,
                        })
                      }
                      className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors ${
                        isActive
                          ? 'border-[#F2C97D] bg-[#E5B869]/18 text-[#FFF7EA]'
                          : 'border-[#E5B869]/20 bg-[#1B110B] text-[#C8B29A] hover:border-[#E5B869]/40'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-sm border border-[#D4AF37]"
                        style={{ backgroundColor: preset.color }}
                        aria-hidden="true"
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
                <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl border border-[#E5B869]/20 bg-[#1B110B] px-3 text-xs font-medium text-[#C8B29A]">
                  <span>Custom:</span>
                  <input
                    type="color"
                    aria-label="Pilih warna aksen kartu kustom"
                    value={template.accentColor}
                    onChange={(e) =>
                      updateTemplate({ accentColor: e.target.value })
                    }
                    className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Student Selection Panel */}
        <section
          aria-label="Pilih siswa untuk dicetak"
          className="glass-panel flex flex-col justify-between rounded-2xl p-5 lg:col-span-5"
        >
          <div>
            <h3 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
              Target Cetak Siswa
            </h3>
            <p className="mt-0.5 text-xs text-[#B59E88]">
              Cetak 1 kelas sekaligus atau centang siswa tertentu.
            </p>

            {/* Mode Switch */}
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-[#E5B869]/18 bg-[#150D08]/85 p-1">
              <button
                type="button"
                onClick={() => setSelectionMode('class')}
                aria-pressed={selectionMode === 'class'}
                className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold transition-all ${
                  selectionMode === 'class'
                    ? 'btn-gold'
                    : 'text-[#C8B29A] hover:text-[#FFF7EA]'
                }`}
              >
                Per Kelas ({filteredPool.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectionMode('custom')}
                aria-pressed={selectionMode === 'custom'}
                className={`min-h-[40px] rounded-lg px-3 text-xs font-semibold transition-all ${
                  selectionMode === 'custom'
                    ? 'btn-gold'
                    : 'text-[#C8B29A] hover:text-[#FFF7EA]'
                }`}
              >
                Pilih Checkbox ({selectedIds.size})
              </button>
            </div>

            {/* Class & Search Filter */}
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="card-filter-kelas"
                  className="block text-xs font-medium text-[#C5AF98]"
                >
                  Filter Kelas
                </label>
                <select
                  id="card-filter-kelas"
                  value={selectedKelas}
                  onChange={(e) => setSelectedKelas(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/90 px-3 text-sm text-[#FAF5EE] focus:border-[#E5B869] focus:outline-none"
                >
                  <option value="SEMUA">Semua Kelas ({students.length})</option>
                  {kelasList.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="card-search-siswa"
                  className="block text-xs font-medium text-[#C5AF98]"
                >
                  Cari Siswa
                </label>
                <div className="relative mt-1">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9E8772]"
                    aria-hidden="true"
                  />
                  <input
                    id="card-search-siswa"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Nama / NISN..."
                    className="min-h-[42px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/90 pl-8 pr-2.5 text-sm text-[#FAF5EE] placeholder:text-[#8E7864] focus:border-[#E5B869] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Checkbox Picker List */}
            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-[#B59E88]">
                <span>Centang untuk memilih spesifik:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllFiltered}
                    className="font-semibold text-[#F2C97D] hover:underline"
                  >
                    Pilih Semua
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="text-[#C8B29A] hover:underline"
                  >
                    Bersihkan
                  </button>
                </div>
              </div>

              <div className="max-h-[195px] divide-y divide-[#E5B869]/10 overflow-y-auto rounded-xl border border-[#E5B869]/18 bg-[#140C08]/75">
                {filteredPool.length === 0 ? (
                  <p className="p-4 text-center text-xs text-[#9F8872]">
                    Tidak ada siswa yang sesuai filter.
                  </p>
                ) : (
                  filteredPool.map((s) => {
                    const checked =
                      selectionMode === 'class' || selectedIds.has(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleToggleStudent(s.id)}
                        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-[#E5B869]/8"
                      >
                        {checked ? (
                          <CheckSquare
                            className="h-4 w-4 shrink-0 text-[#F2C97D]"
                            aria-hidden="true"
                          />
                        ) : (
                          <Square
                            className="h-4 w-4 shrink-0 text-[#7F6A57]"
                            aria-hidden="true"
                          />
                        )}
                        <span className="truncate font-medium text-[#FFF7EA]">
                          {s.nama}
                        </span>
                        <span className="ml-auto shrink-0 font-mono text-[11px] text-[#C8B29A] tabular-nums">
                          {s.kelas}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Primary Print Action */}
          <div className="mt-4 border-t border-[#E5B869]/15 pt-4">
            <div className="mb-2.5 flex items-center justify-between text-xs text-[#C8B29A] tabular-nums">
              <span>
                Siap cetak:{' '}
                <strong className="font-semibold text-[#FFF7EA]">
                  {targetCards.length} kartu
                </strong>
              </span>
              <span>
                Estimasi:{' '}
                <strong className="font-semibold text-[#F2C97D]">
                  {estimatedPages} lembar A4
                </strong>
              </span>
            </div>
            <button
              type="button"
              disabled={targetCards.length === 0}
              onClick={handlePrint}
              className="btn-gold inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-transform active:scale-[0.98] disabled:opacity-50"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Cetak / Simpan PDF ({targetCards.length} Kartu A4)</span>
            </button>
          </div>
        </section>
      </div>

      {/* Live Preview & Printable A4 Sheet Area */}
      <section
        aria-label="Pratinjau cetak kartu pelajar A4"
        className="glass-panel rounded-2xl p-5 print:rounded-none print:border-0 print:bg-white print:p-0 print:shadow-none"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div>
            <h3 className="text-sm font-semibold text-[#FFF7EA]">
              Pratinjau Kartu Pelajar ({targetCards.length} Kartu)
            </h3>
            <p className="text-xs text-[#B59E88]">
              Garis putus-putus berfungsi sebagai panduan potong saat dicetak di
              kertas A4.
            </p>
          </div>
          <span className="font-mono text-xs text-[#F2C97D] tabular-nums">
            {template.orientation === 'landscape'
              ? 'CR80 Landscape · 85,6 × 54 mm'
              : 'CR80 Portrait · 54 × 85,6 mm'}
          </span>
        </div>

        {targetCards.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E5B869]/22 bg-[#140C08]/60 py-12 text-center text-sm text-[#A8927D] print:hidden">
            Pilih kelas atau centang minimal 1 siswa untuk menampilkan pratinjau
            Kartu Pelajar.
          </div>
        ) : (
          <div
            className={
              template.orientation === 'landscape'
                ? 'print-grid-landscape grid grid-cols-1 justify-items-center gap-4 md:grid-cols-2'
                : 'print-grid-portrait grid grid-cols-1 justify-items-center gap-4 sm:grid-cols-2 lg:grid-cols-3'
            }
          >
            {targetCards.map((siswa) => (
              <StudentIdCard
                key={siswa.id}
                siswa={siswa}
                template={template}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
