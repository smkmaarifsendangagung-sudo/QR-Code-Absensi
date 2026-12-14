import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudentQrZipPath,
  generateMailMergeQrCsv,
  getStudentInitials,
  QR_SPEC,
  sanitizePathSegment,
} from './qrExportHelpers';
import type { Siswa } from '../types/attendance';

test('QR_SPEC enforces Level Q, 500px PNG, black on white, and margin 4', () => {
  assert.equal(QR_SPEC.errorCorrectionLevel, 'Q');
  assert.equal(QR_SPEC.margin, 4);
  assert.equal(QR_SPEC.pngWidth, 500);
  assert.equal(QR_SPEC.darkColor, '#000000');
  assert.equal(QR_SPEC.lightColor, '#FFFFFF');
});

test('sanitizePathSegment removes illegal Windows filename characters cleanly', () => {
  assert.equal(sanitizePathSegment('X TKJ / 1: Pagi*?"<>|'), 'X_TKJ_1_Pagi');
  assert.equal(sanitizePathSegment("SMK Ma'arif 1"), 'SMK_Ma_arif_1');
  assert.equal(sanitizePathSegment('   ', 'FALLBACK'), 'FALLBACK');
});

test('buildStudentQrZipPath builds [KELAS]/[NISN]_[NAMA_SISWA].png format', () => {
  const result = buildStudentQrZipPath({
    nisn: '0071234501',
    nama: 'Ahmad Fauzi / Pratama',
    kelas: 'X TKJ: 1',
  });
  assert.equal(result.folder, 'X_TKJ_1');
  assert.equal(result.fileName, '0071234501_Ahmad_Fauzi_Pratama.png');
  assert.equal(result.zipPath, 'X_TKJ_1/0071234501_Ahmad_Fauzi_Pratama.png');
});

test('generateMailMergeQrCsv creates UTF-8 BOM CSV with required Canva/CorelDraw columns', () => {
  const students: Siswa[] = [
    {
      id: '1',
      nisn: '0071234501',
      nama: 'Ahmad Fauzi Pratama',
      kelas: 'X TKJ 1',
      jurusan: 'Teknik Komputer & Jaringan',
    },
  ];
  const csv = generateMailMergeQrCsv(students);
  assert.equal(csv.startsWith('\uFEFF'), true);
  const lines = csv.replace('\uFEFF', '').split('\r\n');
  assert.equal(lines[0], 'nisn,nama,kelas,jurusan,nama_file_qr');
  assert.equal(
    lines[1],
    '0071234501,Ahmad Fauzi Pratama,X TKJ 1,Teknik Komputer & Jaringan,X_TKJ_1/0071234501_Ahmad_Fauzi_Pratama.png'
  );
});

test('getStudentInitials extracts crisp 2-letter initials', () => {
  assert.equal(getStudentInitials('Ahmad Fauzi Pratama'), 'AF');
  assert.equal(getStudentInitials('Zahra'), 'ZA');
});
