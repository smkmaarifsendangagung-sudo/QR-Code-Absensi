import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { GraduationCap, User } from 'lucide-react';
import type { Siswa, StudentCardTemplate } from '../types/attendance';
import { getStudentInitials, QR_SPEC } from '../utils/qrExportHelpers';

interface StudentIdCardProps {
  siswa: Siswa;
  template: StudentCardTemplate;
}

export function StudentIdCard({ siswa, template }: StudentIdCardProps) {
  const [photoError, setPhotoError] = useState<boolean>(false);
  const showPhoto = Boolean(siswa.foto_url && !photoError);
  const initials = getStudentInitials(siswa.nama);

  const isPortrait = template.orientation === 'portrait';

  if (isPortrait) {
    return (
      <article
        aria-label={`Kartu Pelajar ${siswa.nama}`}
        className="id-card-portrait relative flex w-[238px] min-h-[378px] flex-col overflow-hidden rounded-lg border border-dashed border-slate-400 bg-white text-slate-900 shadow-sm break-inside-avoid print:rounded-none print:shadow-none"
      >
        {/* Header */}
        <div
          className="px-3 py-2.5 text-center text-white"
          style={{
            backgroundColor: template.accentColor,
            borderBottom: `3px solid ${template.goldColor}`,
          }}
        >
          <div className="flex items-center justify-center gap-2">
            {template.logoDataUrl ? (
              <img
                src={template.logoDataUrl}
                alt="Logo Sekolah"
                referrerPolicy="no-referrer"
                className="h-7 w-7 rounded bg-white/95 object-contain p-0.5"
              />
            ) : (
              <div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/15"
                style={{ color: template.goldColor }}
              >
                <GraduationCap className="h-4 w-4" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 text-left">
              <p className="truncate text-[10px] font-bold leading-tight">
                {template.namaSekolah}
              </p>
              {template.alamatSingkat && (
                <p className="truncate text-[7.5px] text-white/80">
                  {template.alamatSingkat}
                </p>
              )}
            </div>
          </div>
          <p
            className="mt-1.5 text-[9px] font-bold tracking-[0.16em]"
            style={{ color: template.goldColor }}
          >
            KARTU PELAJAR
          </p>
        </div>

        {/* Body */}
        <div className="flex flex-1 flex-col items-center justify-between px-3 py-2.5 text-center">
          {/* 3x4 Photo Frame */}
          <div className="flex flex-col items-center">
            <div
              className="flex h-[74px] w-[56px] items-center justify-center overflow-hidden rounded border bg-slate-100"
              style={{ borderColor: `${template.accentColor}40` }}
            >
              {showPhoto ? (
                <img
                  src={siswa.foto_url ?? ''}
                  alt={`Pas foto ${siswa.nama}`}
                  referrerPolicy="no-referrer"
                  onError={() => setPhotoError(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-500">
                  <User className="h-5 w-5 opacity-60" aria-hidden="true" />
                  <span className="mt-0.5 text-[9px] font-bold text-slate-600">
                    {initials}
                  </span>
                </div>
              )}
            </div>

            <p className="mt-2 line-clamp-2 text-[11px] font-bold leading-tight text-slate-900">
              {siswa.nama}
            </p>
            <p
              className="mt-0.5 text-[9.5px] font-semibold"
              style={{ color: template.accentColor }}
            >
              {siswa.kelas}
            </p>
            {siswa.jurusan && (
              <p className="line-clamp-1 text-[8px] text-slate-600">
                {siswa.jurusan}
              </p>
            )}
          </div>

          {/* QR Code Area (>= 22mm x 22mm, clean pure white background) */}
          <div className="mt-2 flex flex-col items-center">
            <div className="flex h-[90px] w-[90px] items-center justify-center rounded border border-slate-200 bg-white p-0.5 print:h-[23mm] print:w-[23mm]">
              <QRCodeSVG
                value={siswa.nisn}
                size={84}
                level={QR_SPEC.errorCorrectionLevel}
                marginSize={QR_SPEC.margin}
                bgColor={QR_SPEC.lightColor}
                fgColor={QR_SPEC.darkColor}
                className="h-full w-full"
              />
            </div>
            <p className="mt-1 font-mono text-[8.5px] font-semibold tracking-wider text-slate-800 tabular-nums">
              NISN: {siswa.nisn}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between px-2.5 py-1.5 text-[7.5px] text-white"
          style={{
            backgroundColor: template.accentColor,
            borderTop: `2px solid ${template.goldColor}`,
          }}
        >
          <span>TA {template.tahunAjaran}</span>
          <span className="truncate max-w-[130px]">
            {template.kepalaSekolah
              ? `Kepsek: ${template.kepalaSekolah}`
              : 'Kartu Absensi QR'}
          </span>
        </div>
      </article>
    );
  }

  // Landscape CR80 Card (85.6mm x 54mm)
  return (
    <article
      aria-label={`Kartu Pelajar ${siswa.nama}`}
      className="id-card-landscape relative flex w-full max-w-[366px] min-h-[228px] flex-col overflow-hidden rounded-lg border border-dashed border-slate-400 bg-white text-slate-900 shadow-sm break-inside-avoid print:max-w-none print:rounded-none print:shadow-none"
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-2 px-3 py-2 text-white"
        style={{
          backgroundColor: template.accentColor,
          borderBottom: `3px solid ${template.goldColor}`,
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          {template.logoDataUrl ? (
            <img
              src={template.logoDataUrl}
              alt="Logo Sekolah"
              referrerPolicy="no-referrer"
              className="h-8 w-8 shrink-0 rounded bg-white/95 object-contain p-0.5"
            />
          ) : (
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/15"
              style={{ color: template.goldColor }}
            >
              <GraduationCap className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-[11px] font-bold leading-tight">
              {template.namaSekolah}
            </p>
            {template.alamatSingkat && (
              <p className="truncate text-[8px] text-white/80">
                {template.alamatSingkat}
              </p>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p
            className="text-[9px] font-bold tracking-[0.14em]"
            style={{ color: template.goldColor }}
          >
            KARTU PELAJAR
          </p>
          <p className="text-[7.5px] text-white/80">
            TA {template.tahunAjaran}
          </p>
        </div>
      </div>

      {/* Body: 3x4 Photo + Student Info + Precision QR Code */}
      <div className="flex flex-1 items-center gap-2.5 px-3 py-2">
        {/* Pas Foto 3x4 */}
        <div
          className="flex h-[84px] w-[63px] shrink-0 items-center justify-center overflow-hidden rounded border bg-slate-100"
          style={{ borderColor: `${template.accentColor}40` }}
        >
          {showPhoto ? (
            <img
              src={siswa.foto_url ?? ''}
              alt={`Pas foto ${siswa.nama}`}
              referrerPolicy="no-referrer"
              onError={() => setPhotoError(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-slate-500">
              <User className="h-6 w-6 opacity-60" aria-hidden="true" />
              <span className="mt-0.5 text-[10px] font-bold text-slate-600">
                {initials}
              </span>
            </div>
          )}
        </div>

        {/* Student Details */}
        <div className="min-w-0 flex-1 space-y-1 text-left">
          <div>
            <p className="text-[7.5px] font-semibold text-slate-500">
              Nama Lengkap
            </p>
            <p className="line-clamp-2 text-[11px] font-bold leading-tight text-slate-900">
              {siswa.nama}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <p className="text-[7.5px] font-semibold text-slate-500">NISN</p>
              <p className="font-mono text-[9.5px] font-semibold text-slate-900 tabular-nums">
                {siswa.nisn}
              </p>
            </div>
            <div>
              <p className="text-[7.5px] font-semibold text-slate-500">Kelas</p>
              <p
                className="truncate text-[9.5px] font-bold"
                style={{ color: template.accentColor }}
              >
                {siswa.kelas}
              </p>
            </div>
          </div>
          {siswa.jurusan && (
            <div>
              <p className="text-[7.5px] font-semibold text-slate-500">
                Jurusan
              </p>
              <p className="truncate text-[8.5px] font-medium text-slate-700">
                {siswa.jurusan}
              </p>
            </div>
          )}
        </div>

        {/* Precision QR Code Area (>= 22mm x 22mm pure white box, Level Q, Margin 4) */}
        <div className="flex shrink-0 flex-col items-center">
          <div className="flex h-[90px] w-[90px] items-center justify-center rounded border border-slate-200 bg-white p-0.5 print:h-[23mm] print:w-[23mm]">
            <QRCodeSVG
              value={siswa.nisn}
              size={84}
              level={QR_SPEC.errorCorrectionLevel}
              marginSize={QR_SPEC.margin}
              bgColor={QR_SPEC.lightColor}
              fgColor={QR_SPEC.darkColor}
              className="h-full w-full"
            />
          </div>
          <p className="mt-0.5 font-mono text-[7.5px] font-semibold tracking-wider text-slate-800 tabular-nums">
            {siswa.nisn}
          </p>
        </div>
      </div>

      {/* Bottom Accent Strip */}
      <div
        className="flex items-center justify-between px-3 py-1 text-[7.5px] text-white/90"
        style={{
          backgroundColor: template.accentColor,
          borderTop: `1.5px solid ${template.goldColor}`,
        }}
      >
        <span>Berlaku Selama Menjadi Siswa</span>
        <span className="truncate max-w-[160px]">
          {template.kepalaSekolah
            ? `Kepala Sekolah: ${template.kepalaSekolah}`
            : template.namaSekolah}
        </span>
      </div>
    </article>
  );
}
