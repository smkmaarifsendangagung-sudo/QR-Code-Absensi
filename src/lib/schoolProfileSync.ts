import { isSupabaseConfigured, supabase } from './supabase';
import { isValidLogoDataUrl } from '../utils/logoImageHelper';

export interface CloudSchoolProfile {
  nama_sekolah?: string;
  batas_terlambat?: string;
  logo_data_url?: string | null;
  alamat_singkat?: string;
  kepala_sekolah?: string;
}

const DEFAULT_PROFILE_ID = 'default';

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: unknown; message?: unknown; status?: unknown };
  const code = String(errObj.code ?? '');
  const msg = String(errObj.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('pengaturan_sekolah') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

/**
 * Fetches school branding & logo from Supabase `pengaturan_sekolah` table when deployed.
 * Returns null gracefully if Supabase is unconfigured or the optional table hasn't been created yet.
 */
export async function fetchCloudSchoolProfile(): Promise<CloudSchoolProfile | null> {
  if (!isSupabaseConfigured || !supabase) return null;

  try {
    const { data, error } = await supabase
      .from('pengaturan_sekolah')
      .select(
        'nama_sekolah, batas_terlambat, logo_data_url, alamat_singkat, kepala_sekolah'
      )
      .eq('id', DEFAULT_PROFILE_ID)
      .maybeSingle();

    if (error || !data) {
      return null;
    }

    return {
      nama_sekolah:
        typeof data.nama_sekolah === 'string' && data.nama_sekolah.trim()
          ? data.nama_sekolah.trim()
          : undefined,
      batas_terlambat:
        typeof data.batas_terlambat === 'string' &&
        /^\d{2}:\d{2}$/.test(data.batas_terlambat)
          ? data.batas_terlambat
          : undefined,
      logo_data_url:
        data.logo_data_url === null
          ? null
          : isValidLogoDataUrl(data.logo_data_url)
            ? data.logo_data_url
            : undefined,
      alamat_singkat:
        typeof data.alamat_singkat === 'string'
          ? data.alamat_singkat
          : undefined,
      kepala_sekolah:
        typeof data.kepala_sekolah === 'string'
          ? data.kepala_sekolah
          : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Saves school branding & logo to Supabase `pengaturan_sekolah` so all deployed PCs/browsers stay synced.
 * Never throws if the optional table doesn't exist yet (falls back cleanly to localStorage).
 */
export async function saveCloudSchoolProfile(
  profile: CloudSchoolProfile
): Promise<{ synced: boolean; reason?: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { synced: false, reason: 'local-only' };
  }

  try {
    const payload: Record<string, unknown> = {
      id: DEFAULT_PROFILE_ID,
      updated_at: new Date().toISOString(),
    };
    if (profile.nama_sekolah !== undefined) {
      payload.nama_sekolah = profile.nama_sekolah;
    }
    if (profile.batas_terlambat !== undefined) {
      payload.batas_terlambat = profile.batas_terlambat;
    }
    if (profile.logo_data_url !== undefined) {
      payload.logo_data_url = profile.logo_data_url;
    }
    if (profile.alamat_singkat !== undefined) {
      payload.alamat_singkat = profile.alamat_singkat;
    }
    if (profile.kepala_sekolah !== undefined) {
      payload.kepala_sekolah = profile.kepala_sekolah;
    }

    const { error } = await supabase
      .from('pengaturan_sekolah')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      if (isMissingTableError(error)) {
        return { synced: false, reason: 'missing-table' };
      }
      return { synced: false, reason: error.message };
    }

    return { synced: true };
  } catch {
    return { synced: false, reason: 'network' };
  }
}
