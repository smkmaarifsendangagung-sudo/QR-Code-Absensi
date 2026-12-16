import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPngDimensions,
  fitBoxPreserveAspect,
  isValidLogoDataUrl,
} from './logoImageHelper';

/**
 * Builds a minimal valid PNG Data URL with exact IHDR dimensions for deterministic tests.
 */
function makePngHeaderDataUrl(width: number, height: number): string {
  const bytes = new Uint8Array(33);
  // PNG signature
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  // IHDR length (13)
  bytes.set([0, 0, 0, 13], 8);
  // 'IHDR'
  bytes.set([73, 72, 68, 82], 12);
  // Width & Height BE
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  // Bit depth 8, color type 6 (RGBA)
  bytes[24] = 8;
  bytes[25] = 6;
  const b64 = Buffer.from(bytes).toString('base64');
  return `data:image/png;base64,${b64}`;
}

test('extractPngDimensions reads exact width and height from PNG IHDR', () => {
  const widePng = makePngHeaderDataUrl(240, 120);
  assert.deepEqual(extractPngDimensions(widePng), { width: 240, height: 120 });

  const tallPng = makePngHeaderDataUrl(150, 220);
  assert.deepEqual(extractPngDimensions(tallPng), { width: 150, height: 220 });
});

test('extractPngDimensions returns null for non-PNG or malformed data URLs', () => {
  assert.equal(extractPngDimensions(''), null);
  assert.equal(extractPngDimensions('data:image/jpeg;base64,/9j/4AAQ'), null);
  assert.equal(extractPngDimensions('data:image/png;base64,invalid'), null);
});

test('fitBoxPreserveAspect scales rectangular logo proportionally inside Kop box', () => {
  const wide = fitBoxPreserveAspect(240, 120, 16, 16);
  assert.equal(wide.width, 16);
  assert.equal(wide.height, 8);
  assert.equal(wide.offsetX, 0);
  assert.equal(wide.offsetY, 4);

  const tall = fitBoxPreserveAspect(100, 200, 16, 16);
  assert.equal(tall.width, 8);
  assert.equal(tall.height, 16);
  assert.equal(tall.offsetX, 4);
  assert.equal(tall.offsetY, 0);
});

test('isValidLogoDataUrl validates supported base64 image data URLs', () => {
  assert.equal(isValidLogoDataUrl(makePngHeaderDataUrl(64, 64)), true);
  assert.equal(isValidLogoDataUrl('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(isValidLogoDataUrl('https://example.com/logo.png'), false);
  assert.equal(isValidLogoDataUrl('javascript:alert(1)'), false);
});
