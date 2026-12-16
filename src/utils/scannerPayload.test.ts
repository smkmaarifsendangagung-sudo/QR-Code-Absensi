import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_KIOSK_PIN,
  extractNisnFromQrPayload,
  isPrintableScannerChar,
  sanitizeKioskPin,
  shouldIgnoreGlobalKeyTarget,
  verifyKioskPin,
} from './scannerPayload';

test('extractNisnFromQrPayload preserves leading zeroes and strips USB scanner noise', () => {
  assert.equal(extractNisnFromQrPayload('0071234501\r\n'), '0071234501');
  assert.equal(extractNisnFromQrPayload('  NISN: 0071234502  '), '0071234502');
  assert.equal(extractNisnFromQrPayload('nisn=0089990001'), '0089990001');
  assert.equal(
    extractNisnFromQrPayload('https://sekolah.id/kartu/0071234509'),
    '0071234509'
  );
  assert.equal(extractNisnFromQrPayload('   \n\t '), '');
});

test('isPrintableScannerChar filters modifier keys and accepts QR payload chars', () => {
  assert.equal(isPrintableScannerChar('0'), true);
  assert.equal(isPrintableScannerChar('A'), true);
  assert.equal(isPrintableScannerChar('-'), true);
  assert.equal(isPrintableScannerChar('Shift'), false);
  assert.equal(isPrintableScannerChar('Enter'), false);
  assert.equal(isPrintableScannerChar('Control'), false);
});

test('shouldIgnoreGlobalKeyTarget protects active inputs and allows body/div focus', () => {
  assert.equal(shouldIgnoreGlobalKeyTarget('INPUT', false), true);
  assert.equal(shouldIgnoreGlobalKeyTarget('textarea', false), true);
  assert.equal(shouldIgnoreGlobalKeyTarget('SELECT', false), true);
  assert.equal(shouldIgnoreGlobalKeyTarget('DIV', true), true);
  assert.equal(shouldIgnoreGlobalKeyTarget('BODY', false), false);
  assert.equal(shouldIgnoreGlobalKeyTarget('BUTTON', false), false);
});

test('sanitizeKioskPin and verifyKioskPin enforce 4-8 numeric digits safely', () => {
  assert.equal(sanitizeKioskPin(''), DEFAULT_KIOSK_PIN);
  assert.equal(sanitizeKioskPin('12'), DEFAULT_KIOSK_PIN);
  assert.equal(sanitizeKioskPin('2026'), '2026');
  assert.equal(sanitizeKioskPin('12a34b56c7890'), '12345678');

  assert.equal(verifyKioskPin('2026', '2026'), true);
  assert.equal(verifyKioskPin(' 2026 ', '2026'), true);
  assert.equal(verifyKioskPin('0000', '2026'), false);
  assert.equal(verifyKioskPin('1234', ''), true);
});
