import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAttendancePdfFilename,
  buildAttendancePdfFilterSummary,
  buildAttendancePdfTableRows,
  createDailyAttendancePdfDoc,
  type AttendancePdfRow,
} from './pdfReportHelpers';

test('buildAttendancePdfFilename produces clean filenames for all classes and filtered views', () => {
  assert.equal(
    buildAttendancePdfFilename('2026-12-14', 'SEMUA', 'SEMUA'),
    'rekap-absensi-2026-12-14-semua-kelas.pdf'
  );
  assert.equal(
    buildAttendancePdfFilename('2026-12-14', 'X TKJ 1', 'SEMUA'),
    'rekap-absensi-2026-12-14-x-tkj-1.pdf'
  );
  assert.equal(
    buildAttendancePdfFilename('2026-12-14', 'XI RPL/A', 'BELUM_ABSEN'),
    'rekap-absensi-2026-12-14-xi-rpl-a-belum-absen.pdf'
  );
});

test('buildAttendancePdfFilterSummary formats active filters into Indonesian labels', () => {
  const summary = buildAttendancePdfFilterSummary({
    selectedKelas: 'X TKJ 1',
    jenisFilter: 'MASUK',
    statusFilter: 'TERLAMBAT',
    searchQuery: '  Ahmad ',
  });

  assert.equal(summary.kelasLabel, 'X TKJ 1');
  assert.equal(summary.jenisLabel, 'Absen Masuk');
  assert.equal(summary.statusLabel, 'Terlambat');
  assert.equal(summary.pencarianLabel, '"Ahmad"');
});

test('buildAttendancePdfTableRows numbers rows and formats timestamps safely', () => {
  const rows: AttendancePdfRow[] = [
    {
      nisn: '0081000001',
      nama: 'Ahmad Fauzan',
      kelas: 'X TKJ 1',
      jenis_absen: 'MASUK',
      waktu_scan: new Date(2026, 11, 14, 7, 5, 12).toISOString(),
      status: 'HADIR',
    },
    {
      nisn: '0081000002',
      nama: 'Siti Rahma',
      kelas: 'X TKJ 1',
      jenis_absen: '-',
      waktu_scan: null,
      status: 'BELUM ABSEN',
    },
  ];

  const mapped = buildAttendancePdfTableRows(rows);
  assert.equal(mapped.length, 2);
  assert.deepEqual(mapped[0], [
    '1',
    '0081000001',
    'Ahmad Fauzan',
    'X TKJ 1',
    'MASUK',
    '07:05:12 WIB',
    'HADIR',
  ]);
  assert.deepEqual(mapped[1], [
    '2',
    '0081000002',
    'Siti Rahma',
    'X TKJ 1',
    '-',
    '—',
    'BELUM ABSEN',
  ]);
});

test('createDailyAttendancePdfDoc outputs a valid non-empty PDF binary with multi-page pagination', () => {
  const sampleRows: AttendancePdfRow[] = Array.from({ length: 65 }, (_, idx) => ({
    nisn: `0081000${String(idx + 1).padStart(3, '0')}`,
    nama: `Siswa Uji ${idx + 1}`,
    kelas: idx % 2 === 0 ? 'X TKJ 1' : 'X RPL 1',
    jenis_absen: 'MASUK',
    waktu_scan: new Date(2026, 11, 14, 7, 10, idx % 60).toISOString(),
    status: idx % 5 === 0 ? 'TERLAMBAT' : 'HADIR',
  }));

  const doc = createDailyAttendancePdfDoc({
    namaSekolah: "SMK Ma'arif 1 Sendang Agung",
    alamatSingkat: 'Sendang Agung, Lampung Tengah',
    kepalaSekolah: 'Drs. H. Ahmad Munir',
    tanggal: '2026-12-14',
    batasTerlambat: '07:15',
    selectedKelas: 'SEMUA',
    jenisFilter: 'SEMUA',
    statusFilter: 'SEMUA',
    summary: {
      totalSiswa: 65,
      hadir: 52,
      terlambat: 13,
      izinSakit: 0,
      alpa: 0,
      belumAbsen: 0,
      persentaseHadir: 100,
    },
    classBreakdown: [
      {
        kelas: 'X RPL 1',
        totalSiswa: 32,
        hadir: 26,
        terlambat: 6,
        belumAbsen: 0,
        persentase: 100,
      },
      {
        kelas: 'X TKJ 1',
        totalSiswa: 33,
        hadir: 26,
        terlambat: 7,
        belumAbsen: 0,
        persentase: 100,
      },
    ],
    rows: sampleRows,
    generatedAt: new Date(2026, 11, 14, 8, 0, 0),
  });

  const buffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(buffer);
  const header = new TextDecoder().decode(bytes.slice(0, 5));

  assert.equal(header, '%PDF-');
  assert.ok(bytes.byteLength > 2000, 'PDF binary should be non-trivial');
  assert.ok(
    doc.getNumberOfPages() >= 2,
    '65 rows + class breakdown should span multiple A4 pages'
  );
});

test('createDailyAttendancePdfDoc cleanly embeds a PNG school logo without throwing', () => {
  // Valid 1x1 gold PNG (68 bytes)
  const validPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  const baseOptions = {
    namaSekolah: "SMK Ma'arif 1 Sendang Agung",
    alamatSingkat: 'Sendang Agung, Lampung Tengah',
    tanggal: '2026-12-14',
    batasTerlambat: '07:15',
    selectedKelas: 'X TKJ 1',
    jenisFilter: 'SEMUA' as const,
    statusFilter: 'SEMUA' as const,
    summary: {
      totalSiswa: 1,
      hadir: 1,
      terlambat: 0,
      izinSakit: 0,
      alpa: 0,
      belumAbsen: 0,
      persentaseHadir: 100,
    },
    classBreakdown: [],
    rows: [],
    generatedAt: new Date(2026, 11, 14, 8, 0, 0),
  };

  const withoutLogo = createDailyAttendancePdfDoc(baseOptions).output(
    'arraybuffer'
  );
  const withLogo = createDailyAttendancePdfDoc({
    ...baseOptions,
    logoDataUrl: validPngDataUrl,
  }).output('arraybuffer');

  assert.ok(
    withLogo.byteLength > withoutLogo.byteLength,
    'PDF with embedded PNG logo should include image XObject bytes'
  );
});
