import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/database';
import type { Note, SyncChange } from '../models';
import { ok, err, dbError, type Result, type ErrorCode } from '../result';

async function recordNoteChange(
  groupId: string,
  entityId: string,
  changeType: SyncChange['change_type'],
  payload: unknown,
): Promise<void> {
  const change: SyncChange = {
    id: uuidv4(),
    group_id: groupId,
    entity_id: entityId,
    entity_type: 'note',
    change_type: changeType,
    payload: JSON.stringify(payload),
    created_at: new Date().toISOString(),
    synced: 0,
  };
  await db.sync_changes.add(change);
}

export const noteRepository = {
  async listByGroup(groupId: string): Promise<Result<Note[], ErrorCode>> {
    try {
      const rows = await db.notes
        .where('[group_id+position]')
        .between([groupId, -Infinity], [groupId, Infinity])
        .sortBy('position');
      return ok(rows);
    } catch (e) {
      return err(dbError(`Failed to list notes: ${String(e)}`));
    }
  },

  async create(groupId: string, title: string, content: string): Promise<Result<Note, ErrorCode>> {
    try {
      const existing = await db.notes.where('group_id').equals(groupId).toArray();
      const position = existing.length === 0 ? 0 : Math.max(...existing.map((n) => n.position)) + 1;
      const note: Note = {
        id: uuidv4(),
        group_id: groupId,
        title: title.trim() || 'Untitled',
        content,
        position,
        created_at: new Date().toISOString(),
      };
      await db.transaction('rw', db.notes, db.sync_changes, async () => {
        await db.notes.put(note);
        await recordNoteChange(groupId, note.id, 'insert', note);
      });
      return ok(note);
    } catch (e) {
      return err(dbError(`Failed to create note: ${String(e)}`));
    }
  },

  async update(note: Note): Promise<Result<Note, ErrorCode>> {
    try {
      await db.transaction('rw', db.notes, db.sync_changes, async () => {
        await db.notes.put(note);
        await recordNoteChange(note.group_id, note.id, 'update', note);
      });
      return ok(note);
    } catch (e) {
      return err(dbError(`Failed to update note: ${String(e)}`));
    }
  },

  async remove(note: Note): Promise<Result<void, ErrorCode>> {
    try {
      await db.transaction('rw', db.notes, db.sync_changes, async () => {
        await db.notes.delete(note.id);
        await recordNoteChange(note.group_id, note.id, 'delete', { id: note.id, group_id: note.group_id });
      });
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to delete note: ${String(e)}`));
    }
  },

  async reorder(groupId: string, orderedIds: string[]): Promise<Result<void, ErrorCode>> {
    try {
      await db.transaction('rw', db.notes, db.sync_changes, async () => {
        for (let i = 0; i < orderedIds.length; i++) {
          const note = await db.notes.get(orderedIds[i]);
          if (!note || note.group_id !== groupId) continue;
          const updated = { ...note, position: i };
          await db.notes.put(updated);
          await recordNoteChange(groupId, note.id, 'update', updated);
        }
      });
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to reorder notes: ${String(e)}`));
    }
  },
};
