import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/database';
import { groupRepository } from '../repositories/groupRepository';
import { syncRepository } from '../repositories/syncRepository';
import { authStore } from '../auth/authStore';
import { createSyncClient, SyncClient } from './syncClient';
import { getTabCoordinator } from './tabCoordinator';
import { ok, err, authError, validation, type Result, type ErrorCode } from '../result';
import { DEFAULT_GROUP_ID, DEFAULT_GROUP_NAME, type TaskCard, type Note, type TaskGroup, type SyncChange, type SyncRequest, type SyncResponse, type SyncConflict, type TaskWire, type NoteWire, type DiaryEntry, type DiaryWire, type DiarySyncRequest, type DiarySyncResponse, formatLocalDay, isValidDay } from '../models';

export type SyncStatus = 'signed_out' | 'idle' | 'syncing' | 'synced' | 'failed' | 'local_only' | 'offline' | 'retrying';

export interface SyncState {
  status: SyncStatus;
  message: string;
  conflicts: SyncConflict[];
  lastSyncedAt: string | null;
  isLeader: boolean;
  online: boolean;
  pendingRetryAt: string | null;
}

function sameOrder(a: string[], b: string[]) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function parseOrder(raw: string | undefined): string[] {
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}

function asTaskWire(change: SyncChange): TaskCard | null {
  try { return JSON.parse(change.payload) as TaskCard; } catch { return null; }
}
function asNoteWire(change: SyncChange): Note | null {
  try { return JSON.parse(change.payload) as Note; } catch { return null; }
}
function asDiaryWire(change: SyncChange): DiaryWire | null {
  try { return JSON.parse(change.payload) as DiaryWire; } catch { return null; }
}

function taskFromWire(w: TaskWire, groupId: string): TaskCard {
  return {
    id: w.id,
    group_id: groupId,
    title: w.title,
    description: w.description ?? '',
    tag: w.tag,
    time_estimate: w.time_estimate ?? null,
    priority: w.priority ?? 1,
    status: w.status,
    position: w.position ?? 0,
    created_at: w.created_at,
  };
}
function noteFromWire(w: NoteWire, groupId: string): Note {
  return {
    id: w.id,
    group_id: groupId,
    title: w.title,
    content: w.content ?? '',
    position: w.position ?? 0,
    created_at: w.created_at,
  };
}

function diaryFromWire(w: DiaryWire): DiaryEntry {
  return {
    id: w.id,
    day: w.day,
    content: w.content,
    created_at: w.created_at,
    updated_at: w.updated_at ?? null,
    deleted_at: w.deleted_at ?? null,
  };
}

export function foldTaskChanges(changes: SyncChange[]): { added: TaskWire[]; updated: TaskWire[]; deleted: string[] } {
  const byId = new Map<string, SyncChange>();
  for (const c of changes) {
    const prev = byId.get(c.entity_id);
    if (!prev) { byId.set(c.entity_id, c); continue; }
    if (c.change_type === 'delete') { byId.set(c.entity_id, c); continue; }
    if (prev.change_type === 'insert') { byId.set(c.entity_id, { ...c, change_type: 'insert' }); continue; }
    if (prev.change_type !== 'delete') byId.set(c.entity_id, c);
  }
  const added: TaskWire[] = [];
  const updated: TaskWire[] = [];
  const deleted: string[] = [];
  for (const [id, c] of byId) {
    if (c.change_type === 'delete') { deleted.push(id); continue; }
    const payload = asTaskWire(c);
    if (!payload) continue;
    const wire: TaskWire = { ...payload };
    if (c.change_type === 'insert') added.push(wire); else updated.push(wire);
  }
  return { added, updated, deleted };
}

export function foldNoteChanges(changes: SyncChange[]): { added: NoteWire[]; updated: NoteWire[]; deleted: string[] } {
  const byId = new Map<string, SyncChange>();
  for (const c of changes) {
    const prev = byId.get(c.entity_id);
    if (!prev) { byId.set(c.entity_id, c); continue; }
    if (c.change_type === 'delete') { byId.set(c.entity_id, c); continue; }
    if (prev.change_type === 'insert') { byId.set(c.entity_id, { ...c, change_type: 'insert' }); continue; }
    if (prev.change_type !== 'delete') byId.set(c.entity_id, c);
  }
  const added: NoteWire[] = [];
  const updated: NoteWire[] = [];
  const deleted: string[] = [];
  for (const [id, c] of byId) {
    if (c.change_type === 'delete') { deleted.push(id); continue; }
    const payload = asNoteWire(c);
    if (!payload) continue;
    const wire: NoteWire = { ...payload };
    if (c.change_type === 'insert') added.push(wire); else updated.push(wire);
  }
  return { added, updated, deleted };
}

export function foldDiaryChanges(changes: SyncChange[]): { added: DiaryWire[]; updated: DiaryWire[]; deleted: string[] } {
  const byId = new Map<string, SyncChange>();
  for (const c of changes) {
    const prev = byId.get(c.entity_id);
    if (!prev) { byId.set(c.entity_id, c); continue; }
    if (c.change_type === 'delete') { byId.set(c.entity_id, c); continue; }
    if (prev.change_type === 'insert') { byId.set(c.entity_id, { ...c, change_type: 'insert' }); continue; }
    if (prev.change_type !== 'delete') byId.set(c.entity_id, c);
  }
  const added: DiaryWire[] = [];
  const updated: DiaryWire[] = [];
  const deleted: string[] = [];
  for (const [id, c] of byId) {
    if (c.change_type === 'delete') { deleted.push(id); continue; }
    const payload = asDiaryWire(c);
    if (!payload) continue;
    const wire: DiaryWire = { ...payload };
    if (c.change_type === 'insert') added.push(wire); else updated.push(wire);
  }
  return { added, updated, deleted };
}

export interface SyncServiceOptions {
  client?: SyncClient;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  isOnline?: () => boolean;
  maxRetries?: number;
  baseRetryMs?: number;
  maxRetryMs?: number;
  onDataApplied?: () => void;
}

export class SyncService {
  private state: SyncState = { status: 'signed_out', message: 'Sign in to sync (optional)', conflicts: [], lastSyncedAt: null, isLeader: true, online: true, pendingRetryAt: null };
  private listeners = new Set<() => void>();
  private readonly client: SyncClient;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly isOnline: () => boolean;
  private readonly maxRetries: number;
  private readonly baseRetryMs: number;
  private readonly maxRetryMs: number;
  private readonly onDataApplied?: () => void;
  private syncPromise: Promise<Result<void, ErrorCode>> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryAttempt = 0;
  private pendingRetry = false;

  constructor(options: SyncServiceOptions | SyncClient = {}) {
    const opts: SyncServiceOptions = options instanceof SyncClient ? { client: options } : options;
    this.client = opts.client ?? createSyncClient();
    this.now = opts.now ?? (() => Date.now());
    this.sleep = opts.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.isOnline = opts.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
    this.maxRetries = opts.maxRetries ?? 4;
    this.baseRetryMs = opts.baseRetryMs ?? 500;
    this.maxRetryMs = opts.maxRetryMs ?? 8000;
    this.onDataApplied = opts.onDataApplied;
    this.state.online = this.isOnline();
  }

  getState() { return this.state; }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  private setState(patch: Partial<SyncState>) { this.state = { ...this.state, ...patch }; for (const l of this.listeners) l(); }

  setLeader(isLeader: boolean) {
    this.setState({ isLeader, message: isLeader ? this.state.message : (authStore.isSignedIn() ? 'Follower tab. Leader handles sync.' : this.state.message) });
  }

  handleOnline() {
    this.setState({ online: true });
    if (!authStore.isSignedIn()) return;
    if (!this.state.isLeader) {
      this.setState({ message: 'Online. Leader tab will sync.' });
      return;
    }
    this.setState({ status: 'syncing', message: 'Online. Syncing...' });
    void this.syncAll();
  }

  handleOffline() {
    this.clearRetryTimer();
    this.pendingRetry = false;
    this.setState({ online: false, pendingRetryAt: null, status: authStore.isSignedIn() ? 'offline' : 'signed_out', message: authStore.isSignedIn() ? 'Offline. Changes saved locally. Will retry when online.' : 'Offline. Local-only mode.' });
  }

  notifyDataChanged() {
    getTabCoordinator().notifyDataChanged();
  }

  private clearRetryTimer() {
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
  }

  private scheduleRetry(reason: string) {
    if (!authStore.isSignedIn() || !this.state.isLeader) return;
    if (!this.isOnline()) {
      this.setState({ status: 'offline', online: false, pendingRetryAt: null, message: 'Offline. Changes saved locally. Will retry when online.' });
      return;
    }
    if (this.retryAttempt >= this.maxRetries) {
      this.pendingRetry = false;
      this.setState({ status: 'failed', pendingRetryAt: null, message: `${reason} Retry limit reached. Use Sync now.` });
      return;
    }
    const delay = Math.min(this.maxRetryMs, this.baseRetryMs * (2 ** this.retryAttempt));
    this.retryAttempt += 1;
    const pendingRetryAt = new Date(this.now() + delay).toISOString();
    this.pendingRetry = true;
    this.setState({ status: 'retrying', pendingRetryAt, message: `${reason} Retrying in ${Math.ceil(delay / 1000)}s.` });
    this.clearRetryTimer();
    const run = () => {
      this.retryTimer = null;
      this.pendingRetry = false;
      void this.syncAll();
    };
    // Use timer so real/browser and fake-timer tests both observe retry.
    this.retryTimer = setTimeout(run, delay);
  }

  private async authorized<T>(fn: (token: string) => Promise<Result<T, ErrorCode>>): Promise<Result<T, ErrorCode>> {
    const token = await this.ensureAccessToken();
    if (!token) return err(authError('Not signed in', 401));
    return fn(token);
  }

  async ensureAccessToken(): Promise<string | null> {
    const current = authStore.getAccessToken();
    if (current) return current;
    return this.refreshAccessToken();
  }

  async refreshAccessToken(): Promise<string | null> {
    const refreshToken = authStore.getRefreshToken();
    if (!refreshToken) {
      authStore.clearSession();
      this.setState({ status: 'signed_out', message: 'Sign in to sync (optional)' });
      return null;
    }
    const res = await this.client.refresh(refreshToken);
    if (!res.ok) {
      authStore.clearSession();
      this.setState({ status: 'local_only', message: 'Signed out (session expired). Local data kept.', conflicts: [] });
      return null;
    }
    authStore.setSession(res.value);
    return res.value.access_token;
  }

  async loginWithGoogleIdToken(idToken: string): Promise<Result<void, ErrorCode>> {
    this.setState({ status: 'syncing', message: 'Signing in...' });
    const res = await this.client.loginWithGoogle(idToken);
    if (!res.ok) {
      this.setState({ status: 'signed_out', message: res.error.message });
      return res;
    }
    authStore.setSession(res.value);
    if (!this.state.isLeader) {
      this.setState({ status: 'idle', message: 'Signed in. Leader tab will sync.' });
      return ok(undefined);
    }
    this.setState({ status: 'syncing', message: 'Reconciling groups...' });
    const rec = await this.reconcileGroups();
    if (!rec.ok) {
      if (rec.error.code === 'auth_error') {
        authStore.clearSession();
        this.setState({ status: 'local_only', message: 'Signed out (session expired). Local data kept.' });
        return ok(undefined);
      }
      this.setState({ status: 'failed', message: rec.error.message });
      return rec;
    }
    for (const local of rec.value.unmappedLocal) {
      const up = await this.uploadGroup(local);
      if (!up.ok) {
        if (up.error.code === 'auth_error') {
          authStore.clearSession();
          this.setState({ status: 'local_only', message: 'Signed out (session expired). Local data kept.' });
          return ok(undefined);
        }
        // continue; sync may still map later
      }
    }
    return this.syncAll({ reconcileGroups: false });
  }

  async logout(): Promise<void> {
    const refreshToken = authStore.getRefreshToken();
    if (refreshToken) await this.client.logout(refreshToken);
    authStore.clearSession();
    this.clearRetryTimer();
    this.pendingRetry = false;
    this.retryAttempt = 0;
    this.setState({ status: 'signed_out', message: 'Signed out. Local data kept.', conflicts: [], pendingRetryAt: null });
  }

  async reconcileGroups(): Promise<Result<{ unmappedLocal: TaskGroup[]; mapping: Record<string, string> }, ErrorCode>> {
    return this.authorized(async (token) => {
      const server = await this.client.listGroups(token, { retryOn401: true, onUnauthorized: () => this.refreshAccessToken() });
      if (!server.ok) return server;
      const localsRes = await groupRepository.list();
      if (!localsRes.ok) return localsRes;
      const locals = localsRes.value;
      const mapping: Record<string, string> = {};
      const serverByName = new Map(server.value.map((g) => [g.name, g]));
      const serverById = new Map(server.value.map((g) => [g.id, g]));

      await db.transaction('rw', [db.task_groups, db.group_sync, db.main_state], async () => {
        for (const sg of server.value) {
          const localById = locals.find((l) => l.id === sg.id);
          const localByName = locals.find((l) => l.name === sg.name);
          let local = localById ?? localByName;
          if (!local) {
            local = { id: sg.id, name: sg.name, created_at: sg.created_at ?? new Date().toISOString(), wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 };
            await db.task_groups.put(local);
          } else if (local.name !== sg.name && localById) {
            await db.task_groups.put({ ...local, name: sg.name });
          }
          const prev = await db.group_sync.get(local.id);
          await db.group_sync.put({ local_group_id: local.id, server_group_id: sg.id, cursor: prev?.cursor ?? 0, last_task_order: prev?.last_task_order ?? '[]', last_note_order: prev?.last_note_order ?? '[]' });
          mapping[local.id] = sg.id;
        }
        for (const local of locals) {
          const match = serverById.get(local.id) ?? serverByName.get(local.name);
          if (!match) continue;
          const prev = await db.group_sync.get(local.id);
          await db.group_sync.put({ local_group_id: local.id, server_group_id: match.id, cursor: prev?.cursor ?? 0, last_task_order: prev?.last_task_order ?? '[]', last_note_order: prev?.last_note_order ?? '[]' });
          mapping[local.id] = match.id;
        }
        const def = await db.group_sync.get(DEFAULT_GROUP_ID);
        if (!def) {
          const serverDef = serverByName.get(DEFAULT_GROUP_NAME) ?? serverById.get(DEFAULT_GROUP_ID);
          if (serverDef) await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: serverDef.id, cursor: 0, last_task_order: '[]', last_note_order: '[]' });
        }
      });

      const refreshed = await groupRepository.list();
      const refreshedLocals = refreshed.ok ? refreshed.value : locals;
      const unmappedLocal = refreshedLocals.filter((l) => !mapping[l.id]);
      return ok({ unmappedLocal, mapping });
    });
  }

  async uploadGroup(local: TaskGroup): Promise<Result<string, ErrorCode>> {
    return this.authorized(async (token) => {
      const created = await this.client.createGroup(local.name, token, { retryOn401: true, onUnauthorized: () => this.refreshAccessToken() });
      if (created.ok) {
        const prev = await syncRepository.getGroupSync(local.id);
        const prevRow = prev.ok ? prev.value : undefined;
        await syncRepository.putGroupSync({ local_group_id: local.id, server_group_id: created.value.id, cursor: prevRow?.cursor ?? 0, last_task_order: prevRow?.last_task_order ?? '[]', last_note_order: prevRow?.last_note_order ?? '[]' });
        return ok(created.value.id);
      }
      if (created.error.code === 'conflict') {
        const listed = await this.client.listGroups(token, { retryOn401: true, onUnauthorized: () => this.refreshAccessToken() });
        if (!listed.ok) return err(listed.error);
        const match = listed.value.find((g) => g.name === local.name);
        if (!match) return err({ code: 'conflict', message: 'Group name conflict but no matching server group found' });
        const prev = await syncRepository.getGroupSync(local.id);
        const prevRow = prev.ok ? prev.value : undefined;
        await syncRepository.putGroupSync({ local_group_id: local.id, server_group_id: match.id, cursor: prevRow?.cursor ?? 0, last_task_order: prevRow?.last_task_order ?? '[]', last_note_order: prevRow?.last_note_order ?? '[]' });
        return ok(match.id);
      }
      return err(created.error);
    });
  }

  async syncAll(options: { reconcileGroups?: boolean } = {}): Promise<Result<void, ErrorCode>> {
    if (!authStore.isSignedIn()) {
      this.setState({ status: 'signed_out', message: 'Sign in to sync (optional)' });
      return ok(undefined);
    }
    if (!this.state.isLeader) {
      this.setState({ status: 'idle', message: 'Follower tab. Leader handles sync.' });
      return ok(undefined);
    }
    if (!this.isOnline()) {
      this.setState({ status: 'offline', online: false, message: 'Offline. Changes saved locally. Will retry when online.', pendingRetryAt: null });
      return err({ code: 'network_error', message: 'Offline' });
    }
    if (this.syncPromise) return this.syncPromise;

    this.syncPromise = (async () => {
      this.setState({ status: 'syncing', online: true, message: this.retryAttempt > 0 ? `Syncing (retry ${this.retryAttempt}/${this.maxRetries})...` : 'Syncing...', pendingRetryAt: null });
      if (options.reconcileGroups !== false) {
        const reconcile = await this.reconcileGroups();
        if (!reconcile.ok) {
          if (reconcile.error.code === 'auth_error') {
            this.clearRetryTimer();
            this.pendingRetry = false;
            this.retryAttempt = 0;
            authStore.clearSession();
            this.setState({ status: 'local_only', message: 'Signed out (session expired). Local data kept.', pendingRetryAt: null });
            return ok(undefined);
          }
          this.handleSyncFailure(reconcile.error);
          return reconcile;
        }
      }
      const groups = await groupRepository.list();
      if (!groups.ok) { this.handleSyncFailure(groups.error); return groups; }
      for (const group of groups.value) {
        const r = await this.syncGroup(group.id);
        if (!r.ok) {
          if (r.error.code === 'auth_error') {
            this.clearRetryTimer();
            this.pendingRetry = false;
            this.retryAttempt = 0;
            this.setState({ status: 'local_only', message: 'Signed out (session expired). Local data kept.', pendingRetryAt: null });
            return ok(undefined);
          }
          this.handleSyncFailure(r.error);
          return r;
        }
      }
      const diaryDays = await this.diaryDaysToSync();
      for (const day of diaryDays) {
        const r = await this.syncDiaryDay(day);
        if (!r.ok) {
          if (r.error.code === 'auth_error') {
            this.clearRetryTimer();
            this.pendingRetry = false;
            this.retryAttempt = 0;
            this.setState({ status: 'local_only', message: 'Signed out (session expired). Local data kept.', pendingRetryAt: null });
            return ok(undefined);
          }
          this.handleSyncFailure(r.error);
          return r;
        }
      }
      this.clearRetryTimer();
      this.pendingRetry = false;
      this.retryAttempt = 0;
      this.setState({ status: 'synced', message: 'Synced', lastSyncedAt: new Date().toISOString(), online: true, pendingRetryAt: null });
      return ok(undefined);
    })().finally(() => {
      this.syncPromise = null;
    });

    return this.syncPromise;
  }

  private handleSyncFailure(error: ErrorCode) {
    const msg = error.message || 'Sync failed';
    if (error.code === 'network_error') {
      this.scheduleRetry(`Sync failed: ${msg}.`);
      return;
    }
    this.clearRetryTimer();
    this.pendingRetry = false;
    this.retryAttempt = 0;
    this.setState({ status: 'failed', message: `Sync failed: ${msg}`, pendingRetryAt: null });
  }

  async syncGroup(localGroupId: string): Promise<Result<void, ErrorCode>> {
    return this.authorized(async (token) => {
      let mapping = await syncRepository.getGroupSync(localGroupId);
      if (!mapping.ok) return mapping;
      if (!mapping.value || !mapping.value.server_group_id) {
        const localList = await groupRepository.list();
        if (!localList.ok) return localList;
        const group = localList.value.find((g) => g.id === localGroupId);
        if (!group) return err({ code: 'not_found', message: 'Local group not found' });
        const uploaded = await this.uploadGroup(group);
        if (!uploaded.ok) return err(uploaded.error);
        mapping = await syncRepository.getGroupSync(localGroupId);
        if (!mapping.ok || !mapping.value?.server_group_id) return err({ code: 'network_error', message: 'Missing server group mapping' });
      }
      const map = mapping.value;

      const unsynced = await syncRepository.listUnsynced(localGroupId);
      if (!unsynced.ok) return unsynced;
      const taskChanges = unsynced.value.filter((c) => c.entity_type === 'task');
      const noteChanges = unsynced.value.filter((c) => c.entity_type === 'note');
      const tasks = foldTaskChanges(taskChanges);
      const notes = foldNoteChanges(noteChanges);

      const doingIdsRes = await syncRepository.listDoingTaskIds(localGroupId);
      const noteIdsRes = await syncRepository.listNoteIds(localGroupId);
      if (!doingIdsRes.ok) return doingIdsRes;
      if (!noteIdsRes.ok) return noteIdsRes;
      const doingIds = doingIdsRes.value;
      const noteIds = noteIdsRes.value;
      const lastTaskOrder = parseOrder(map.last_task_order);
      const lastNoteOrder = parseOrder(map.last_note_order);
      const includeTaskOrder = !sameOrder(doingIds, lastTaskOrder);
      const includeNoteOrder = !sameOrder(noteIds, lastNoteOrder);

      const request: SyncRequest = { request_id: uuidv4(), version: map.cursor ?? 0 };
      if (tasks.added.length || tasks.updated.length || tasks.deleted.length) request.tasks = { ...(tasks.added.length ? { added: tasks.added } : {}), ...(tasks.updated.length ? { updated: tasks.updated } : {}), ...(tasks.deleted.length ? { deleted: tasks.deleted } : {}) };
      if (notes.added.length || notes.updated.length || notes.deleted.length) request.notes = { ...(notes.added.length ? { added: notes.added } : {}), ...(notes.updated.length ? { updated: notes.updated } : {}), ...(notes.deleted.length ? { deleted: notes.deleted } : {}) };
      if (includeTaskOrder || includeNoteOrder) request.order = { task_ids: doingIds, note_ids: noteIds };

      // Always call sync endpoint so server deltas are pulled even when local has no pending changes.

      const res = await this.client.syncGroup(map.server_group_id!, request, token, { retryOn401: true, onUnauthorized: () => this.refreshAccessToken() });
      if (!res.ok) return res;
      await this.applyResponse(localGroupId, map.server_group_id!, request, res.value, unsynced.value);
      this.onDataApplied?.();
      getTabCoordinator().notifyDataChanged();
      return ok(undefined);
    });
  }

  // Day-selection policy for diary sync: always sync today (the active day)
  // plus at most MAX_PENDING_DIARY_DAYS most recent days that still hold
  // pending diary changes. Older pending days stay queued in sync_changes
  // and rotate in on later syncs once newer days clear; nothing is dropped.
  private static readonly MAX_PENDING_DIARY_DAYS = 7;

  async diaryDaysToSync(): Promise<string[]> {
    const today = formatLocalDay(new Date());
    const pending = await db.sync_changes.where('entity_type').equals('diary_entry').filter((c) => c.synced === 0).toArray();
    const days = new Set<string>();
    for (const c of pending) {
      if (isValidDay(c.group_id)) days.add(c.group_id);
    }
    const recentPending = [...days].sort().reverse().slice(0, SyncService.MAX_PENDING_DIARY_DAYS);
    return [...new Set([today, ...recentPending])].sort().reverse();
  }

  async syncDiaryDay(day: string): Promise<Result<void, ErrorCode>> {
    if (!isValidDay(day)) return err(validation('Invalid day'));
    return this.authorized(async (token) => {
      const cursorRow = await db.diary_day_sync.get(day);
      const cursor = cursorRow?.cursor ?? 0;

      const unsynced = await syncRepository.listUnsynced(day);
      if (!unsynced.ok) return unsynced;
      const diaryChanges = unsynced.value.filter((c) => c.entity_type === 'diary_entry');
      const entries = foldDiaryChanges(diaryChanges);

      const request: DiarySyncRequest = { request_id: uuidv4(), version: cursor };
      if (entries.added.length || entries.updated.length || entries.deleted.length) {
        request.entries = {
          ...(entries.added.length ? { added: entries.added } : {}),
          ...(entries.updated.length ? { updated: entries.updated } : {}),
          ...(entries.deleted.length ? { deleted: entries.deleted } : {}),
        };
      }

      // Always call the day endpoint so server deltas are pulled even when the day has no pending changes.

      const res = await this.client.syncDiaryDay(day, request, token, { retryOn401: true, onUnauthorized: () => this.refreshAccessToken() });
      if (!res.ok) return res;
      await this.applyDiaryResponse(day, request, res.value, diaryChanges);
      this.onDataApplied?.();
      getTabCoordinator().notifyDataChanged();
      return ok(undefined);
    });
  }

  private async applyDiaryResponse(day: string, request: DiarySyncRequest, response: DiarySyncResponse, unsynced: SyncChange[]): Promise<void> {
    const conflicts = response.conflicts ?? [];
    const conflictedIds = new Set(conflicts.filter((c) => c.kind === 'diary_entry').map((c) => c.id));

    await db.transaction('rw', [db.diary_entries, db.sync_changes, db.diary_day_sync], async () => {
      const entries = response.entries;
      if (entries?.added) for (const e of entries.added) { if (!conflictedIds.has(e.id)) await db.diary_entries.put(diaryFromWire(e)); }
      if (entries?.updated) for (const e of entries.updated) { if (!conflictedIds.has(e.id)) await db.diary_entries.put(diaryFromWire(e)); }
      if (entries?.deleted) for (const id of entries.deleted) { if (!conflictedIds.has(id)) await db.diary_entries.delete(id); }

      const ackIds = unsynced.filter((c) => !conflictedIds.has(c.entity_id)).map((c) => c.id);
      for (const id of ackIds) await db.sync_changes.delete(id);

      const nextCursor = typeof response.version === 'number' ? response.version : (request.version ?? 0);
      await db.diary_day_sync.put({ day, cursor: nextCursor });
    });

    this.setState({ conflicts: [...conflicts, ...this.state.conflicts.filter((existing) => !conflicts.some((c) => c.kind === existing.kind && c.id === existing.id))] });
  }

  private async resolveDiaryConflict(conflict: SyncConflict, keepLocal: boolean): Promise<Result<void, ErrorCode>> {
    if (keepLocal) {
      // Keep local: pending change stays queued; next diary sync resends it with a fresh request_id.
      this.setState({ conflicts: this.state.conflicts.filter((c) => !(c.kind === 'diary_entry' && c.id === conflict.id)) });
      return ok(undefined);
    }

    await db.transaction('rw', [db.diary_entries, db.sync_changes], async () => {
      const pending = await db.sync_changes.where('[entity_id+synced]').equals([conflict.id, 0]).toArray();
      for (const p of pending) await db.sync_changes.delete(p.id);

      if (conflict.server == null) {
        await db.diary_entries.delete(conflict.id);
      } else {
        await db.diary_entries.put(diaryFromWire(conflict.server as DiaryWire));
      }
    });

    this.setState({ conflicts: this.state.conflicts.filter((c) => !(c.kind === 'diary_entry' && c.id === conflict.id)) });
    return ok(undefined);
  }

  async requestSyncFromUi(): Promise<Result<void, ErrorCode>> {
    if (!authStore.isSignedIn()) {
      this.setState({ status: 'signed_out', message: 'Sign in to sync (optional)' });
      return ok(undefined);
    }
    if (!this.state.isLeader) {
      this.setState({ message: 'Follower tab. Asked leader to sync.' });
      return ok(undefined);
    }
    if (!this.isOnline()) {
      this.setState({ status: 'offline', online: false, message: 'Offline. Changes saved locally. Will retry when online.', pendingRetryAt: null });
      return err({ code: 'network_error', message: 'Offline' });
    }
    this.clearRetryTimer();
    this.pendingRetry = false;
    this.retryAttempt = 0;
    return this.syncAll();
  }

  private async applyResponse(localGroupId: string, serverGroupId: string, request: SyncRequest, response: SyncResponse, unsynced: SyncChange[]): Promise<void> {
    const conflicts = response.conflicts ?? [];
    const conflictedTaskIds = new Set(conflicts.filter((c) => c.kind === 'task').map((c) => c.id));
    const conflictedNoteIds = new Set(conflicts.filter((c) => c.kind === 'note').map((c) => c.id));
    const hasOrderConflict = conflicts.some((c) => c.kind === 'order');

    await db.transaction('rw', [db.tasks, db.notes, db.sync_changes, db.group_sync], async () => {
      const tasks = response.tasks;
      if (tasks?.added) for (const t of tasks.added) { if (!conflictedTaskIds.has(t.id)) await db.tasks.put(taskFromWire(t, localGroupId)); }
      if (tasks?.updated) for (const t of tasks.updated) { if (!conflictedTaskIds.has(t.id)) await db.tasks.put(taskFromWire(t, localGroupId)); }
      if (tasks?.deleted) for (const id of tasks.deleted) { if (!conflictedTaskIds.has(id)) await db.tasks.delete(id); }

      const notes = response.notes;
      if (notes?.added) for (const n of notes.added) { if (!conflictedNoteIds.has(n.id)) await db.notes.put(noteFromWire(n, localGroupId)); }
      if (notes?.updated) for (const n of notes.updated) { if (!conflictedNoteIds.has(n.id)) await db.notes.put(noteFromWire(n, localGroupId)); }
      if (notes?.deleted) for (const id of notes.deleted) { if (!conflictedNoteIds.has(id)) await db.notes.delete(id); }

      if (response.order && !hasOrderConflict) {
        if (Array.isArray(response.order.task_ids)) {
          for (let i = 0; i < response.order.task_ids.length; i++) {
            const id = response.order.task_ids[i];
            const row = await db.tasks.get(id);
            if (row && row.group_id === localGroupId && row.status === 'doing') await db.tasks.put({ ...row, position: i });
          }
        }
        if (Array.isArray(response.order.note_ids)) {
          for (let i = 0; i < response.order.note_ids.length; i++) {
            const id = response.order.note_ids[i];
            const row = await db.notes.get(id);
            if (row && row.group_id === localGroupId) await db.notes.put({ ...row, position: i });
          }
        }
      }

      const ackIds = unsynced.filter((c) => {
        if (c.entity_type === 'task') return !conflictedTaskIds.has(c.entity_id);
        if (c.entity_type === 'note') return !conflictedNoteIds.has(c.entity_id);
        return !hasOrderConflict;
      }).map((c) => c.id);
      for (const id of ackIds) await db.sync_changes.delete(id);

      const nextCursor = typeof response.version === 'number' ? response.version : (request.version ?? 0);
      const prev = await db.group_sync.get(localGroupId);
      await db.group_sync.put({
        local_group_id: localGroupId,
        server_group_id: serverGroupId,
        cursor: nextCursor,
        last_task_order: hasOrderConflict ? JSON.stringify(parseOrder(prev?.last_task_order)) : JSON.stringify(response.order?.task_ids ?? request.order?.task_ids ?? parseOrder(prev?.last_task_order)),
        last_note_order: hasOrderConflict ? JSON.stringify(parseOrder(prev?.last_note_order)) : JSON.stringify(response.order?.note_ids ?? request.order?.note_ids ?? parseOrder(prev?.last_note_order)),
      });
    });

    this.setState({ conflicts: [...conflicts, ...this.state.conflicts.filter((existing) => !conflicts.some((c) => c.kind === existing.kind && c.id === existing.id))] });
  }

  async resolveConflict(conflict: SyncConflict, keepLocal: boolean): Promise<Result<void, ErrorCode>> {
    if (conflict.kind === 'diary_entry') return this.resolveDiaryConflict(conflict, keepLocal);
    let localGroupId: string | null = null;
    if (conflict.kind === 'task') {
      const t = await db.tasks.get(conflict.id);
      if (t) localGroupId = t.group_id;
      else {
        const server = conflict.server as TaskWire | undefined;
        if (server?.group_id) localGroupId = server.group_id;
      }
    } else if (conflict.kind === 'note') {
      const n = await db.notes.get(conflict.id);
      if (n) localGroupId = n.group_id;
      else {
        const server = conflict.server as NoteWire | undefined;
        if (server?.group_id) localGroupId = server.group_id;
      }
    }
    if (!localGroupId) {
      const change = await db.sync_changes.filter((c) => c.entity_id === conflict.id && c.synced === 0).first();
      localGroupId = change?.group_id ?? null;
    }
    if (!localGroupId) {
      const maps = await syncRepository.listGroupSync();
      localGroupId = maps.ok && maps.value[0] ? maps.value[0].local_group_id : DEFAULT_GROUP_ID;
    }

    if (keepLocal) {
      if (conflict.kind === 'order') {
        // Keep local order: mark local order as baseline so next sync sends local order as new intent.
        const map = await syncRepository.getGroupSync(localGroupId);
        if (map.ok && map.value) {
          const doingIds = await syncRepository.listDoingTaskIds(localGroupId);
          const noteIds = await syncRepository.listNoteIds(localGroupId);
          if (doingIds.ok && noteIds.ok) {
            await syncRepository.putGroupSync({
              ...map.value,
              last_task_order: '[]',
              last_note_order: '[]',
            });
          }
        }
      }
      this.setState({ conflicts: this.state.conflicts.filter((c) => !(c.kind === conflict.kind && c.id === conflict.id)) });
      return ok(undefined);
    }

    await db.transaction('rw', [db.tasks, db.notes, db.sync_changes, db.group_sync], async () => {
      const pending = await db.sync_changes.where('[entity_id+synced]').equals([conflict.id, 0]).toArray();
      for (const p of pending) await db.sync_changes.delete(p.id);

      if (conflict.server == null) {
        if (conflict.kind === 'task') await db.tasks.delete(conflict.id);
        if (conflict.kind === 'note') await db.notes.delete(conflict.id);
      } else if (conflict.kind === 'task') {
        await db.tasks.put(taskFromWire(conflict.server as TaskWire, localGroupId!));
      } else if (conflict.kind === 'note') {
        await db.notes.put(noteFromWire(conflict.server as NoteWire, localGroupId!));
      } else if (conflict.kind === 'order') {
        const order = conflict.server as any;
        if (Array.isArray(order?.task_ids)) {
          for (let i = 0; i < order.task_ids.length; i++) {
            const row = await db.tasks.get(order.task_ids[i]);
            if (row && row.group_id === localGroupId) await db.tasks.put({ ...row, position: i });
          }
        }
        if (Array.isArray(order?.note_ids)) {
          for (let i = 0; i < order.note_ids.length; i++) {
            const row = await db.notes.get(order.note_ids[i]);
            if (row && row.group_id === localGroupId) await db.notes.put({ ...row, position: i });
          }
        }
        const prev = await db.group_sync.get(localGroupId!);
        if (prev) {
          await db.group_sync.put({
            ...prev,
            last_task_order: JSON.stringify(order?.task_ids ?? parseOrder(prev.last_task_order)),
            last_note_order: JSON.stringify(order?.note_ids ?? parseOrder(prev.last_note_order)),
          });
        }
      }
    });

    this.setState({ conflicts: this.state.conflicts.filter((c) => !(c.kind === conflict.kind && c.id === conflict.id)) });
    return ok(undefined);
  }
}

export const syncService = new SyncService();
