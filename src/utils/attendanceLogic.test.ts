import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClassBreakdown,
  computeDailySummary,
  evaluateAttendanceStatus,
  formatDuplicateMessage,
  getDefaultJenisAbsen,
  isDuplicateKeyError,
  paginateItems,
} from './attendanceLogic';
import { generateAttendanceCsv, parseBulkStudentsCsv } from './csvHelpers';
import type { Absensi, Siswa } from '../types/attendance';

test('evaluateAttendanceStatus marks MASUK on or before threshold as HADIR', () => {
  const onTime = new Date(2026, 2, 10, 7, 15, 0);
  const early = new Date(2026, 2, 10, 6, 45, 0);
  assert.equal(evaluateAttendanceStatus('MASUK', onTime, '07:15'), 'HADIR');
  assert.equal(evaluateAttendanceStatus('MASUK', early, '07:15'), 'HADIR');
});

test('evaluateAttendanceStatus marks MASUK strictly after threshold as TERLAMBAT', () => {
  const late = new Date(2026, 2, 10, 7, 16, 0);
  assert.equal(evaluateAttendanceStatus('MASUK', late, '07:15'), 'TERLAMBAT');
});

test('evaluateAttendanceStatus always marks PULANG as HADIR regardless of time', () => {
  const afternoon = new Date(2026, 2, 10, 15, 30, 0);
  assert.equal(evaluateAttendanceStatus('PULANG', afternoon, '07:15'), 'HADIR');
});

test('getDefaultJenisAbsen switches at 12:00 local time', () => {
  assert.equal(getDefaultJenisAbsen(new Date(2026, 2, 10, 7, 30)), 'MASUK');
  assert.equal(getDefaultJenisAbsen(new Date(2026, 2, 10, 11, 59)), 'MASUK');
  assert.equal(getDefaultJenisAbsen(new Date(2026, 2, 10, 12, 0)), 'PULANG');
  assert.equal(getDefaultJenisAbsen(new Date(2026, 2, 10, 15, 10)), 'PULANG');
});

test('isDuplicateKeyError catches Postgres 23505 code and builds friendly message', () => {
  assert.equal(isDuplicateKeyError({ code: '23505', message: 'duplicate key' }), true);
  assert.equal(isDuplicateKeyError({ code: '42P01', message: 'missing table' }), false);
  assert.equal(
    formatDuplicateMessage('Ahmad Fauzi', 'MASUK'),
    'Info: Ahmad Fauzi sudah melakukan absen Masuk hari ini.'
  );
  assert.equal(
    formatDuplicateMessage('Siti Aminah', 'PULANG'),
    'Info: Siti Aminah sudah melakukan absen Pulang hari ini.'
  );
});

test('computeDailySummary deduplicates MASUK and PULANG per student accurately', () => {
  const students: Siswa[] = [
    { id: '1', nisn: '001', nama: 'A', kelas: 'X TKJ 1', jurusan: 'TKJ' },
    { id: '2', nisn: '002', nama: 'B', kelas: 'X TKJ 1', jurusan: 'TKJ' },
    { id: '3', nisn: '003', nama: 'C', kelas: 'X TKJ 1', jurusan: 'TKJ' },
  ];
  const records: Absensi[] = [
    {
      id: 'a1',
      siswa_id: '1',
      nisn: '001',
      nama: 'A',
      kelas: 'X TKJ 1',
      tanggal: '2026-03-10',
      waktu_scan: '2026-03-10T06:50:00+07:00',
      jenis_absen: 'MASUK',
      status: 'HADIR',
    },
    {
      id: 'a2',
      siswa_id: '1',
      nisn: '001',
      nama: 'A',
      kelas: 'X TKJ 1',
      tanggal: '2026-03-10',
      waktu_scan: '2026-03-10T15:00:00+07:00',
      jenis_absen: 'PULANG',
      status: 'HADIR',
    },
    {
      id: 'a3',
      siswa_id: '2',
      nisn: '002',
      nama: 'B',
      kelas: 'X TKJ 1',
      tanggal: '2026-03-10',
      waktu_scan: '2026-03-10T07:30:00+07:00',
      jenis_absen: 'MASUK',
      status: 'TERLAMBAT',
    },
  ];

  const summary = computeDailySummary(students, records, 'SEMUA');
  assert.equal(summary.totalSiswa, 3);
  assert.equal(summary.hadir, 1);
  assert.equal(summary.terlambat, 1);
  assert.equal(summary.belumAbsen, 1);
  assert.equal(summary.persentaseHadir, 67);
});

test('paginateItems slices and clamps pages correctly', () => {
  const items = Array.from({ length: 60 }, (_, i) => i + 1);
  const page2 = paginateItems(items, 2, 25);
  assert.equal(page2.totalPages, 3);
  assert.equal(page2.items.length, 25);
  assert.equal(page2.items[0], 26);

  const clamped = paginateItems(items, 99, 25);
  assert.equal(clamped.safePage, 3);
  assert.equal(clamped.items.length, 10);
});

test('parseBulkStudentsCsv handles header, semicolon/comma, duplicates, and validation', () => {
  const input = [
    'nisn,nama,kelas,jurusan',
    '0071234501,Ahmad Fauzi,X TKJ 1,Teknik Komputer',
    '0071234502,Siti Rahma,X TKJ 1,Teknik Komputer',
    '0071234501,Duplikat,X TKJ 1,Teknik Komputer',
    '12,Pendek,X TKJ 1,TKJ',
  ].join('\n');

  const res = parseBulkStudentsCsv(input);
  assert.equal(res.validRows.length, 2);
  assert.equal(res.errors.length, 2);
  assert.deepEqual(res.duplicateInBatch, ['0071234501']);
});

test('generateAttendanceCsv outputs UTF-8 BOM and prevents formula injection', () => {
  const records: Absensi[] = [
    {
      id: '1',
      siswa_id: 's1',
      nisn: '0071234501',
      nama: '=SUM(A1:A2)',
      kelas: 'XI RPL 1',
      tanggal: '2026-03-10',
      waktu_scan: '2026-03-10T07:00:00Z',
      jenis_absen: 'MASUK',
      status: 'HADIR',
    },
  ];
  const csv = generateAttendanceCsv(records);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.equal(csv.includes("'=SUM(A1:A2)"), true);
});

test('computeClassBreakdown groups students by class and calculates percentages', () => {
  const students: Siswa[] = [
    { id: '1', nisn: '001', nama: 'A', kelas: 'X TKJ 1', jurusan: 'TKJ' },
    { id: '2', nisn: '002', nama: 'B', kelas: 'X TKJ 1', jurusan: 'TKJ' },
    { id: '3', nisn: '003', nama: 'C', kelas: 'X RPL 1', jurusan: 'RPL' },
  ];
  const records: Absensi[] = [
    {
      id: 'a1',
      siswa_id: '1',
      nisn: '001',
      nama: 'A',
      kelas: 'X TKJ 1',
      tanggal: '2026-03-10',
      waktu_scan: '2026-03-10T06:55:00Z',
      jenis_absen: 'MASUK',
      status: 'HADIR',
    },
  ];

  const breakdown = computeClassBreakdown(students, records, 'SEMUA');
  assert.equal(breakdown.length, 2);
  assert.equal(breakdown[0].kelas, 'X RPL 1');
  assert.equal(breakdown[0].persentase, 0);
  assert.equal(breakdown[1].kelas, 'X TKJ 1');
  assert.equal(breakdown[1].hadir, 1);
  assert.equal(breakdown[1].persentase, 50);
});

