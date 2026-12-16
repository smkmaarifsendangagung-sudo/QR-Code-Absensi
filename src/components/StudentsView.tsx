import { useMemo, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileArchive,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { Siswa, SiswaInput } from '../types/attendance';
import {
  bulkUpsertStudents,
  createStudent,
  deleteStudent,
  updateStudent,
} from '../lib/attendanceService';
import { paginateItems } from '../utils/attendanceLogic';
import { parseBulkStudentsCsv } from '../utils/csvHelpers';
import { StudentCardGenerator } from './StudentCardGenerator';
import { BulkQrExportPanel } from './BulkQrExportPanel';

interface StudentsViewProps {
  students: Siswa[];
  isLoading: boolean;
  namaSekolah: string;
  logoDataUrl: string | null;
  onLogoChange: (logoDataUrl: string | null) => Promise<{ cloudSynced: boolean }>;
  onStudentsChanged: () => Promise<void>;
}

type StudentModuleTab = 'direktori' | 'kartu' | 'zip';

const EMPTY_FORM: SiswaInput = {
  nisn: '',
  nama: '',
  kelas: '',
  jurusan: '',
  foto_url: '',
};

const MODULE_TABS: Array<{
  id: StudentModuleTab;
  label: string;
  icon: typeof Users;
}> = [
  { id: 'direktori', label: 'Direktori Siswa', icon: Users },
  { id: 'kartu', label: 'Cetak Kartu Pelajar', icon: CreditCard },
  { id: 'zip', label: 'Download QR Massal (.ZIP)', icon: FileArchive },
];

export function StudentsView({
  students,
  isLoading,
  namaSekolah,
  logoDataUrl,
  onLogoChange,
  onStudentsChanged,
}: StudentsViewProps) {
  const [activeTab, setActiveTab] = useState<StudentModuleTab>('direktori');
  const [focusedCardStudentId, setFocusedCardStudentId] = useState<
    string | null
  >(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedKelas, setSelectedKelas] = useState<string>('SEMUA');
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [formModalOpen, setFormModalOpen] = useState<boolean>(false);
  const [editingStudent, setEditingStudent] = useState<Siswa | null>(null);
  const [formValues, setFormValues] = useState<SiswaInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string>('');
  const [isSavingForm, setIsSavingForm] = useState<boolean>(false);

  const [deletingStudent, setDeletingStudent] = useState<Siswa | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  const [bulkModalOpen, setBulkModalOpen] = useState<boolean>(false);
  const [bulkCsvText, setBulkCsvText] = useState<string>('');
  const [bulkError, setBulkError] = useState<string>('');
  const [isImporting, setIsImporting] = useState<boolean>(false);

  const kelasList = useMemo(() => {
    const unique = new Set(students.map((s) => s.kelas));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [students]);

  const filteredStudents = useMemo(() => {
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
          s.kelas.toLowerCase().includes(q) ||
          (s.jurusan ?? '').toLowerCase().includes(q)
        );
      });
  }, [students, selectedKelas, searchQuery]);

  const pagination = useMemo(
    () => paginateItems(filteredStudents, currentPage, pageSize),
    [filteredStudents, currentPage, pageSize]
  );

  const bulkParsed = useMemo(
    () => parseBulkStudentsCsv(bulkCsvText),
    [bulkCsvText]
  );

  const openAddModal = () => {
    setEditingStudent(null);
    setFormValues(EMPTY_FORM);
    setFormError('');
    setFormModalOpen(true);
  };

  const openEditModal = (siswa: Siswa) => {
    setEditingStudent(siswa);
    setFormValues({
      nisn: siswa.nisn,
      nama: siswa.nama,
      kelas: siswa.kelas,
      jurusan: siswa.jurusan ?? '',
      foto_url: siswa.foto_url ?? '',
    });
    setFormError('');
    setFormModalOpen(true);
  };

  const handleOpenCardForStudent = (siswa: Siswa) => {
    setFocusedCardStudentId(siswa.id);
    setActiveTab('kartu');
  };

  const handleSaveForm = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (
      !formValues.nisn.trim() ||
      !formValues.nama.trim() ||
      !formValues.kelas.trim()
    ) {
      setFormError('NISN, Nama Siswa, dan Kelas wajib diisi.');
      return;
    }

    setIsSavingForm(true);
    try {
      if (editingStudent) {
        await updateStudent(editingStudent.id, formValues);
        setNotice({
          type: 'success',
          message: `Data siswa ${formValues.nama} berhasil diperbarui.`,
        });
      } else {
        await createStudent(formValues);
        setNotice({
          type: 'success',
          message: `Siswa baru ${formValues.nama} berhasil ditambahkan.`,
        });
      }
      await onStudentsChanged();
      setFormModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan data siswa.'
      );
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingStudent) return;
    setIsDeleting(true);
    try {
      await deleteStudent(deletingStudent.id);
      setNotice({
        type: 'success',
        message: `Data siswa ${deletingStudent.nama} telah dihapus.`,
      });
      await onStudentsChanged();
      setDeletingStudent(null);
    } catch (err) {
      setNotice({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Gagal menghapus data siswa.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleBulkImport = async () => {
    setBulkError('');
    if (bulkParsed.validRows.length === 0) {
      setBulkError(
        'Belum ada baris siswa yang valid untuk diimpor. Gunakan format: nisn,nama,kelas,jurusan'
      );
      return;
    }

    setIsImporting(true);
    try {
      const res = await bulkUpsertStudents(bulkParsed.validRows);
      setNotice({
        type: 'success',
        message: `Berhasil mengimpor ${res.importedCount} data siswa.`,
      });
      await onStudentsChanged();
      setBulkCsvText('');
      setBulkModalOpen(false);
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : 'Gagal mengimpor data CSV.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Animated Sub-Module Tab Bar (Hidden on Print) */}
      <div
        role="tablist"
        aria-label="Modul Data Siswa dan Generator Kartu QR"
        className="glass-panel flex flex-wrap items-center gap-1.5 rounded-2xl p-1.5 print:hidden"
      >
        {MODULE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                if (tab.id !== 'kartu') setFocusedCardStudentId(null);
                setActiveTab(tab.id);
              }}
              className={`relative flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors sm:text-sm whitespace-nowrap ${
                isActive
                  ? 'text-[#1A1008]'
                  : 'text-[#C8B29A] hover:bg-[#E5B869]/10 hover:text-[#FFF7EA]'
              }`}
            >
              {isActive && (
                <motion.div
                  layoutId="students-module-tab-pill"
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  className="btn-gold absolute inset-0 rounded-xl"
                />
              )}
              <Icon className="relative z-10 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Direktori Siswa */}
      {activeTab === 'direktori' && (
        <div className="space-y-5 print:hidden">
          <section className="glass-panel rounded-2xl p-4 sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
                  Direktori Siswa — {namaSekolah}
                </h2>
                <p className="mt-0.5 text-xs text-[#B59E88]">
                  Total terdaftar:{' '}
                  <span className="font-mono font-semibold text-[#F2C97D] tabular-nums">
                    {students.length}
                  </span>{' '}
                  siswa · Mendukung impor massal 500–800 siswa via CSV.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={openAddModal}
                  className="btn-gold inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-transform active:scale-[0.98] whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah Siswa</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBulkError('');
                    setBulkModalOpen(true);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E5B869]/28 bg-[#2A1B12]/80 px-4 py-2 text-sm font-semibold text-[#F7E9D4] transition-colors hover:bg-[#382419] whitespace-nowrap"
                >
                  <FileSpreadsheet
                    className="h-4 w-4 text-[#E8BF73]"
                    aria-hidden="true"
                  />
                  <span>Import Massal CSV</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFocusedCardStudentId(null);
                    setActiveTab('kartu');
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#E5B869]/38 bg-[#E5B869]/14 px-4 py-2 text-sm font-semibold text-[#FCE6B8] transition-colors hover:bg-[#E5B869]/24 whitespace-nowrap"
                >
                  <CreditCard
                    className="h-4 w-4 text-[#F2C97D]"
                    aria-hidden="true"
                  />
                  <span>Generator Kartu A4</span>
                </button>
              </div>
            </div>

            {notice && (
              <div
                role="status"
                className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                  notice.type === 'success'
                    ? 'border-emerald-400/35 bg-emerald-950/60 text-emerald-100'
                    : 'border-red-400/35 bg-red-950/60 text-red-100'
                }`}
              >
                <div className="flex items-center gap-2">
                  {notice.type === 'success' ? (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className="h-4 w-4 shrink-0 text-red-300"
                      aria-hidden="true"
                    />
                  )}
                  <span>{notice.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  aria-label="Tutup notifikasi"
                  className="text-[#C8B29A] hover:text-white"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </section>

          <section className="glass-panel overflow-hidden rounded-2xl">
            <div className="grid grid-cols-1 gap-3 border-b border-[#E5B869]/14 bg-[#1A110C]/65 p-4 sm:grid-cols-12">
              <div className="sm:col-span-4">
                <label
                  htmlFor="siswa-filter-kelas"
                  className="block text-xs font-medium text-[#C5AF98]"
                >
                  Filter Kelas
                </label>
                <select
                  id="siswa-filter-kelas"
                  value={selectedKelas}
                  onChange={(e) => {
                    setSelectedKelas(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/85 px-3 text-sm text-[#FAF5EE] focus:border-[#E5B869] focus:outline-none"
                >
                  <option value="SEMUA">Semua Kelas ({students.length})</option>
                  {kelasList.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-8">
                <label
                  htmlFor="siswa-search"
                  className="block text-xs font-medium text-[#C5AF98]"
                >
                  Cari Siswa
                </label>
                <div className="relative mt-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9E8772]"
                    aria-hidden="true"
                  />
                  <input
                    id="siswa-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Cari berdasarkan NISN, nama, kelas, atau jurusan..."
                    className="min-h-[44px] w-full rounded-xl border border-[#E5B869]/22 bg-[#140C08]/85 pl-9 pr-3 text-sm text-[#FAF5EE] placeholder:text-[#8E7864] focus:border-[#E5B869] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E5B869]/14 bg-[#18100B]/60 text-xs font-semibold text-[#C9B29A]">
                    <th className="px-4 py-3">NISN (Isi QR)</th>
                    <th className="px-4 py-3">Nama Lengkap</th>
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Jurusan</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5B869]/10">
                  {isLoading ? (
                    Array.from({ length: 6 }).map((_, idx) => (
                      <tr key={`st-skel-${idx}`} className="h-12">
                        <td className="px-4 py-3">
                          <div className="h-4 w-24 animate-pulse rounded bg-[#E5B869]/15" />
                        </td>
                        <td className="px-4 py-3">
                          <div className="h-4 w-44 animate-pulse rounded bg-[#E5B869]/15" />
                        </td>
                        <td className="px-4 py-3">
                          <div className="h-4 w-16 animate-pulse rounded bg-[#E5B869]/15" />
                        </td>
                        <td className="px-4 py-3">
                          <div className="h-4 w-32 animate-pulse rounded bg-[#E5B869]/15" />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="ml-auto h-4 w-24 animate-pulse rounded bg-[#E5B869]/15" />
                        </td>
                      </tr>
                    ))
                  ) : pagination.items.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-12 text-center text-sm text-[#A8927D]"
                      >
                        Belum ada data siswa yang sesuai. Gunakan tombol Tambah
                        Siswa atau Import Massal CSV di atas.
                      </td>
                    </tr>
                  ) : (
                    pagination.items.map((siswa) => (
                      <tr
                        key={siswa.id}
                        className="transition-colors hover:bg-[#E5B869]/6"
                      >
                        <td className="px-4 py-3 font-mono text-xs font-medium text-[#E8C584] tabular-nums">
                          {siswa.nisn}
                        </td>
                        <td className="px-4 py-3 font-medium text-[#FFF8EE]">
                          {siswa.nama}
                        </td>
                        <td className="px-4 py-3 text-[#D5C2AE]">
                          {siswa.kelas}
                        </td>
                        <td className="px-4 py-3 text-[#A8927D]">
                          {siswa.jurusan || '—'}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenCardForStudent(siswa)}
                              aria-label={`Buat kartu pelajar ${siswa.nama}`}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E5B869]/28 bg-[#2B1C13]/85 px-2.5 text-xs font-semibold text-[#F6DFB6] transition-colors hover:bg-[#3A271B] whitespace-nowrap"
                            >
                              <CreditCard
                                className="h-3.5 w-3.5 text-[#F2C97D]"
                                aria-hidden="true"
                              />
                              <span>Kartu QR</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(siswa)}
                              aria-label={`Edit data ${siswa.nama}`}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[#E5B869]/22 bg-[#23160F] text-[#D8C2AA] transition-colors hover:bg-[#332117]"
                            >
                              <Pencil
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingStudent(siswa)}
                              aria-label={`Hapus data ${siswa.nama}`}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-red-400/25 bg-red-950/40 text-red-300 transition-colors hover:bg-red-950/80"
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5B869]/14 bg-[#18100B]/60 px-4 py-3 text-xs text-[#BFA995]">
              <div className="flex items-center gap-3">
                <span className="tabular-nums">
                  Menampilkan{' '}
                  <strong className="font-semibold text-[#FFF7EA]">
                    {filteredStudents.length === 0
                      ? 0
                      : pagination.startIndex + 1}
                    –{pagination.endIndex}
                  </strong>{' '}
                  dari{' '}
                  <strong className="font-semibold text-[#FFF7EA]">
                    {filteredStudents.length}
                  </strong>{' '}
                  siswa
                </span>

                <label className="inline-flex items-center gap-1.5">
                  <span>Per halaman:</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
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
                  aria-label="Halaman siswa sebelumnya"
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#E5B869]/22 bg-[#23160F] px-3 text-xs font-medium text-[#F2E2CC] hover:bg-[#332117] disabled:opacity-40"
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
                    setCurrentPage((p) =>
                      Math.min(pagination.totalPages, p + 1)
                    )
                  }
                  aria-label="Halaman siswa berikutnya"
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#E5B869]/22 bg-[#23160F] px-3 text-xs font-medium text-[#F2E2CC] hover:bg-[#332117] disabled:opacity-40"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Generator & Cetak Kartu Pelajar (A4 CR80) */}
      {activeTab === 'kartu' && (
        <StudentCardGenerator
          students={students}
          schoolName={namaSekolah}
          schoolLogoUrl={logoDataUrl}
          onSchoolLogoChange={onLogoChange}
          initialSelectedStudentId={focusedCardStudentId}
        />
      )}

      {/* TAB 3: Download QR Massal (.ZIP) untuk Percetakan / Canva */}
      {activeTab === 'zip' && (
        <BulkQrExportPanel students={students} schoolName={namaSekolah} />
      )}

      {/* Modal: Tambah / Edit Siswa */}
      {formModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md print:hidden"
        >
          <div className="glass-panel w-full max-w-md rounded-2xl">
            <div className="flex items-center justify-between border-b border-[#E5B869]/18 px-5 py-4">
              <h3 className="text-base font-semibold text-[#FFF7EA]">
                {editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                aria-label="Tutup form siswa"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#C8B29A] hover:bg-[#E5B869]/12 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-4 p-5">
              <div>
                <label
                  htmlFor="input-nisn"
                  className="block text-xs font-semibold text-[#DEC9B0]"
                >
                  NISN (Unik — Dijadikan Isi QR Code) *
                </label>
                <input
                  id="input-nisn"
                  type="text"
                  required
                  value={formValues.nisn}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, nisn: e.target.value }))
                  }
                  placeholder="Contoh: 0071234599"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 px-3.5 font-mono text-sm text-[#FFF8EE] placeholder:text-[#8A735F] focus:border-[#E5B869] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="input-nama"
                  className="block text-xs font-semibold text-[#DEC9B0]"
                >
                  Nama Lengkap Siswa *
                </label>
                <input
                  id="input-nama"
                  type="text"
                  required
                  value={formValues.nama}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, nama: e.target.value }))
                  }
                  placeholder="Contoh: Budi Santoso"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 px-3.5 text-sm text-[#FFF8EE] placeholder:text-[#8A735F] focus:border-[#E5B869] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="input-kelas"
                    className="block text-xs font-semibold text-[#DEC9B0]"
                  >
                    Kelas *
                  </label>
                  <input
                    id="input-kelas"
                    type="text"
                    required
                    value={formValues.kelas}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, kelas: e.target.value }))
                    }
                    placeholder="Contoh: X TKJ 1"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 px-3.5 text-sm text-[#FFF8EE] placeholder:text-[#8A735F] focus:border-[#E5B869] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="input-jurusan"
                    className="block text-xs font-semibold text-[#DEC9B0]"
                  >
                    Jurusan (Opsional)
                  </label>
                  <input
                    id="input-jurusan"
                    type="text"
                    value={formValues.jurusan}
                    onChange={(e) =>
                      setFormValues((v) => ({ ...v, jurusan: e.target.value }))
                    }
                    placeholder="Contoh: TKJ"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 px-3.5 text-sm text-[#FFF8EE] placeholder:text-[#8A735F] focus:border-[#E5B869] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="input-foto-url"
                  className="block text-xs font-semibold text-[#DEC9B0]"
                >
                  URL Pas Foto 3×4 (Opsional — untuk Kartu Pelajar)
                </label>
                <input
                  id="input-foto-url"
                  type="url"
                  value={formValues.foto_url ?? ''}
                  onChange={(e) =>
                    setFormValues((v) => ({ ...v, foto_url: e.target.value }))
                  }
                  placeholder="https://.../foto-siswa.jpg"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 px-3.5 text-sm text-[#FFF8EE] placeholder:text-[#8A735F] focus:border-[#E5B869] focus:outline-none"
                />
              </div>

              {formError && (
                <p role="alert" className="text-xs font-medium text-red-300">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-[#E5B869]/24 bg-[#261810] px-4 text-sm font-medium text-[#EBD9C5] hover:bg-[#352217]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingForm}
                  className="btn-gold min-h-[44px] rounded-xl px-5 text-sm font-semibold disabled:opacity-60"
                >
                  {isSavingForm ? 'Menyimpan...' : 'Simpan Data'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Konfirmasi Hapus Siswa */}
      {deletingStudent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi hapus siswa"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md print:hidden"
        >
          <div className="glass-panel w-full max-w-md rounded-2xl p-5">
            <h3 className="text-base font-semibold text-[#FFF7EA]">
              Hapus Data Siswa?
            </h3>
            <p className="mt-2 text-sm text-[#D5C2AE]">
              Anda akan menghapus{' '}
              <strong className="text-[#FFF8EE]">{deletingStudent.nama}</strong>{' '}
              (NISN{' '}
              <span className="font-mono text-[#F2C97D]">
                {deletingStudent.nisn}
              </span>
              , Kelas {deletingStudent.kelas}). Tindakan ini tidak dapat
              dibatalkan.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingStudent(null)}
                className="min-h-[44px] rounded-xl border border-[#E5B869]/24 bg-[#261810] px-4 text-sm font-medium text-[#EBD9C5] hover:bg-[#352217]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[44px] rounded-xl bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Import Massal CSV */}
      {bulkModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Import Massal Data Siswa via CSV"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md print:hidden"
        >
          <div className="glass-panel flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-[#E5B869]/18 px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-[#FFF7EA]">
                  Import Massal Siswa (Copy-Paste CSV)
                </h3>
                <p className="mt-0.5 text-xs text-[#B59E88]">
                  Format per baris:{' '}
                  <code className="font-mono text-[#F2C97D]">
                    nisn,nama,kelas,jurusan
                  </code>{' '}
                  (mendukung pemisah koma atau titik koma)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                aria-label="Tutup modal impor CSV"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#C8B29A] hover:bg-[#E5B869]/12 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5">
              <div>
                <label
                  htmlFor="bulk-csv-textarea"
                  className="block text-xs font-semibold text-[#DEC9B0]"
                >
                  Tempel Data CSV Siswa (Bisa 500–800 Baris Sekaligus)
                </label>
                <textarea
                  id="bulk-csv-textarea"
                  rows={8}
                  value={bulkCsvText}
                  onChange={(e) => setBulkCsvText(e.target.value)}
                  placeholder={
                    'nisn,nama,kelas,jurusan\n0081122331,Andi Pratama,X TKJ 2,Teknik Komputer & Jaringan\n0081122332,Sari Wulandari,X TKJ 2,Teknik Komputer & Jaringan'
                  }
                  className="mt-1.5 w-full rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 p-3 font-mono text-xs text-[#FFF8EE] placeholder:text-[#8A735F] focus:border-[#E5B869] focus:outline-none"
                />
              </div>

              {bulkCsvText.trim().length > 0 && (
                <div className="rounded-xl border border-[#E5B869]/18 bg-[#1A110C]/80 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-semibold text-emerald-400 tabular-nums">
                      Baris valid: {bulkParsed.validRows.length}
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        bulkParsed.errors.length > 0
                          ? 'text-[#F5C563]'
                          : 'text-[#A8927D]'
                      }`}
                    >
                      Baris dilewati/error: {bulkParsed.errors.length}
                    </span>
                  </div>

                  {bulkParsed.errors.length > 0 && (
                    <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto text-[#F5D394]">
                      {bulkParsed.errors.slice(0, 6).map((err) => (
                        <li key={`err-${err.line}`}>
                          Baris {err.line}: {err.reason}
                        </li>
                      ))}
                      {bulkParsed.errors.length > 6 && (
                        <li>
                          ...dan {bulkParsed.errors.length - 6} baris error
                          lainnya.
                        </li>
                      )}
                    </ul>
                  )}
                </div>
              )}

              {bulkError && (
                <p role="alert" className="text-xs font-medium text-red-300">
                  {bulkError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[#E5B869]/18 px-5 py-4">
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="min-h-[44px] rounded-xl border border-[#E5B869]/24 bg-[#261810] px-4 text-sm font-medium text-[#EBD9C5] hover:bg-[#352217]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isImporting || bulkParsed.validRows.length === 0}
                onClick={() => void handleBulkImport()}
                className="btn-gold min-h-[44px] rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
              >
                {isImporting
                  ? 'Mengimpor...'
                  : `Impor ${bulkParsed.validRows.length} Siswa`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
