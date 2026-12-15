import { backupRepository } from '../repositories/backupRepository';
import { BACKUP_BLOB_WARNING_BYTES, type BackupImportSummary, type StackTasksBackup } from '../models/backup';
import { err, ok, validation, type ErrorCode, type Result } from '../result';

export interface BackupExportResult {
  backup: StackTasksBackup;
  json: string;
  filename: string;
  blobBytes: number;
  includesWallpaperBlobs: boolean;
}

function estimateBlobBytes(backup: StackTasksBackup): number {
  const blobs = backup.data.wallpaper_blobs ?? [];
  let total = 0;
  for (const b of blobs) {
    // base64 length approximates bytes; good enough for warning.
    total += Math.floor((b.data_base64.length * 3) / 4);
  }
  return total;
}

export const backupService = {
  async exportBackup(options: { includeWallpaperBlobs: boolean }): Promise<Result<BackupExportResult, ErrorCode>> {
    const exported = await backupRepository.exportData(options.includeWallpaperBlobs);
    if (!exported.ok) return exported;
    const blobBytes = estimateBlobBytes(exported.value);
    const json = JSON.stringify(exported.value, null, 2);
    const date = exported.value.exported_at.slice(0, 10);
    const suffix = options.includeWallpaperBlobs ? 'with-wallpapers' : 'data-only';
    return ok({
      backup: exported.value,
      json,
      filename: `stacktasks-backup-${date}-${suffix}.json`,
      blobBytes,
      includesWallpaperBlobs: options.includeWallpaperBlobs,
    });
  },

  parseBackupText(text: string): Result<StackTasksBackup, ErrorCode> {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return err(validation('Backup file is not valid JSON'));
    }
    return backupRepository.parseBackup(raw);
  },

  async importBackupText(text: string): Promise<Result<BackupImportSummary, ErrorCode>> {
    const parsed = this.parseBackupText(text);
    if (!parsed.ok) return parsed;
    return backupRepository.importData(parsed.value);
  },

  getBlobWarningBytes(): number {
    return BACKUP_BLOB_WARNING_BYTES;
  },
};
