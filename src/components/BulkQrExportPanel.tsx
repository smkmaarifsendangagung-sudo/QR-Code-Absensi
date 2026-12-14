import { useMemo, useState } from 'react';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import {
  AlertCircle,
  CheckCircle2,
  FileArchive,
  FileSpreadsheet,
  FolderTree,
  Loader2,
} from 'lucide-react';
import type { Siswa } from '../types/attendance';
import {
  buildStudentQrZipPath,
  generateMailMergeQrCsv,
  QR_SPEC,
  sanitizePathSegment,
} from '../utils/qrExportHelpers';
import { getLocalDateString } from '../utils/attendanceLogic';

interface BulkQrExportPanelProps {
  students: Siswa[];
  schoolName: string;
}

export function BulkQrExportPanel({
  students,
  schoolName,
}: BulkQrExportPanelProps) {
  const [selectedKelas, setSelectedKelas] = useState<string>('SEMUA');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    stage: string;
  }>({ current: 0, total: 0, stage: '' });
  const [resultNotice, setResultNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const kelasList = useMemo(() => {
    const unique = new Set(students.map((s) => s.kelas));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [students]);

  const targetStudents = useMemo(() => {
    if (selectedKelas === 'SEMUA') return students;
    return students.filter((s) => s.kelas === selectedKelas);
  }, [students, selectedKelas]);

  const samplePaths = useMemo(
    () => targetStudents.slice(0, 4).map((s) => buildStudentQrZipPath(s)),
    [targetStudents]
  );

  const handleDownloadZip = async () => {
    if (targetStudents.length === 0 || isExporting) return;

    setIsExporting(true);
    setResultNotice(null);
    setProgress({
      current: 0,
      total: targetStudents.length,
      stage: 'Menyiapkan arsip ZIP...',
    });

    try {
      const zip = new JSZip();

      for (let i = 0; i < targetStudents.length; i += 1) {
        const siswa = targetStudents[i];
        const { zipPath } = buildStudentQrZipPath(siswa);

        // Generate high-res 500x500px PNG strictly encoding NISN with Level Q & Margin 4
        const dataUrl = await QRCode.toDataURL(siswa.nisn, {
          errorCorrectionLevel: QR_SPEC.errorCorrectionLevel,
          width: QR_SPEC.pngWidth,
          margin: QR_SPEC.margin,
          color: {
            dark: QR_SPEC.darkColor,
            light: QR_SPEC.lightColor,
          },
        });

        const base64Data = dataUrl.split(',')[1];
        zip.file(zipPath, base64Data, { base64: true });

        setProgress({
          current: i + 1,
          total: targetStudents.length,
          stage: `Memproses ${i + 1} / ${targetStudents.length} QR...`,
        });

        // Yield to UI thread every 8 items so progress bar animates smoothly even for 800 students
        if ((i + 1) % 8 === 0) {
          await new Promise<void>((resolve) =>
            window.setTimeout(resolve, 0)
          );
        }
      }

      setProgress({
        current: targetStudents.length,
        total: targetStudents.length,
        stage: 'Menyusun daftar_siswa_qr.csv & mengompresi file ZIP...',
      });

      const csvContent = generateMailMergeQrCsv(targetStudents);
      zip.file('daftar_siswa_qr.csv', csvContent);

      const blob = await zip.generateAsync({ type: 'blob' });
      const schoolSlug = sanitizePathSegment(schoolName, 'Sekolah');
      const scopeSlug =
        selectedKelas === 'SEMUA'
          ? 'Semua_Kelas'
          : sanitizePathSegment(selectedKelas, 'Kelas');
      const fileName = `QR_Siswa_${schoolSlug}_${scopeSlug}_${getLocalDateString()}.zip`;

      saveAs(blob, fileName);

      setResultNotice({
        type: 'success',
        message: `Berhasil mengunduh ${targetStudents.length} file PNG QR (500×500 px) beserta daftar_siswa_qr.csv dalam arsip ${fileName}.`,
      });
    } catch (err) {
      setResultNotice({
        type: 'error',
        message:
          err instanceof Error
            ? `Gagal membuat arsip ZIP: ${err.message}`
            : 'Terjadi kesalahan saat memproses file ZIP QR.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const progressPct =
    progress.total > 0
      ? Math.round((progress.current / progress.total) * 100)
      : 0;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 print:hidden">
      {/* Left: Export Controls & Progress */}
      <section
        aria-label="Pengaturan export massal QR Code ZIP"
        className="glass-panel rounded-2xl p-5 lg:col-span-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold tracking-wide text-[#FFF7EA]">
              Export Massal QR Code (.ZIP) — Siap Percetakan & Canva
            </h3>
            <p className="mt-1 text-xs text-[#B59E88]">
              Menghasilkan gambar PNG tajam 500×500 px (Error Correction Q,
              margin 4 modul, hitam pekat di atas putih) untuk setiap siswa +
              CSV Mail Merge.
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E5B869]/14 text-[#F2C97D]">
            <FileArchive className="h-5 w-5" aria-hidden="true" />
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="zip-filter-kelas"
              className="block text-xs font-semibold text-[#DEC9B0]"
            >
              Pilih Cakupan Siswa yang Akan Diexport
            </label>
            <select
              id="zip-filter-kelas"
              value={selectedKelas}
              disabled={isExporting}
              onChange={(e) => setSelectedKelas(e.target.value)}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[#E5B869]/24 bg-[#140C08]/90 px-3.5 text-sm text-[#FAF5EE] focus:border-[#E5B869] focus:outline-none disabled:opacity-60"
            >
              <option value="SEMUA">
                Semua Siswa ({students.length} file PNG + 1 CSV)
              </option>
              {kelasList.map((k) => {
                const count = students.filter((s) => s.kelas === k).length;
                return (
                  <option key={k} value={k}>
                    Kelas {k} ({count} siswa)
                  </option>
                );
              })}
            </select>
          </div>

          {/* Technical Spec Summary */}
          <dl className="grid grid-cols-2 gap-3 rounded-xl border border-[#E5B869]/16 bg-[#170F0A]/75 p-4 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-[#A8927D]">Total QR</dt>
              <dd className="mt-0.5 font-mono text-sm font-bold text-[#F2C97D] tabular-nums">
                {targetStudents.length} PNG
              </dd>
            </div>
            <div>
              <dt className="text-[#A8927D]">Resolusi</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-[#FFF7EA]">
                500×500 px
              </dd>
            </div>
            <div>
              <dt className="text-[#A8927D]">Koreksi Error</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-[#FFF7EA]">
                Level Q (25%)
              </dd>
            </div>
            <div>
              <dt className="text-[#A8927D]">Quiet Zone</dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold text-[#FFF7EA]">
                4 Modul
              </dd>
            </div>
          </dl>

          {/* Sequential Progress Bar */}
          {isExporting && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-[#E5B869]/32 bg-[#27180F]/90 p-4"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-[#F6D58E]">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {progress.stage}
                </span>
                <span className="font-mono tabular-nums">{progressPct}%</span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#120B07]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#B87E25] via-[#E5B869] to-[#F7DC9C] transition-all duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {resultNotice && (
            <div
              role="status"
              className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
                resultNotice.type === 'success'
                  ? 'border-emerald-400/35 bg-emerald-950/60 text-emerald-100'
                  : 'border-red-400/35 bg-red-950/60 text-red-100'
              }`}
            >
              {resultNotice.type === 'success' ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
                  aria-hidden="true"
                />
              )}
              <span>{resultNotice.message}</span>
            </div>
          )}

          <button
            type="button"
            disabled={isExporting || targetStudents.length === 0}
            onClick={() => void handleDownloadZip()}
            className="btn-gold inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-transform active:scale-[0.98] disabled:opacity-50 sm:w-auto"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>
                  Memproses {progress.current} / {progress.total} QR...
                </span>
              </>
            ) : (
              <>
                <FileArchive className="h-4 w-4" aria-hidden="true" />
                <span>
                  Download Semua QR (.ZIP) — {targetStudents.length} Siswa
                </span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Right: ZIP Folder & Mail Merge CSV Structure Preview */}
      <section
        aria-label="Pratinjau struktur arsip ZIP"
        className="glass-panel rounded-2xl p-5 lg:col-span-5"
      >
        <div className="flex items-center gap-2">
          <FolderTree className="h-4 w-4 text-[#F2C97D]" aria-hidden="true" />
          <h3 className="text-sm font-semibold tracking-wide text-[#FFF7EA]">
            Struktur File di Dalam ZIP
          </h3>
        </div>
        <p className="mt-1 text-xs text-[#B59E88]">
          Nama folder & file dibersihkan otomatis dari karakter ilegal Windows (
          <code className="font-mono text-[#E8BF73]">/ : * ? &quot; &lt; &gt; |</code>
          ).
        </p>

        <div className="mt-4 rounded-xl border border-[#E5B869]/16 bg-[#100906] p-4 font-mono text-xs text-[#EFE0CE]">
          <p className="text-[#F2C97D]">daftar_siswa_qr.csv</p>
          {samplePaths.length === 0 ? (
            <p className="mt-2 text-[#8E7763]">(Belum ada siswa terpilih)</p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-[#D8C5B0]">
              {samplePaths.map((p) => (
                <li key={p.zipPath} className="truncate">
                  {p.zipPath}
                </li>
              ))}
              {targetStudents.length > samplePaths.length && (
                <li className="text-[#9E8772]">
                  ...+{targetStudents.length - samplePaths.length} file PNG
                  lainnya
                </li>
              )}
            </ul>
          )}
        </div>

        <div className="mt-4 rounded-xl border border-[#E5B869]/16 bg-[#1B120C]/75 p-4 text-xs text-[#D3BEA8]">
          <div className="flex items-center gap-2 font-semibold text-[#FFF7EA]">
            <FileSpreadsheet
              className="h-4 w-4 text-[#F2C97D]"
              aria-hidden="true"
            />
            <span>Siap Canva Bulk Create & CorelDraw Mail Merge</span>
          </div>
          <p className="mt-1.5 leading-relaxed text-[#B8A18B]">
            File <code className="font-mono text-[#F2C97D]">daftar_siswa_qr.csv</code>{' '}
            memuat kolom{' '}
            <code className="font-mono text-[#EFE0CE]">
              nisn, nama, kelas, jurusan, nama_file_qr
            </code>{' '}
            sehingga percetakan atau tim desain dapat langsung menggabungkan
            data siswa dengan gambar QR secara massal.
          </p>
        </div>
      </section>
    </div>
  );
}
