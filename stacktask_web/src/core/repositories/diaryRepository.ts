import Dexie from 'dexie';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/database';
import type { DiaryEntry, SyncChange, SyncChangeType } from '../models';
import { ok, err, dbError, type Result, type ErrorCode } from '../result';

// Diary outbox: pending diary changes ride the shared sync_changes table,
// but group_id carries the local YYYY-MM-DD day key for entity_type
// 'diary_entry' — never a group UUID. Diary has no group coupling.
async function recordDiaryChange(
  day: string,
  entityId: string,
  changeType: SyncChangeType,
  payload: unknown,
): Promise<void> {
  const change: SyncChange = {
    id: uuidv4(),
    group_id: day,
    entity_id: entityId,
    entity_type: 'diary_entry',
    change_type: changeType,
    payload: JSON.stringify(payload),
    created_at: new Date().toISOString(),
    synced: 0,
  };
  await db.sync_changes.add(change);
}

export const diaryRepository = {
  async listByDay(day: string): Promise<Result<DiaryEntry[], ErrorCode>> {
    try {
      const rows = await db.diary_entries
        .where('[day+created_at]')
        .between([day, Dexie.minKey], [day, Dexie.maxKey])
        .filter((e) => e.deleted_at == null)
        .toArray();
      rows.sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      return ok(rows);
    } catch (e) {
      return err(dbError(`Failed to list diary entries: ${String(e)}`));
    }
  },

  async insert(entry: DiaryEntry): Promise<Result<DiaryEntry, ErrorCode>> {
    try {
      await db.transaction('rw', db.diary_entries, db.sync_changes, async () => {
        await db.diary_entries.put(entry);
        await recordDiaryChange(entry.day, entry.id, 'insert', entry);
      });
      return ok(entry);
    } catch (e) {
      return err(dbError(`Failed to insert diary entry: ${String(e)}`));
    }
  },

  async update(entry: DiaryEntry): Promise<Result<DiaryEntry, ErrorCode>> {
    try {
      await db.transaction('rw', db.diary_entries, db.sync_changes, async () => {
        await db.diary_entries.put(entry);
        await recordDiaryChange(entry.day, entry.id, 'update', entry);
      });
      return ok(entry);
    } catch (e) {
      return err(dbError(`Failed to update diary entry: ${String(e)}`));
    }
  },

  async softDelete(entry: DiaryEntry): Promise<Result<void, ErrorCode>> {
    try {
      const now = new Date().toISOString();
      const tombstone = { ...entry, deleted_at: now, updated_at: now };
      await db.transaction('rw', db.diary_entries, db.sync_changes, async () => {
        await db.diary_entries.put(tombstone);
        await recordDiaryChange(entry.day, entry.id, 'delete', { id: entry.id, day: entry.day });
      });
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to delete diary entry: ${String(e)}`));
    }
  },
};
