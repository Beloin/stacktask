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
      'diary_day_sync',
      'diary_entries',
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

  it('upgrades from v8 to v9 adding diary_entries while preserving existing rows', async () => {
    const name = 'upgrade-db-v8-v9';
    class V8DB extends Dexie {
      task_groups!: Dexie.Table<any, string>;
      tasks!: Dexie.Table<any, string>;
      notes!: Dexie.Table<any, string>;
      task_changes!: Dexie.Table<any, string>;
      group_sync!: Dexie.Table<any, string>;
      sync_changes!: Dexie.Table<any, string>;
      main_state!: Dexie.Table<any, string>;
      wallpaper_blobs!: Dexie.Table<any, string>;
      constructor() {
        super(name);
        this.version(8).stores({
          task_groups: 'id, &name, created_at',
          tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
          notes: 'id, group_id, [group_id+position], position, created_at',
          task_changes: 'id, task_id, timestamp',
          group_sync: 'local_group_id, server_group_id',
          sync_changes: 'id, group_id, [group_id+synced], [entity_id+synced], entity_type, created_at, synced',
          main_state: 'key',
          wallpaper_blobs: 'id, updated_at',
        });
      }
    }
    const old = new V8DB();
    await old.open();
    await old.task_groups.put({ id: DEFAULT_GROUP_ID, name: DEFAULT_GROUP_NAME, created_at: '2026-01-01T00:00:00.000Z' });
    await old.tasks.put({ id: 'legacy-task', group_id: DEFAULT_GROUP_ID, title: 'Legacy', description: '', tag: 'x', time_estimate: null, priority: 1, status: 'doing', position: 0, created_at: '2026-01-01T00:00:00.000Z' });
    await old.notes.put({ id: 'legacy-note', group_id: DEFAULT_GROUP_ID, title: 'Note', content: 'Body', position: 0, created_at: '2026-01-01T00:00:00.000Z' });
    await old.main_state.put({ key: 'main', selected_group_id: DEFAULT_GROUP_ID, archive_group_filter: null });
    await old.wallpaper_blobs.put({ id: 'appblob://legacy', blob: 'data', updated_at: '2026-01-01T00:00:00.000Z' });
    await old.close();

    const upgraded = new StackTasksDB(name);
    await upgraded.open();
    expect(upgraded.tables.map((t) => t.name).sort()).toContain('diary_entries');
    expect(await upgraded.diary_entries.toArray()).toEqual([]);
    expect((await upgraded.task_groups.get(DEFAULT_GROUP_ID))?.name).toBe(DEFAULT_GROUP_NAME);
    expect((await upgraded.tasks.get('legacy-task'))?.title).toBe('Legacy');
    expect((await upgraded.notes.get('legacy-note'))?.title).toBe('Note');
    expect((await upgraded.main_state.get('main'))?.selected_group_id).toBe(DEFAULT_GROUP_ID);
    expect((await upgraded.wallpaper_blobs.get('appblob://legacy'))?.id).toBe('appblob://legacy');
    await upgraded.close();
  });

  it('upgrades from v9 to v10 adding diary_day_sync while preserving diary rows', async () => {
    const name = 'upgrade-db-v9-v10';
    class V9DB extends Dexie {
      task_groups!: Dexie.Table<any, string>;
      tasks!: Dexie.Table<any, string>;
      notes!: Dexie.Table<any, string>;
      diary_entries!: Dexie.Table<any, string>;
      task_changes!: Dexie.Table<any, string>;
      group_sync!: Dexie.Table<any, string>;
      sync_changes!: Dexie.Table<any, string>;
      main_state!: Dexie.Table<any, string>;
      wallpaper_blobs!: Dexie.Table<any, string>;
      constructor() {
        super(name);
        this.version(9).stores({
          task_groups: 'id, &name, created_at',
          tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
          notes: 'id, group_id, [group_id+position], position, created_at',
          diary_entries: 'id, day, [day+created_at], created_at, updated_at, deleted_at',
          task_changes: 'id, task_id, timestamp',
          group_sync: 'local_group_id, server_group_id',
          sync_changes: 'id, group_id, [group_id+synced], [entity_id+synced], entity_type, created_at, synced',
          main_state: 'key',
          wallpaper_blobs: 'id, updated_at',
        });
      }
    }
    const old = new V9DB();
    await old.open();
    await old.diary_entries.put({ id: 'diary-1', day: '2026-12-30', content: 'Kept', created_at: '2026-12-30T10:00:00.000Z', updated_at: null, deleted_at: null });
    await old.close();

    const upgraded = new StackTasksDB(name);
    await upgraded.open();
    expect(upgraded.tables.map((t) => t.name).sort()).toContain('diary_day_sync');
    expect(await upgraded.diary_day_sync.toArray()).toEqual([]);
    expect((await upgraded.diary_entries.get('diary-1'))?.content).toBe('Kept');
    await upgraded.close();
  });
});
