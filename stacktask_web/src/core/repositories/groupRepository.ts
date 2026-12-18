import { v4 as uuidv4 } from 'uuid';
import { db, ensureDefaultState } from '../db/database';
import { DEFAULT_GROUP_ID, DEFAULT_GROUP_NAME, type TaskGroup } from '../models';
import { ok, err, dbError, validation, type Result, type ErrorCode } from '../result';

export const groupRepository = {
  async list(): Promise<Result<TaskGroup[], ErrorCode>> {
    try {
      await ensureDefaultState();
      const rows = await db.task_groups.orderBy('created_at').toArray();
      return ok(rows);
    } catch (e) {
      return err(dbError(`Failed to list groups: ${String(e)}`));
    }
  },

  async get(id: string): Promise<Result<TaskGroup | undefined, ErrorCode>> {
    try {
      return ok(await db.task_groups.get(id));
    } catch (e) {
      return err(dbError(`Failed to get group: ${String(e)}`));
    }
  },

  async create(name: string): Promise<Result<TaskGroup, ErrorCode>> {
    const trimmed = name.trim();
    if (!trimmed) return err(validation('Group name is required'));
    const existing = await db.task_groups.where('name').equals(trimmed).first();
    if (existing) return err(validation('Group name must be unique'));
    const group: TaskGroup = {
      id: uuidv4(),
      name: trimmed,
      created_at: new Date().toISOString(),
      wallpaper_uri: null,
      blur_enabled: false,
      blur_strength: 0,
      darkening: 0,
    };
    try {
      await db.task_groups.add(group);
      return ok(group);
    } catch (e) {
      return err(dbError(`Failed to create group: ${String(e)}`));
    }
  },

  async update(group: TaskGroup): Promise<Result<TaskGroup, ErrorCode>> {
    try {
      await db.task_groups.put(group);
      return ok(group);
    } catch (e) {
      return err(dbError(`Failed to update group: ${String(e)}`));
    }
  },

  async rename(id: string, name: string): Promise<Result<TaskGroup, ErrorCode>> {
    if (id === DEFAULT_GROUP_ID) return err(validation('Default group cannot be renamed'));
    const trimmed = name.trim();
    if (!trimmed) return err(validation('Group name is required'));
    try {
      const group = await db.task_groups.get(id);
      if (!group) return err(validation('Group not found'));
      const dup = await db.task_groups.where('name').equals(trimmed).first();
      if (dup && dup.id !== id) return err(validation('Group name must be unique'));
      const updated = { ...group, name: trimmed };
      await db.task_groups.put(updated);
      return ok(updated);
    } catch (e) {
      return err(dbError(`Failed to rename group: ${String(e)}`));
    }
  },

  async remove(id: string): Promise<Result<void, ErrorCode>> {
    if (id === DEFAULT_GROUP_ID) return err(validation('Default group cannot be deleted'));
    try {
      await db.transaction('rw', [db.task_groups, db.tasks, db.notes, db.sync_changes, db.group_sync, db.task_changes, db.main_state], async () => {
        await db.tasks.where('group_id').equals(id).delete();
        await db.notes.where('group_id').equals(id).delete();
        await db.sync_changes.where('group_id').equals(id).delete();
        await db.group_sync.delete(id);
        await db.task_groups.delete(id);
        const state = await db.main_state.get('main');
        if (state) {
          const next = { ...state };
          if (state.selected_group_id === id) next.selected_group_id = DEFAULT_GROUP_ID;
          if (state.archive_group_filter === id) next.archive_group_filter = null;
          await db.main_state.put(next);
        }
      });
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to delete group: ${String(e)}`));
    }
  },

  async ensureDefault(): Promise<Result<TaskGroup, ErrorCode>> {
    try {
      await ensureDefaultState();
      const g = await db.task_groups.get(DEFAULT_GROUP_ID);
      if (g) return ok(g);
      const created = { id: DEFAULT_GROUP_ID, name: DEFAULT_GROUP_NAME, created_at: new Date().toISOString(), wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 };
      await db.task_groups.put(created);
      return ok(created);
    } catch (e) {
      return err(dbError(`Failed to ensure default group: ${String(e)}`));
    }
  },
};
