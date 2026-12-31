export type SyncEntityType = 'task' | 'note' | 'order' | 'diary_entry';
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

export interface TaskWire {
  id: string;
  group_id?: string;
  title: string;
  description: string;
  tag: string;
  time_estimate: string | null;
  priority: number;
  status: 'doing' | 'done' | 'ignored';
  position: number;
  created_at: string;
}

export interface NoteWire {
  id: string;
  group_id?: string;
  title: string;
  content: string;
  position: number;
  created_at: string;
}

export interface SyncTasksSection<TTask = TaskWire> {
  added?: TTask[];
  updated?: TTask[];
  deleted?: string[];
}

export interface SyncNotesSection<TNote = NoteWire> {
  added?: TNote[];
  updated?: TNote[];
  deleted?: string[];
}

export interface SyncOrder {
  task_ids: string[];
  note_ids: string[];
}

export interface SyncRequest {
  request_id: string;
  version: number;
  tasks?: SyncTasksSection;
  notes?: SyncNotesSection;
  order?: SyncOrder;
}

export type SyncConflictKind = 'task' | 'note' | 'order' | 'diary_entry';
export type SyncConflictReason = 'concurrent_edit' | 'deleted' | 'recreated' | 'reorder';
export type DiaryConflictKind = 'diary_entry';
export type DiaryConflictReason = 'concurrent_edit' | 'deleted' | 'recreated';

export interface SyncConflict {
  kind: SyncConflictKind;
  id: string;
  reason: SyncConflictReason;
  server?: TaskWire | NoteWire | DiaryWire | SyncOrder | Record<string, unknown> | null;
}

export interface SyncResponse {
  version: number;
  tasks?: SyncTasksSection;
  notes?: SyncNotesSection;
  order?: SyncOrder;
  conflicts?: SyncConflict[];
}

export interface DiaryWire {
  id: string;
  day: string;
  content: string;
  created_at: string;
  updated_at?: string | null;
  deleted_at?: string | null;
}

export interface DiaryEntryDelta {
  added?: DiaryWire[];
  updated?: DiaryWire[];
  deleted?: string[];
}

export interface DiaryDaySync {
  day: string;
  cursor: number;
}

export interface DiarySyncRequest {
  request_id: string;
  version: number;
  entries?: DiaryEntryDelta;
}

export interface DiarySyncResponse {
  version: number;
  entries?: DiaryEntryDelta;
  conflicts?: SyncConflict[];
}

export interface GroupWire {
  id: string;
  name: string;
  created_at?: string;
}

export interface AuthUser {
  id: string;
  email?: string;
  name?: string;
}

export interface AuthTokensPair {
  access_token: string;
  refresh_token: string;
  token_type?: string;
  expires_in?: number;
}

export interface AuthTokensResponse {
  access_token: string;
  refresh_token: string;
  user?: AuthUser;
  tokens?: AuthTokensPair;
}
