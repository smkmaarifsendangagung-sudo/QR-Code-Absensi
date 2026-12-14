import type { AppSettings, StudentCardTemplate } from '../types/attendance';

const SETTINGS_STORAGE_KEY = 'absenqr_settings_v1';
const CARD_TEMPLATE_STORAGE_KEY = 'absenqr_card_template_v1';

export const DEFAULT_SCHOOL_NAME = "SMK Ma'arif 1 Sendang Agung";

export const DEFAULT_SETTINGS: AppSettings = {
  namaSekolah: DEFAULT_SCHOOL_NAME,
  batasTerlambat: '07:15',
  soundEnabled: true,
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

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const rawSchool =
      typeof parsed.namaSekolah === 'string' ? parsed.namaSekolah.trim() : '';
    const migratedSchool =
      !rawSchool || rawSchool === 'SMK Negeri 1 Nusantara'
        ? DEFAULT_SCHOOL_NAME
        : rawSchool;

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
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const cleaned: AppSettings = {
    namaSekolah: settings.namaSekolah.trim() || DEFAULT_SETTINGS.namaSekolah,
    batasTerlambat: /^\d{2}:\d{2}$/.test(settings.batasTerlambat)
      ? settings.batasTerlambat
      : DEFAULT_SETTINGS.batasTerlambat,
    soundEnabled: Boolean(settings.soundEnabled),
  };
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(cleaned));
  }
  return cleaned;
}

export function loadCardTemplate(fallbackSchoolName?: string): StudentCardTemplate {
  const base: StudentCardTemplate = {
    ...DEFAULT_CARD_TEMPLATE,
    namaSekolah: fallbackSchoolName?.trim() || DEFAULT_SCHOOL_NAME,
  };
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(CARD_TEMPLATE_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<StudentCardTemplate>;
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
        typeof parsed.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentColor)
          ? parsed.accentColor
          : base.accentColor,
      goldColor:
        typeof parsed.goldColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.goldColor)
          ? parsed.goldColor
          : base.goldColor,
      orientation:
        parsed.orientation === 'portrait' || parsed.orientation === 'landscape'
          ? parsed.orientation
          : base.orientation,
      logoDataUrl:
        typeof parsed.logoDataUrl === 'string' && parsed.logoDataUrl.startsWith('data:image/')
          ? parsed.logoDataUrl
          : null,
    };
  } catch {
    return base;
  }
}

export function saveCardTemplate(template: StudentCardTemplate): StudentCardTemplate {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(
        CARD_TEMPLATE_STORAGE_KEY,
        JSON.stringify(template)
      );
    } catch {
      // Ignore storage quota overflow if logo image is unexpectedly large
    }
  }
  return template;
}
