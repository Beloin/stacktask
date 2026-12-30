import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/database';
import type { TaskCard, TaskStatus, SyncChange } from '../models';
import { ok, err, dbError, type Result, type ErrorCode } from '../result';

async function recordTaskChange(
  groupId: string,
  entityId: string,
  changeType: SyncChange['change_type'],
  payload: unknown,
): Promise<void> {
  const change: SyncChange = {
    id: uuidv4(),
    group_id: groupId,
    entity_id: entityId,
    entity_type: 'task',
    change_type: changeType,
    payload: JSON.stringify(payload),
    created_at: new Date().toISOString(),
    synced: 0,
  };
  await db.sync_changes.add(change);
  await db.task_changes.add({
    id: change.id,
    task_id: entityId,
    change_type: changeType,
    payload: change.payload,
    timestamp: change.created_at,
  });
}

export const taskRepository = {
  async listByGroup(groupId: string, status: TaskStatus): Promise<Result<TaskCard[], ErrorCode>> {
    try {
      const rows = await db.tasks
        .where('[group_id+status+position]')
        .between([groupId, status, -Infinity], [groupId, status, Infinity])
        .sortBy('position');
      return ok(rows);
    } catch (e) {
      return err(dbError(`Failed to list tasks: ${String(e)}`));
    }
  },

  async listByStatus(status: TaskStatus, groupId?: string | null): Promise<Result<TaskCard[], ErrorCode>> {
    try {
      const rows = groupId
        ? await db.tasks.where('[group_id+status+position]').between([groupId, status, -Infinity], [groupId, status, Infinity]).sortBy('position')
        : await db.tasks.where('status').equals(status).sortBy('position');
      return ok(rows);
    } catch (e) {
      return err(dbError(`Failed to list tasks: ${String(e)}`));
    }
  },

  async countArchive(): Promise<Result<number, ErrorCode>> {
    try {
      return ok(await db.tasks.where('status').anyOf('done', 'ignored').count());
    } catch (e) {
      return err(dbError(`Failed to count archived tasks: ${String(e)}`));
    }
  },

  async listAllByGroup(groupId: string): Promise<Result<TaskCard[], ErrorCode>> {
    try {
      const rows = await db.tasks.where('group_id').equals(groupId).sortBy('position');
      return ok(rows);
    } catch (e) {
      return err(dbError(`Failed to list tasks: ${String(e)}`));
    }
  },

  async get(id: string): Promise<Result<TaskCard | undefined, ErrorCode>> {
    try {
      return ok(await db.tasks.get(id));
    } catch (e) {
      return err(dbError(`Failed to get task: ${String(e)}`));
    }
  },

  async insert(task: TaskCard): Promise<Result<TaskCard, ErrorCode>> {
    try {
      await db.transaction('rw', db.tasks, db.sync_changes, db.task_changes, async () => {
        await db.tasks.put(task);
        await recordTaskChange(task.group_id, task.id, 'insert', task);
      });
      return ok(task);
    } catch (e) {
      return err(dbError(`Failed to insert task: ${String(e)}`));
    }
  },

  async update(task: TaskCard): Promise<Result<TaskCard, ErrorCode>> {
    try {
      await db.transaction('rw', db.tasks, db.sync_changes, db.task_changes, async () => {
        await db.tasks.put(task);
        await recordTaskChange(task.group_id, task.id, 'update', task);
      });
      return ok(task);
    } catch (e) {
      return err(dbError(`Failed to update task: ${String(e)}`));
    }
  },

  async delete(task: TaskCard): Promise<Result<void, ErrorCode>> {
    try {
      await db.transaction('rw', db.tasks, db.sync_changes, db.task_changes, async () => {
        await db.tasks.delete(task.id);
        await recordTaskChange(task.group_id, task.id, 'delete', { id: task.id, group_id: task.group_id });
      });
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to delete task: ${String(e)}`));
    }
  },

  async setStatus(task: TaskCard, status: TaskStatus): Promise<Result<TaskCard, ErrorCode>> {
    try {
      const nextPosition = status === 'doing' ? await nextDoingPosition(task.group_id) : task.position;
      const updated: TaskCard = { ...task, status, position: nextPosition };
      return await this.update(updated);
    } catch (e) {
      return err(dbError(`Failed to set task status: ${String(e)}`));
    }
  },

  async reorderDoing(groupId: string, orderedIds: string[]): Promise<Result<void, ErrorCode>> {
    try {
      await db.transaction('rw', db.tasks, db.sync_changes, db.task_changes, async () => {
        for (let i = 0; i < orderedIds.length; i++) {
          const id = orderedIds[i];
          const task = await db.tasks.get(id);
          if (!task || task.group_id !== groupId || task.status !== 'doing') continue;
          const updated = { ...task, position: i };
          await db.tasks.put(updated);
          await recordTaskChange(groupId, id, 'update', updated);
        }
      });
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to reorder tasks: ${String(e)}`));
    }
  },
};

export async function nextDoingPosition(groupId: string): Promise<number> {
  const rows = await db.tasks.where('[group_id+status+position]').between([groupId, 'doing', -Infinity], [groupId, 'doing', Infinity]).toArray();
  if (rows.length === 0) return 0;
  return Math.max(...rows.map((r) => r.position)) + 1;
}
