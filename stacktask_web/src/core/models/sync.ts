export type SyncEntityType = 'task' | 'note' | 'order';
export type SyncChangeType = 'insert' | 'update' | 'delete';

export interface TaskChange {
  id: string;
  task_id: string | null;
  change_type: SyncChangeType | 'reorder';
  payload: string;
  timestamp: string;
}

export interface GroupSync {
  local_group_id: string;
  server_group_id: string | null;
  cursor: number;
  last_task_order: string;
  last_note_order: string;
}

export interface SyncChange {
  id: string;
  group_id: string;
  entity_id: string;
  entity_type: SyncEntityType;
  change_type: SyncChangeType;
  payload: string;
  created_at: string;
  synced: 0 | 1;
}

export interface MainState {
  key: string;
  selected_group_id: string | null;
  archive_group_filter: string | null;
}

export interface WallpaperBlob {
  id: string;
  blob: Blob;
  mime: string;
  updated_at: string;
}
