import Dexie, { type Table } from 'dexie';
import type { TaskCard, TaskGroup, Note, DiaryEntry, TaskChange, GroupSync, SyncChange, MainState, WallpaperBlob, DiaryDaySync } from '../models';
import { createDefaultGroup, DEFAULT_GROUP_ID } from '../models';

export class StackTasksDB extends Dexie {
  task_groups!: Table<TaskGroup, string>;
  tasks!: Table<TaskCard, string>;
  notes!: Table<Note, string>;
  task_changes!: Table<TaskChange, string>;
  group_sync!: Table<GroupSync, string>;
  sync_changes!: Table<SyncChange, string>;
  main_state!: Table<MainState, string>;
  wallpaper_blobs!: Table<WallpaperBlob, string>;
  diary_entries!: Table<DiaryEntry, string>;
  diary_day_sync!: Table<DiaryDaySync, string>;

  constructor(name = 'stacktasks') {
    super(name);

    this.version(1).stores({
      tasks: 'id, position, created_at',
      task_changes: 'id, task_id, timestamp',
    });

    this.version(2).stores({
      tasks: 'id, position, created_at',
      task_changes: 'id, task_id, timestamp',
    }).upgrade(async (tx) => {
      await tx.table('tasks').toCollection().modify((t: any) => {
        if (t.is_done === undefined) t.is_done = 0;
      });
    });

    this.version(3).stores({
      task_groups: 'id, &name, created_at',
      tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
      task_changes: 'id, task_id, timestamp',
    }).upgrade(async (tx) => {
      const groups = tx.table('task_groups');
      const existing = await groups.get(DEFAULT_GROUP_ID);
      if (!existing) await groups.put(createDefaultGroup());
      await tx.table('tasks').toCollection().modify((t: any) => {
        if (!t.group_id) t.group_id = DEFAULT_GROUP_ID;
        if (!t.status) t.status = t.is_done ? 'done' : 'doing';
        if (t.position === undefined || t.position === null) t.position = 0;
        if (t.description === undefined) t.description = '';
        if (t.priority === undefined) t.priority = 1;
        if ('is_done' in t) delete t.is_done;
      });
    });

    this.version(4).stores({
      task_groups: 'id, &name, created_at',
      tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
      notes: 'id, group_id, [group_id+position], position, created_at',
      task_changes: 'id, task_id, timestamp',
    });

    this.version(5).stores({
      task_groups: 'id, &name, created_at',
      tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
      notes: 'id, group_id, [group_id+position], position, created_at',
      task_changes: 'id, task_id, timestamp',
      main_state: 'key',
    }).upgrade(async (tx) => {
      const state = await tx.table('main_state').get('main');
      if (!state) {
        await tx.table('main_state').put({ key: 'main', selected_group_id: DEFAULT_GROUP_ID, archive_group_filter: null });
      }
    });

    this.version(6).stores({
      task_groups: 'id, &name, created_at',
      tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
      notes: 'id, group_id, [group_id+position], position, created_at',
      task_changes: 'id, task_id, timestamp',
      group_sync: 'local_group_id, server_group_id',
      sync_changes: 'id, group_id, [group_id+synced], [entity_id+synced], entity_type, created_at, synced',
      main_state: 'key',
    });

    this.version(7).stores({
      task_groups: 'id, &name, created_at',
      tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
      notes: 'id, group_id, [group_id+position], position, created_at',
      task_changes: 'id, task_id, timestamp',
      group_sync: 'local_group_id, server_group_id',
      sync_changes: 'id, group_id, [group_id+synced], [entity_id+synced], entity_type, created_at, synced',
      main_state: 'key',
    }).upgrade(async (tx) => {
      await tx.table('task_groups').toCollection().modify((g: any) => {
        if (g.wallpaper_uri === undefined) g.wallpaper_uri = null;
      });
    });

    this.version(8).stores({
      task_groups: 'id, &name, created_at',
      tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
      notes: 'id, group_id, [group_id+position], position, created_at',
      task_changes: 'id, task_id, timestamp',
      group_sync: 'local_group_id, server_group_id',
      sync_changes: 'id, group_id, [group_id+synced], [entity_id+synced], entity_type, created_at, synced',
      main_state: 'key',
      wallpaper_blobs: 'id, updated_at',
    }).upgrade(async (tx) => {
      await tx.table('task_groups').toCollection().modify((g: any) => {
        if (g.wallpaper_uri === undefined) g.wallpaper_uri = null;
        if (g.blur_enabled === undefined) g.blur_enabled = false;
        if (g.blur_strength === undefined) g.blur_strength = 0;
        if (g.darkening === undefined) g.darkening = 0;
      });
      await tx.table('tasks').toCollection().modify((t: any) => {
        if (!t.group_id) t.group_id = DEFAULT_GROUP_ID;
        if (!t.status) t.status = t.is_done ? 'done' : 'doing';
        if ('is_done' in t) delete t.is_done;
      });
      const state = await tx.table('main_state').get('main');
      if (!state) {
        await tx.table('main_state').put({ key: 'main', selected_group_id: DEFAULT_GROUP_ID, archive_group_filter: null });
      }
    });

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

    this.version(10).stores({
      task_groups: 'id, &name, created_at',
      tasks: 'id, group_id, [group_id+status+position], status, position, created_at',
      notes: 'id, group_id, [group_id+position], position, created_at',
      diary_entries: 'id, day, [day+created_at], created_at, updated_at, deleted_at',
      diary_day_sync: 'day',
      task_changes: 'id, task_id, timestamp',
      group_sync: 'local_group_id, server_group_id',
      sync_changes: 'id, group_id, [group_id+synced], [entity_id+synced], entity_type, created_at, synced',
      main_state: 'key',
      wallpaper_blobs: 'id, updated_at',
    });

    this.on('populate', async () => {
      await this.task_groups.put(createDefaultGroup());
      await this.main_state.put({ key: 'main', selected_group_id: DEFAULT_GROUP_ID, archive_group_filter: null });
    });
  }
}

export const db = new StackTasksDB();

export async function ensureDefaultState(): Promise<void> {
  const existingGroup = await db.task_groups.get(DEFAULT_GROUP_ID);
  if (!existingGroup) {
    await db.task_groups.put(createDefaultGroup());
  }
  const state = await db.main_state.get('main');
  if (!state) {
    await db.main_state.put({ key: 'main', selected_group_id: DEFAULT_GROUP_ID, archive_group_filter: null });
  } else if (!state.selected_group_id) {
    await db.main_state.put({ ...state, selected_group_id: DEFAULT_GROUP_ID });
  }
}
