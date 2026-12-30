import Dexie from 'dexie';
import { db } from '../db/database';
import type { DiaryEntry } from '../models';
import { ok, err, dbError, type Result, type ErrorCode } from '../result';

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
      await db.transaction('rw', db.diary_entries, async () => {
        await db.diary_entries.put(entry);
      });
      return ok(entry);
    } catch (e) {
      return err(dbError(`Failed to insert diary entry: ${String(e)}`));
    }
  },

  async update(entry: DiaryEntry): Promise<Result<DiaryEntry, ErrorCode>> {
    try {
      await db.transaction('rw', db.diary_entries, async () => {
        await db.diary_entries.put(entry);
      });
      return ok(entry);
    } catch (e) {
      return err(dbError(`Failed to update diary entry: ${String(e)}`));
    }
  },

  async softDelete(entry: DiaryEntry): Promise<Result<void, ErrorCode>> {
    try {
      const now = new Date().toISOString();
      await db.transaction('rw', db.diary_entries, async () => {
        await db.diary_entries.put({ ...entry, deleted_at: now, updated_at: now });
      });
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to delete diary entry: ${String(e)}`));
    }
  },
};
