import type { MainState, Note, TaskCard, TaskGroup, WallpaperBlob } from './index';

export const BACKUP_FORMAT = 'stacktasks-export';
export const BACKUP_VERSION = 1;
export const BACKUP_BLOB_WARNING_BYTES = 1024 * 1024;

export interface BackupWallpaperBlob {
  id: string;
  mime: string;
  updated_at: string;
  data_base64: string;
}

export interface BackupData {
  task_groups: TaskGroup[];
  tasks: TaskCard[];
  notes: Note[];
  main_state: MainState | null;
  wallpaper_blobs?: BackupWallpaperBlob[];
}

export interface StackTasksBackup {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exported_at: string;
  app: 'stacktask-web';
  includes_wallpaper_blobs: boolean;
  data: BackupData;
}

export interface BackupImportSummary {
  groups: { added: number; updated: number; skipped: number };
  tasks: { added: number; updated: number; skipped: number };
  notes: { added: number; updated: number; skipped: number };
  wallpaperBlobs: { added: number; updated: number; skipped: number };
  mainState: 'applied' | 'kept';
  includesWallpaperBlobs: boolean;
}
