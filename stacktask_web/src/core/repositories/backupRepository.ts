import { db } from '../db/database';
import { DEFAULT_GROUP_ID, createDefaultGroup } from '../models';
import type { BackupData, BackupImportSummary, BackupWallpaperBlob, StackTasksBackup } from '../models/backup';
import { BACKUP_FORMAT, BACKUP_VERSION } from '../models/backup';
import { ok, err, dbError, validation, type Result, type ErrorCode } from '../result';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown, field: string): Result<string, ErrorCode> {
  if (typeof value !== 'string' || value.length === 0) return err(validation(`Invalid ${field}`));
  return ok(value);
}

function asIsoString(value: unknown, field: string): Result<string, ErrorCode> {
  const s = asString(value, field);
  if (!s.ok) return s;
  if (Number.isNaN(Date.parse(s.value))) return err(validation(`Invalid ${field}`));
  return s;
}

function asNumber(value: unknown, field: string): Result<number, ErrorCode> {
  if (typeof value !== 'number' || !Number.isFinite(value)) return err(validation(`Invalid ${field}`));
  return ok(value);
}

function asBoolean(value: unknown, field: string): Result<boolean, ErrorCode> {
  if (typeof value !== 'boolean') return err(validation(`Invalid ${field}`));
  return ok(value);
}

function normalizeGroup(raw: unknown): Result<BackupData['task_groups'][number], ErrorCode> {
  if (!isRecord(raw)) return err(validation('Invalid task group'));
  const id = asString(raw.id, 'task_groups.id'); if (!id.ok) return id;
  const name = asString(raw.name, 'task_groups.name'); if (!name.ok) return name;
  const createdAt = asIsoString(raw.created_at, 'task_groups.created_at'); if (!createdAt.ok) return createdAt;
  const wallpaperUri = raw.wallpaper_uri === null || typeof raw.wallpaper_uri === 'string'
    ? ok(raw.wallpaper_uri as string | null)
    : err(validation('Invalid task_groups.wallpaper_uri'));
  if (!wallpaperUri.ok) return wallpaperUri;
  const blurEnabled = asBoolean(raw.blur_enabled ?? false, 'task_groups.blur_enabled'); if (!blurEnabled.ok) return blurEnabled;
  const blurStrength = asNumber(raw.blur_strength ?? 0, 'task_groups.blur_strength'); if (!blurStrength.ok) return blurStrength;
  const darkening = asNumber(raw.darkening ?? 0, 'task_groups.darkening'); if (!darkening.ok) return darkening;
  return ok({
    id: id.value,
    name: name.value,
    created_at: createdAt.value,
    wallpaper_uri: wallpaperUri.value,
    blur_enabled: blurEnabled.value,
    blur_strength: blurStrength.value,
    darkening: darkening.value,
  });
}

function normalizeTask(raw: unknown): Result<BackupData['tasks'][number], ErrorCode> {
  if (!isRecord(raw)) return err(validation('Invalid task'));
  const id = asString(raw.id, 'tasks.id'); if (!id.ok) return id;
  const groupId = asString(raw.group_id, 'tasks.group_id'); if (!groupId.ok) return groupId;
  const title = asString(raw.title, 'tasks.title'); if (!title.ok) return title;
  const description = typeof raw.description === 'string' ? ok(raw.description) : err(validation('Invalid tasks.description')); if (!description.ok) return description;
  const tag = asString(raw.tag, 'tasks.tag'); if (!tag.ok) return tag;
  const timeEstimate = raw.time_estimate === null || typeof raw.time_estimate === 'string'
    ? ok(raw.time_estimate as string | null)
    : err(validation('Invalid tasks.time_estimate'));
  if (!timeEstimate.ok) return timeEstimate;
  const priority = asNumber(raw.priority ?? 1, 'tasks.priority'); if (!priority.ok) return priority;
  const status = raw.status === 'doing' || raw.status === 'done' || raw.status === 'ignored'
    ? ok(raw.status)
    : err(validation('Invalid tasks.status'));
  if (!status.ok) return status;
  const position = asNumber(raw.position ?? 0, 'tasks.position'); if (!position.ok) return position;
  const createdAt = asIsoString(raw.created_at, 'tasks.created_at'); if (!createdAt.ok) return createdAt;
  return ok({
    id: id.value,
    group_id: groupId.value,
    title: title.value,
    description: description.value,
    tag: tag.value,
    time_estimate: timeEstimate.value,
    priority: priority.value,
    status: status.value as BackupData['tasks'][number]['status'],
    position: position.value,
    created_at: createdAt.value,
  });
}

function normalizeNote(raw: unknown): Result<BackupData['notes'][number], ErrorCode> {
  if (!isRecord(raw)) return err(validation('Invalid note'));
  const id = asString(raw.id, 'notes.id'); if (!id.ok) return id;
  const groupId = asString(raw.group_id, 'notes.group_id'); if (!groupId.ok) return groupId;
  const title = typeof raw.title === 'string' ? ok(raw.title) : err(validation('Invalid notes.title')); if (!title.ok) return title;
  const content = typeof raw.content === 'string' ? ok(raw.content) : err(validation('Invalid notes.content')); if (!content.ok) return content;
  const position = asNumber(raw.position ?? 0, 'notes.position'); if (!position.ok) return position;
  const createdAt = asIsoString(raw.created_at, 'notes.created_at'); if (!createdAt.ok) return createdAt;
  return ok({
    id: id.value,
    group_id: groupId.value,
    title: title.value,
    content: content.value,
    position: position.value,
    created_at: createdAt.value,
  });
}

function normalizeMainState(raw: unknown): Result<BackupData['main_state'], ErrorCode> {
  if (raw === null || raw === undefined) return ok(null);
  if (!isRecord(raw)) return err(validation('Invalid main_state'));
  const selected = raw.selected_group_id === null || typeof raw.selected_group_id === 'string'
    ? ok(raw.selected_group_id as string | null)
    : err(validation('Invalid main_state.selected_group_id'));
  if (!selected.ok) return selected;
  const archive = raw.archive_group_filter === null || typeof raw.archive_group_filter === 'string'
    ? ok(raw.archive_group_filter as string | null)
    : err(validation('Invalid main_state.archive_group_filter'));
  if (!archive.ok) return archive;
  return ok({ key: 'main', selected_group_id: selected.value, archive_group_filter: archive.value });
}

function normalizeWallpaperBlob(raw: unknown): Result<BackupWallpaperBlob, ErrorCode> {
  if (!isRecord(raw)) return err(validation('Invalid wallpaper blob'));
  const id = asString(raw.id, 'wallpaper_blobs.id'); if (!id.ok) return id;
  const mime = asString(raw.mime, 'wallpaper_blobs.mime'); if (!mime.ok) return mime;
  const updatedAt = asIsoString(raw.updated_at, 'wallpaper_blobs.updated_at'); if (!updatedAt.ok) return updatedAt;
  const data = asString(raw.data_base64, 'wallpaper_blobs.data_base64'); if (!data.ok) return data;
  return ok({ id: id.value, mime: mime.value, updated_at: updatedAt.value, data_base64: data.value });
}

function parseBase64(base64: string): Result<Uint8Array, ErrorCode> {
  try {
    const binary = fromBase64Binary(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return ok(bytes);
  } catch {
    return err(validation('Invalid wallpaper blob base64'));
  }
}

function fromBase64Binary(base64: string): string {
  if (typeof atob === 'function') return atob(base64);
  const g = globalThis as unknown as { Buffer?: { from(data: string, encoding: string): { toString(encoding: string): string } } };
  if (g.Buffer) return g.Buffer.from(base64, 'base64').toString('binary');
  throw new Error('No base64 decoder available');
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blobToArrayBuffer(blob));
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return toBase64Binary(binary);
}

function toBase64Binary(binary: string): string {
  if (typeof btoa === 'function') return btoa(binary);
  const g = globalThis as unknown as { Buffer?: { from(data: string, encoding: string): { toString(encoding: string): string } } };
  if (g.Buffer) return g.Buffer.from(binary, 'binary').toString('base64');
  throw new Error('No base64 encoder available');
}

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  const anyBlob = blob as Blob & { arrayBuffer?: () => Promise<ArrayBuffer>; bytes?: () => Promise<Uint8Array> };
  if (typeof anyBlob.arrayBuffer === 'function') {
    return await anyBlob.arrayBuffer();
  }
  if (typeof anyBlob.bytes === 'function') {
    const bytes = await anyBlob.bytes();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }
  if (typeof Response !== 'undefined') {
    try {
      return await new Response(blob as unknown as BodyInit).arrayBuffer();
    } catch {
      // fall through
    }
  }
  if (typeof FileReader !== 'undefined' && blob instanceof Blob) {
    return await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        if (result instanceof ArrayBuffer) resolve(result);
        else reject(new Error('Failed to read blob'));
      };
      reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
      reader.readAsArrayBuffer(blob);
    });
  }
  throw new Error('Cannot read blob bytes in this environment');
}

function newerWins(existingIso: string | undefined, incomingIso: string): boolean {
  if (!existingIso) return true;
  const existing = Date.parse(existingIso);
  const incoming = Date.parse(incomingIso);
  if (Number.isNaN(existing)) return true;
  if (Number.isNaN(incoming)) return false;
  return incoming > existing;
}

function ensureUniqueIds<T extends { id: string }>(items: T[], label: string): Result<void, ErrorCode> {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) return err(validation(`Duplicate ${label} id: ${item.id}`));
    seen.add(item.id);
  }
  return ok(undefined);
}

export const backupRepository = {
  async exportData(includeWallpaperBlobs: boolean): Promise<Result<StackTasksBackup, ErrorCode>> {
    try {
      const [task_groups, tasks, notes, mainState, wallpaperRows] = await Promise.all([
        db.task_groups.orderBy('created_at').toArray(),
        db.tasks.orderBy('created_at').toArray(),
        db.notes.orderBy('created_at').toArray(),
        db.main_state.get('main'),
        includeWallpaperBlobs ? db.wallpaper_blobs.toArray() : Promise.resolve([]),
      ]);

      const wallpaper_blobs: BackupWallpaperBlob[] = [];
      for (const row of wallpaperRows) {
        wallpaper_blobs.push({
          id: row.id,
          mime: row.mime,
          updated_at: row.updated_at,
          data_base64: await blobToBase64(row.blob),
        });
      }

      return ok({
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exported_at: new Date().toISOString(),
        app: 'stacktask-web',
        includes_wallpaper_blobs: includeWallpaperBlobs,
        data: {
          task_groups,
          tasks,
          notes,
          main_state: mainState ?? null,
          ...(includeWallpaperBlobs ? { wallpaper_blobs } : {}),
        },
      });
    } catch (e) {
      return err(dbError(`Failed to export backup: ${String(e)}`));
    }
  },

  parseBackup(raw: unknown): Result<StackTasksBackup, ErrorCode> {
    if (!isRecord(raw)) return err(validation('Backup file must be a JSON object'));
    if (raw.format !== BACKUP_FORMAT) return err(validation('Unsupported backup format'));
    if (raw.version !== BACKUP_VERSION) return err(validation(`Unsupported backup version: ${String(raw.version)}`));
    const exportedAt = asIsoString(raw.exported_at, 'exported_at');
    if (!exportedAt.ok) return exportedAt;
    if (!isRecord(raw.data)) return err(validation('Invalid backup data'));

    const groupsRaw = raw.data.task_groups;
    const tasksRaw = raw.data.tasks;
    const notesRaw = raw.data.notes;
    if (!Array.isArray(groupsRaw) || !Array.isArray(tasksRaw) || !Array.isArray(notesRaw)) {
      return err(validation('Backup data must include task_groups, tasks, and notes arrays'));
    }

    const groups: BackupData['task_groups'] = [];
    for (const item of groupsRaw) {
      const normalized = normalizeGroup(item);
      if (!normalized.ok) return normalized;
      groups.push(normalized.value);
    }
    const tasks: BackupData['tasks'] = [];
    for (const item of tasksRaw) {
      const normalized = normalizeTask(item);
      if (!normalized.ok) return normalized;
      tasks.push(normalized.value);
    }
    const notes: BackupData['notes'] = [];
    for (const item of notesRaw) {
      const normalized = normalizeNote(item);
      if (!normalized.ok) return normalized;
      notes.push(normalized.value);
    }
    const mainState = normalizeMainState(raw.data.main_state);
    if (!mainState.ok) return mainState;

    let wallpaperBlobs: BackupWallpaperBlob[] | undefined;
    if (raw.data.wallpaper_blobs !== undefined) {
      if (!Array.isArray(raw.data.wallpaper_blobs)) return err(validation('Invalid wallpaper_blobs'));
      wallpaperBlobs = [];
      for (const item of raw.data.wallpaper_blobs) {
        const normalized = normalizeWallpaperBlob(item);
        if (!normalized.ok) return normalized;
        wallpaperBlobs.push(normalized.value);
      }
    }

    const uniqueGroups = ensureUniqueIds(groups, 'task_group'); if (!uniqueGroups.ok) return uniqueGroups;
    const uniqueTasks = ensureUniqueIds(tasks, 'task'); if (!uniqueTasks.ok) return uniqueTasks;
    const uniqueNotes = ensureUniqueIds(notes, 'note'); if (!uniqueNotes.ok) return uniqueNotes;
    if (wallpaperBlobs) {
      const uniqueBlobs = ensureUniqueIds(wallpaperBlobs, 'wallpaper_blob'); if (!uniqueBlobs.ok) return uniqueBlobs;
    }

    const groupIds = new Set(groups.map((g) => g.id));
    groupIds.add(DEFAULT_GROUP_ID);
    for (const task of tasks) {
      if (!groupIds.has(task.group_id)) return err(validation(`Task ${task.id} references missing group ${task.group_id}`));
    }
    for (const note of notes) {
      if (!groupIds.has(note.group_id)) return err(validation(`Note ${note.id} references missing group ${note.group_id}`));
    }

    return ok({
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exported_at: exportedAt.value,
      app: 'stacktask-web',
      includes_wallpaper_blobs: raw.includes_wallpaper_blobs === true,
      data: {
        task_groups: groups,
        tasks,
        notes,
        main_state: mainState.value,
        ...(wallpaperBlobs ? { wallpaper_blobs: wallpaperBlobs } : {}),
      },
    });
  },

  async importData(backup: StackTasksBackup): Promise<Result<BackupImportSummary, ErrorCode>> {
    const parsed = this.parseBackup(backup);
    if (!parsed.ok) return parsed;
    const data = parsed.value.data;

    const summary: BackupImportSummary = {
      groups: { added: 0, updated: 0, skipped: 0 },
      tasks: { added: 0, updated: 0, skipped: 0 },
      notes: { added: 0, updated: 0, skipped: 0 },
      wallpaperBlobs: { added: 0, updated: 0, skipped: 0 },
      mainState: 'kept',
      includesWallpaperBlobs: !!data.wallpaper_blobs,
    };

    try {
      await db.transaction('rw', [db.task_groups, db.tasks, db.notes, db.main_state, db.wallpaper_blobs], async () => {
        const defaultGroup = (await db.task_groups.get(DEFAULT_GROUP_ID)) ?? createDefaultGroup();

        for (const incoming of data.task_groups) {
          if (incoming.id === DEFAULT_GROUP_ID) {
            summary.groups.skipped += 1;
            continue;
          }
          const existing = await db.task_groups.get(incoming.id);
          if (!existing) {
            await db.task_groups.put(incoming);
            summary.groups.added += 1;
            continue;
          }
          if (newerWins(existing.created_at, incoming.created_at)) {
            await db.task_groups.put(incoming);
            summary.groups.updated += 1;
          } else {
            summary.groups.skipped += 1;
          }
        }

        await db.task_groups.put(defaultGroup);

        const groupIds = new Set((await db.task_groups.toArray()).map((g) => g.id));
        groupIds.add(DEFAULT_GROUP_ID);

        for (const incoming of data.tasks) {
          if (!groupIds.has(incoming.group_id)) throw new Error(`Task ${incoming.id} references missing group ${incoming.group_id}`);
          const existing = await db.tasks.get(incoming.id);
          if (!existing) {
            await db.tasks.put(incoming);
            summary.tasks.added += 1;
            continue;
          }
          if (newerWins(existing.created_at, incoming.created_at)) {
            await db.tasks.put(incoming);
            summary.tasks.updated += 1;
          } else {
            summary.tasks.skipped += 1;
          }
        }

        for (const incoming of data.notes) {
          if (!groupIds.has(incoming.group_id)) throw new Error(`Note ${incoming.id} references missing group ${incoming.group_id}`);
          const existing = await db.notes.get(incoming.id);
          if (!existing) {
            await db.notes.put(incoming);
            summary.notes.added += 1;
            continue;
          }
          if (newerWins(existing.created_at, incoming.created_at)) {
            await db.notes.put(incoming);
            summary.notes.updated += 1;
          } else {
            summary.notes.skipped += 1;
          }
        }

        if (data.wallpaper_blobs) {
          for (const incoming of data.wallpaper_blobs) {
            const decoded = parseBase64(incoming.data_base64);
            if (!decoded.ok) throw new Error(decoded.error.message);
            const existing = await db.wallpaper_blobs.get(incoming.id);
            const blob = new Blob([decoded.value as BlobPart], { type: incoming.mime });
            if (!existing) {
              await db.wallpaper_blobs.put({ id: incoming.id, mime: incoming.mime, updated_at: incoming.updated_at, blob });
              summary.wallpaperBlobs.added += 1;
              continue;
            }
            if (newerWins(existing.updated_at, incoming.updated_at)) {
              await db.wallpaper_blobs.put({ id: incoming.id, mime: incoming.mime, updated_at: incoming.updated_at, blob });
              summary.wallpaperBlobs.updated += 1;
            } else {
              summary.wallpaperBlobs.skipped += 1;
            }
          }
        }

        if (data.main_state) {
          const existing = await db.main_state.get('main');
          if (!existing) {
            await db.main_state.put(data.main_state);
            summary.mainState = 'applied';
          } else {
            const selectedValid = data.main_state.selected_group_id == null || groupIds.has(data.main_state.selected_group_id);
            const archiveValid = data.main_state.archive_group_filter == null || groupIds.has(data.main_state.archive_group_filter);
            await db.main_state.put({
              key: 'main',
              selected_group_id: selectedValid ? data.main_state.selected_group_id : existing.selected_group_id,
              archive_group_filter: archiveValid ? data.main_state.archive_group_filter : existing.archive_group_filter,
            });
            summary.mainState = 'applied';
          }
        }

        const finalState = await db.main_state.get('main');
        if (!finalState) {
          await db.main_state.put({ key: 'main', selected_group_id: DEFAULT_GROUP_ID, archive_group_filter: null });
        } else {
          const selectedValid = finalState.selected_group_id != null && groupIds.has(finalState.selected_group_id);
          const archiveValid = finalState.archive_group_filter == null || groupIds.has(finalState.archive_group_filter);
          if (!selectedValid || !archiveValid) {
            await db.main_state.put({
              key: 'main',
              selected_group_id: selectedValid ? finalState.selected_group_id : DEFAULT_GROUP_ID,
              archive_group_filter: archiveValid ? finalState.archive_group_filter : null,
            });
          }
        }
      });
      return ok(summary);
    } catch (e) {
      const message = String(e);
      if (message.includes('Invalid') || message.includes('missing group') || message.includes('Unsupported') || message.includes('Duplicate')) {
        return err(validation(message.replace(/^Error:\s*/, '')));
      }
      return err(dbError(`Failed to import backup: ${message}`));
    }
  },
};
