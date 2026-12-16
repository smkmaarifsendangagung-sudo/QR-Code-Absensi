export const LOGO_MAX_DIMENSION_PX = 256;
export const LOGO_FALLBACK_DIMENSION_PX = 160;
export const LOGO_MAX_DATA_URL_LENGTH = 260_000;

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface FittedBox {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Parses width and height directly from a PNG Data URL's IHDR chunk (bytes 16..23)
 * without requiring DOM Image decoding. Returns null if not a valid PNG Data URL.
 */
export function extractPngDimensions(dataUrl: string): ImageDimensions | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) return null;

  const base64Part = dataUrl.slice(prefix.length).trim();
  if (base64Part.length < 36) return null;

  try {
    // Decode only the first 48 base64 chars -> 36 bytes (covers 8-byte PNG sig + 25-byte IHDR)
    const sample = base64Part.slice(0, 48);
    const binary =
      typeof atob === 'function'
        ? atob(sample)
        : Buffer.from(sample, 'base64').toString('binary');

    if (binary.length < 24) return null;

    // Verify PNG signature: 137 80 78 71 13 10 26 10
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    for (let i = 0; i < sig.length; i += 1) {
      if (binary.charCodeAt(i) !== sig[i]) return null;
    }

    // IHDR chunk starts at byte 8 (4 bytes length, 4 bytes 'IHDR', 4 bytes width, 4 bytes height)
    if (binary.slice(12, 16) !== 'IHDR') return null;

    const readUint32BE = (offset: number): number =>
      ((binary.charCodeAt(offset) << 24) |
        (binary.charCodeAt(offset + 1) << 16) |
        (binary.charCodeAt(offset + 2) << 8) |
        binary.charCodeAt(offset + 3)) >>>
      0;

    const width = readUint32BE(16);
    const height = readUint32BE(20);
    if (width <= 0 || height <= 0) return null;

    return { width, height };
  } catch {
    return null;
  }
}

/**
 * Fits an image's natural dimensions inside a square/rectangular bounding box
 * while preserving aspect ratio and centering within the box.
 */
export function fitBoxPreserveAspect(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number = maxWidth
): FittedBox {
  if (
    naturalWidth <= 0 ||
    naturalHeight <= 0 ||
    maxWidth <= 0 ||
    maxHeight <= 0
  ) {
    return { width: maxWidth, height: maxHeight, offsetX: 0, offsetY: 0 };
  }

  const ratio = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight);
  const width = Number((naturalWidth * ratio).toFixed(2));
  const height = Number((naturalHeight * ratio).toFixed(2));
  const offsetX = Number(((maxWidth - width) / 2).toFixed(2));
  const offsetY = Number(((maxHeight - height) / 2).toFixed(2));

  return { width, height, offsetX, offsetY };
}

/**
 * Validates whether a string is a safe, supported image Data URL.
 */
export function isValidLogoDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/i.test(value.trim())
  );
}

function renderImageToPngDataUrl(
  img: HTMLImageElement,
  maxDimension: number
): string {
  const rawWidth = img.naturalWidth || img.width || maxDimension;
  const rawHeight = img.naturalHeight || img.height || maxDimension;
  const scale = Math.min(1, maxDimension / Math.max(rawWidth, rawHeight));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rawWidth * scale));
  canvas.height = Math.max(1, Math.round(rawHeight * scale));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar kanvas.');
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/**
 * Converts any uploaded school logo file (PNG, JPG, WebP, SVG) into a
 * self-contained, production-safe PNG Data URL (max 256px) so it works cleanly
 * across UI headers, Student ID cards, jsPDF reports, localStorage, and deployed DB sync.
 */
export function processSchoolLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const isImageType =
      file.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|svg)$/i.test(file.name);

    if (!isImageType) {
      reject(
        new Error(
          'Format logo tidak didukung. Gunakan file PNG, JPG, WebP, atau SVG.'
        )
      );
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Ukuran file logo terlalu besar (maksimal 10 MB).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      reject(new Error('Gagal membaca file logo yang dipilih.'));
    };
    reader.onload = () => {
      const rawDataUrl =
        typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('File logo kosong atau rusak.'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          let pngUrl = renderImageToPngDataUrl(img, LOGO_MAX_DIMENSION_PX);
          if (pngUrl.length > LOGO_MAX_DATA_URL_LENGTH) {
            pngUrl = renderImageToPngDataUrl(img, LOGO_FALLBACK_DIMENSION_PX);
          }
          resolve(pngUrl);
        } catch (err) {
          reject(
            err instanceof Error
              ? err
              : new Error('Gagal mengonversi logo ke format PNG.')
          );
        }
      };
      img.onerror = () => {
        reject(
          new Error(
            'File gambar tidak dapat dibuka. Pastikan file logo valid.'
          )
        );
      };
      img.src = rawDataUrl;
    };

    reader.readAsDataURL(file);
  });
}
