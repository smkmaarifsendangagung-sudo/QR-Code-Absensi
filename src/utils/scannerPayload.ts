export const DEFAULT_KIOSK_PIN = '1234';
export const KIOSK_RESULT_AUTO_CLEAR_MS = 4000;

/**
 * Extracts a clean student NISN from a scanned QR payload.
 * Handles plain NISN ("0071234501"), USB scanner trailing CR/LF,
 * or prefixed strings like "NISN:0071234501" while preserving leading zeroes.
 */
export function extractNisnFromQrPayload(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.replace(/[\r\n\t]+/g, ' ').trim();
  if (!text) return '';

  // Strip optional "NISN:" or "nisn=" prefix
  text = text.replace(/^nisn\s*[:=]\s*/i, '').trim();

  // If payload contains URL-like segments, take the last non-empty token
  if (/^https?:\/\//i.test(text)) {
    const parts = text.split(/[/?&#=]+/).filter(Boolean);
    const lastNumeric = [...parts].reverse().find((p) => /^\d{4,20}$/.test(p));
    if (lastNumeric) return lastNumeric;
  }

  return text.replace(/\s+/g, '');
}

/**
 * Checks whether a KeyboardEvent.key represents a valid printable QR character
 * from a USB/Wireless HID barcode/QR scanner.
 */
export function isPrintableScannerChar(key: string): boolean {
  return key.length === 1 && /^[a-zA-Z0-9._:/=-]$/.test(key);
}

/**
 * Avoids hijacking keyboard input when the user is actively typing inside a form field.
 */
export function shouldIgnoreGlobalKeyTarget(
  tagName: string | undefined,
  isContentEditable: boolean = false
): boolean {
  if (isContentEditable) return true;
  if (!tagName) return false;
  const upper = tagName.toUpperCase();
  return upper === 'INPUT' || upper === 'TEXTAREA' || upper === 'SELECT';
}

/**
 * Sanitizes Admin Kiosk exit PIN to 4-8 numeric digits (defaults to 1234).
 */
export function sanitizeKioskPin(raw: string): string {
  const digitsOnly = String(raw ?? '').replace(/\D+/g, '');
  if (digitsOnly.length < 4) return DEFAULT_KIOSK_PIN;
  return digitsOnly.slice(0, 8);
}

/**
 * Verifies user-entered PIN against the configured Kiosk exit PIN.
 */
export function verifyKioskPin(inputPin: string, configuredPin: string): boolean {
  const expected = sanitizeKioskPin(configuredPin);
  const actual = String(inputPin ?? '').trim();
  return actual.length > 0 && actual === expected;
}
