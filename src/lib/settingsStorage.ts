import type { AppSettings, StudentCardTemplate } from '../types/attendance';
import { isValidLogoDataUrl } from '../utils/logoImageHelper';
import { DEFAULT_KIOSK_PIN, sanitizeKioskPin } from '../utils/scannerPayload';

const SETTINGS_STORAGE_KEY = 'absenqr_settings_v1';
const CARD_TEMPLATE_STORAGE_KEY = 'absenqr_card_template_v1';
const KIOSK_LOCKED_STORAGE_KEY = 'absenqr_kiosk_locked_v1';

export const DEFAULT_SCHOOL_NAME = "SMK Ma'arif 1 Sendang Agung";

export const DEFAULT_SETTINGS: AppSettings = {
  namaSekolah: DEFAULT_SCHOOL_NAME,
  batasTerlambat: '07:15',
  soundEnabled: true,
  logoDataUrl: null,
  kioskPin: DEFAULT_KIOSK_PIN,
};

export const DEFAULT_CARD_TEMPLATE: StudentCardTemplate = {
  namaSekolah: DEFAULT_SCHOOL_NAME,
  alamatSingkat: 'Sendang Agung, Lampung Tengah · Telp. (0725) —',
  tahunAjaran: '2026/2027',
  kepalaSekolah: '',
  accentColor: '#0F2A5F',
  goldColor: '#D4AF37',
  orientation: 'landscape',
  logoDataUrl: null,
};

function readLegacyCardLogo(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CARD_TEMPLATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudentCardTemplate>;
    return isValidLogoDataUrl(parsed.logoDataUrl) ? parsed.logoDataUrl : null;
  } catch {
    return null;
  }
}

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SETTINGS,
        logoDataUrl: readLegacyCardLogo(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const rawSchool =
      typeof parsed.namaSekolah === 'string' ? parsed.namaSekolah.trim() : '';
    const migratedSchool =
      !rawSchool || rawSchool === 'SMK Negeri 1 Nusantara'
        ? DEFAULT_SCHOOL_NAME
        : rawSchool;

    const logoFromSettings =
      parsed.logoDataUrl === null
        ? null
        : isValidLogoDataUrl(parsed.logoDataUrl)
          ? parsed.logoDataUrl
          : undefined;

    return {
      namaSekolah: migratedSchool,
      batasTerlambat:
        typeof parsed.batasTerlambat === 'string' &&
        /^\d{2}:\d{2}$/.test(parsed.batasTerlambat)
          ? parsed.batasTerlambat
          : DEFAULT_SETTINGS.batasTerlambat,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean'
          ? parsed.soundEnabled
          : DEFAULT_SETTINGS.soundEnabled,
      logoDataUrl:
        logoFromSettings !== undefined
          ? logoFromSettings
          : readLegacyCardLogo(),
      kioskPin:
        typeof parsed.kioskPin === 'string' && parsed.kioskPin.trim()
          ? sanitizeKioskPin(parsed.kioskPin)
          : DEFAULT_KIOSK_PIN,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const cleanedLogo = isValidLogoDataUrl(settings.logoDataUrl)
    ? settings.logoDataUrl
    : null;

  const cleaned: AppSettings = {
    namaSekolah: settings.namaSekolah.trim() || DEFAULT_SETTINGS.namaSekolah,
    batasTerlambat: /^\d{2}:\d{2}$/.test(settings.batasTerlambat)
      ? settings.batasTerlambat
      : DEFAULT_SETTINGS.batasTerlambat,
    soundEnabled: Boolean(settings.soundEnabled),
    logoDataUrl: cleanedLogo,
    kioskPin: sanitizeKioskPin(settings.kioskPin),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // Ignore storage quota overflow if unexpected
    }

    // Keep card template's logo and school name synchronized
    try {
      const existingCard = loadCardTemplate(cleaned.namaSekolah);
      window.localStorage.setItem(
        CARD_TEMPLATE_STORAGE_KEY,
        JSON.stringify({
          ...existingCard,
          namaSekolah: cleaned.namaSekolah,
          logoDataUrl: cleanedLogo,
        })
      );
    } catch {
      // Ignore quota overflow
    }
  }
  return cleaned;
}

export function loadCardTemplate(
  fallbackSchoolName?: string,
  fallbackLogoDataUrl?: string | null
): StudentCardTemplate {
  const base: StudentCardTemplate = {
    ...DEFAULT_CARD_TEMPLATE,
    namaSekolah: fallbackSchoolName?.trim() || DEFAULT_SCHOOL_NAME,
    logoDataUrl: isValidLogoDataUrl(fallbackLogoDataUrl)
      ? fallbackLogoDataUrl
      : null,
  };
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(CARD_TEMPLATE_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<StudentCardTemplate>;
    const parsedLogo =
      parsed.logoDataUrl === null
        ? null
        : isValidLogoDataUrl(parsed.logoDataUrl)
          ? parsed.logoDataUrl
          : base.logoDataUrl;

    return {
      namaSekolah:
        typeof parsed.namaSekolah === 'string' && parsed.namaSekolah.trim()
          ? parsed.namaSekolah.trim()
          : base.namaSekolah,
      alamatSingkat:
        typeof parsed.alamatSingkat === 'string'
          ? parsed.alamatSingkat
          : base.alamatSingkat,
      tahunAjaran:
        typeof parsed.tahunAjaran === 'string' && parsed.tahunAjaran.trim()
          ? parsed.tahunAjaran.trim()
          : base.tahunAjaran,
      kepalaSekolah:
        typeof parsed.kepalaSekolah === 'string'
          ? parsed.kepalaSekolah
          : base.kepalaSekolah,
      accentColor:
        typeof parsed.accentColor === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor)
          ? parsed.accentColor
          : base.accentColor,
      goldColor:
        typeof parsed.goldColor === 'string' &&
        /^#[0-9a-fA-F]{6}$/.test(parsed.goldColor)
          ? parsed.goldColor
          : base.goldColor,
      orientation:
        parsed.orientation === 'portrait' || parsed.orientation === 'landscape'
          ? parsed.orientation
          : base.orientation,
      logoDataUrl:
        fallbackLogoDataUrl !== undefined ? base.logoDataUrl : parsedLogo,
    };
  } catch {
    return base;
  }
}

export function saveCardTemplate(template: StudentCardTemplate): StudentCardTemplate {
  const cleanedLogo = isValidLogoDataUrl(template.logoDataUrl)
    ? template.logoDataUrl
    : null;
  const normalized: StudentCardTemplate = {
    ...template,
    logoDataUrl: cleanedLogo,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        CARD_TEMPLATE_STORAGE_KEY,
        JSON.stringify(normalized)
      );
    } catch {
      // Ignore storage quota overflow if logo image is unexpectedly large
    }
  }
  return normalized;
}

export function loadKioskLocked(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(KIOSK_LOCKED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveKioskLocked(locked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (locked) {
      window.localStorage.setItem(KIOSK_LOCKED_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(KIOSK_LOCKED_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}
