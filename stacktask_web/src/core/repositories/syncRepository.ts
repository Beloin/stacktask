import { db } from '../db/database';
import { ok, err, dbError, type Result, type ErrorCode } from '../result';
import type { GroupSync, SyncChange, TaskCard, Note } from '../models';

export const syncRepository = {
  async getGroupSync(localGroupId: string): Promise<Result<GroupSync | undefined, ErrorCode>> {
    try { return ok(await db.group_sync.get(localGroupId)); } catch (e) { return err(dbError(String(e))); }
  },

  async putGroupSync(row: GroupSync): Promise<Result<void, ErrorCode>> {
    try { await db.group_sync.put(row); return ok(undefined); } catch (e) { return err(dbError(String(e))); }
  },

  async listGroupSync(): Promise<Result<GroupSync[], ErrorCode>> {
    try { return ok(await db.group_sync.toArray()); } catch (e) { return err(dbError(String(e))); }
  },

  async listUnsynced(groupId: string): Promise<Result<SyncChange[], ErrorCode>> {
    try {
      const rows = await db.sync_changes.where('[group_id+synced]').equals([groupId, 0]).sortBy('created_at');
      return ok(rows);
    } catch (e) { return err(dbError(String(e))); }
  },

  async markSynced(ids: string[]): Promise<Result<void, ErrorCode>> {
    if (ids.length === 0) return ok(undefined);
    try {
      await db.transaction('rw', db.sync_changes, async () => {
        for (const id of ids) await db.sync_changes.update(id, { synced: 1 });
      });
      return ok(undefined);
    } catch (e) { return err(dbError(String(e))); }
  },

  async removeChanges(ids: string[]): Promise<Result<void, ErrorCode>> {
    if (ids.length === 0) return ok(undefined);
    try {
      await db.transaction('rw', db.sync_changes, async () => {
        for (const id of ids) await db.sync_changes.delete(id);
      });
      return ok(undefined);
    } catch (e) { return err(dbError(String(e))); }
  },

  async upsertTask(task: TaskCard): Promise<Result<void, ErrorCode>> {
    try { await db.tasks.put(task); return ok(undefined); } catch (e) { return err(dbError(String(e))); }
  },
  async deleteTask(id: string): Promise<Result<void, ErrorCode>> {
    try { await db.tasks.delete(id); return ok(undefined); } catch (e) { return err(dbError(String(e))); }
  },
  async upsertNote(note: Note): Promise<Result<void, ErrorCode>> {
    try { await db.notes.put(note); return ok(undefined); } catch (e) { return err(dbError(String(e))); }
  },
  async deleteNote(id: string): Promise<Result<void, ErrorCode>> {
    try { await db.notes.delete(id); return ok(undefined); } catch (e) { return err(dbError(String(e))); }
  },

  async listDoingTaskIds(groupId: string): Promise<Result<string[], ErrorCode>> {
    try {
      const rows = await db.tasks.where('[group_id+status+position]').between([groupId, 'doing', -Infinity], [groupId, 'doing', Infinity]).sortBy('position');
      return ok(rows.map((r) => r.id));
    } catch (e) { return err(dbError(String(e))); }
  },
  async listNoteIds(groupId: string): Promise<Result<string[], ErrorCode>> {
    try {
      const rows = await db.notes.where('[group_id+position]').between([groupId, -Infinity], [groupId, Infinity]).sortBy('position');
      return ok(rows.map((r) => r.id));
    } catch (e) { return err(dbError(String(e))); }
  },
};
