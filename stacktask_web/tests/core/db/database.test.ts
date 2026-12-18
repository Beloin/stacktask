import { describe, it, expect } from 'vitest';
import Dexie from 'dexie';
import { StackTasksDB } from '../../../src/core/db/database';
import { DEFAULT_GROUP_ID, DEFAULT_GROUP_NAME } from '../../../src/core/models';

describe('StackTasksDB schema/migrations', () => {
  it('creates default group and main_state on fresh open', async () => {
    const db = new StackTasksDB('fresh-db-1');
    await db.open();
    const group = await db.task_groups.get(DEFAULT_GROUP_ID);
    const state = await db.main_state.get('main');
    expect(group?.name).toBe(DEFAULT_GROUP_NAME);
    expect(group?.blur_enabled).toBe(false);
    expect(state?.selected_group_id).toBe(DEFAULT_GROUP_ID);
    expect(state?.archive_group_filter).toBeNull();
    await db.close();
  });

  it('has required tables', async () => {
    const db = new StackTasksDB('fresh-db-2');
    await db.open();
    expect(db.tables.map((t) => t.name).sort()).toEqual([
      'group_sync',
      'main_state',
      'notes',
      'sync_changes',
      'task_changes',
      'task_groups',
      'tasks',
      'wallpaper_blobs',
    ]);
    await db.close();
  });

  it('stores v8 group wallpaper/blur fields', async () => {
    const db = new StackTasksDB('fresh-db-4');
    await db.open();
    const g = await db.task_groups.get(DEFAULT_GROUP_ID);
    expect(g).toMatchObject({ wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 });
    await db.close();
  });

  it('upgrades from v3 to v8 and normalizes task/group fields', async () => {
    const name = 'upgrade-db-v3-v8';
    class V3DB extends Dexie {
      task_groups!: Dexie.Table<any, string>;
      tasks!: Dexie.Table<any, string>;
      task_changes!: Dexie.Table<any, string>;
      constructor() {
        super(name);
        this.version(3).stores({
          task_groups: 'id, &name, created_at',
          tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
          task_changes: 'id, task_id, timestamp',
        });
      }
    }
    const old = new V3DB();
    await old.open();
    await old.task_groups.put({ id: DEFAULT_GROUP_ID, name: DEFAULT_GROUP_NAME, created_at: '2026-01-01T00:00:00.000Z' });
    await old.tasks.put({ id: 'legacy-1', title: 'Legacy', description: '', tag: 'x', time_estimate: null, priority: 1, is_done: 1, position: 2, created_at: '2026-01-01T00:00:00.000Z' });
    await old.close();

    const upgraded = new StackTasksDB(name);
    await upgraded.open();
    const group = await upgraded.task_groups.get(DEFAULT_GROUP_ID);
    const task = await upgraded.tasks.get('legacy-1');
    const state = await upgraded.main_state.get('main');
    expect(group?.wallpaper_uri).toBeNull();
    expect(group?.blur_enabled).toBe(false);
    expect(task?.group_id).toBe(DEFAULT_GROUP_ID);
    expect(task?.status).toBe('done');
    expect((task as any).is_done).toBeUndefined();
    expect(state?.selected_group_id).toBe(DEFAULT_GROUP_ID);
    await upgraded.close();
  });
});
