import type { Absensi } from '../types/attendance';
import { isSheetsWebhookConfigured, SHEETS_WEBHOOK_URL } from './supabase';
import { formatTimeDisplay } from '../utils/attendanceLogic';

export interface SheetsSyncResult {
  tanggal: string;
  sentCount: number;
  syncedAt: string;
}

/**
 * Batch-syncs all attendance records for a given date to Google Sheets via
 * Google Apps Script Webhook in a single POST request.
 * Uses mode: 'no-cors' and text/plain header so browser CORS never blocks Apps Script.
 */
export async function syncDailyAttendanceToSheets(
  tanggal: string,
  records: Absensi[]
): Promise<SheetsSyncResult> {
  if (!isSheetsWebhookConfigured) {
    throw new Error(
      'URL Webhook Google Sheets (VITE_SHEETS_WEBHOOK_URL) belum dikonfigurasi di environment variables.'
    );
  }

  if (records.length === 0) {
    throw new Error(
      `Tidak ada data absensi pada tanggal ${tanggal} untuk dikirim ke Google Sheets.`
    );
  }

  const payload = {
    tanggal,
    records: records.map((rec) => ({
      nisn: rec.nisn,
      nama: rec.nama,
      kelas: rec.kelas,
      tanggal: rec.tanggal,
      waktu_scan: formatTimeDisplay(rec.waktu_scan),
      jenis_absen: rec.jenis_absen,
      status: rec.status,
    })),
  };

  try {
    await fetch(SHEETS_WEBHOOK_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    return {
      tanggal,
      sentCount: records.length,
      syncedAt: formatTimeDisplay(new Date()),
    };
  } catch (err) {
    const detail =
      err instanceof Error ? err.message : 'Koneksi jaringan terputus.';
    throw new Error(
      `Gagal mengirim rekap ke Google Sheets. Periksa koneksi internet Anda. (${detail})`
    );
  }
}
