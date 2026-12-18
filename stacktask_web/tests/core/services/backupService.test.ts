import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureDefaultState } from '../../../src/core/db/database';
import { backupService } from '../../../src/core/services';
import { DEFAULT_GROUP_ID, createDefaultGroup } from '../../../src/core/models';
import type { TaskCard, Note } from '../../../src/core/models';

async function resetDb() {
  await db.open();
  await Promise.all([
    db.tasks.clear(), db.notes.clear(), db.task_changes.clear(), db.sync_changes.clear(),
    db.group_sync.clear(), db.main_state.clear(), db.wallpaper_blobs.clear(), db.task_groups.clear(),
  ]);
  await ensureDefaultState();
}

function task(partial: Partial<TaskCard> & Pick<TaskCard, 'id' | 'title'>): TaskCard {
  return {
    id: partial.id,
    group_id: partial.group_id ?? DEFAULT_GROUP_ID,
    title: partial.title,
    description: partial.description ?? '',
    tag: partial.tag ?? 'tag',
    time_estimate: partial.time_estimate ?? null,
    priority: partial.priority ?? 1,
    status: partial.status ?? 'doing',
    position: partial.position ?? 0,
    created_at: partial.created_at ?? '2026-01-01T00:00:00.000Z',
  };
}

function note(partial: Partial<Note> & Pick<Note, 'id'>): Note {
  return {
    id: partial.id,
    group_id: partial.group_id ?? DEFAULT_GROUP_ID,
    title: partial.title ?? 'Note',
    content: partial.content ?? '',
    position: partial.position ?? 0,
    created_at: partial.created_at ?? '2026-01-01T00:00:00.000Z',
  };
}

describe('backupService', () => {
  beforeEach(async () => { await resetDb(); });

  it('exports and imports round-trip (data only)', async () => {
    await db.task_groups.put({ id: 'g1', name: 'Work', created_at: '2026-01-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 });
    await db.tasks.bulkPut([
      task({ id: 't1', group_id: 'g1', title: 'A', position: 0 }),
      task({ id: 't2', group_id: DEFAULT_GROUP_ID, title: 'B', status: 'done', position: 0 }),
    ]);
    await db.notes.bulkPut([note({ id: 'n1', group_id: 'g1', title: 'N', content: 'C', position: 0 })]);
    await db.main_state.put({ key: 'main', selected_group_id: 'g1', archive_group_filter: DEFAULT_GROUP_ID });

    const exported = await backupService.exportBackup({ includeWallpaperBlobs: false });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    expect(exported.value.backup.format).toBe('stacktasks-export');
    expect(exported.value.backup.version).toBe(1);
    expect(exported.value.backup.includes_wallpaper_blobs).toBe(false);
    expect(exported.value.backup.data.wallpaper_blobs).toBeUndefined();

    await db.tasks.clear();
    await db.notes.clear();
    await db.task_groups.clear();
    await db.main_state.clear();
    await ensureDefaultState();

    const imported = await backupService.importBackupText(exported.value.json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.tasks.added).toBe(2);
    expect(imported.value.notes.added).toBe(1);

    const groups = await db.task_groups.orderBy('created_at').toArray();
    const tasks = await db.tasks.orderBy('created_at').toArray();
    const notes = await db.notes.orderBy('created_at').toArray();
    const state = await db.main_state.get('main');

    expect(groups.map((g) => g.id).sort()).toEqual([DEFAULT_GROUP_ID, 'g1'].sort());
    expect(tasks.map((t) => ({ id: t.id, title: t.title, group_id: t.group_id, status: t.status })).sort((a,b)=>a.id.localeCompare(b.id)))
      .toEqual([
        { id: 't1', title: 'A', group_id: 'g1', status: 'doing' },
        { id: 't2', title: 'B', group_id: DEFAULT_GROUP_ID, status: 'done' },
      ]);
    expect(notes.map((n) => ({ id: n.id, group_id: n.group_id, title: n.title, content: n.content }))).toEqual([
      { id: 'n1', group_id: 'g1', title: 'N', content: 'C' },
    ]);
    expect(state?.selected_group_id).toBe('g1');
    expect(state?.archive_group_filter).toBe(DEFAULT_GROUP_ID);
  });

  it('import merge keeps newer timestamp for same ids', async () => {
    await db.task_groups.put({ id: 'g1', name: 'Old', created_at: '2026-01-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 });
    await db.tasks.put(task({ id: 't1', group_id: 'g1', title: 'Old title', created_at: '2026-01-01T00:00:00.000Z' }));
    await db.notes.put(note({ id: 'n1', group_id: 'g1', title: 'Old note', created_at: '2026-01-01T00:00:00.000Z' }));

    const backup = {
      format: 'stacktasks-export',
      version: 1,
      exported_at: '2026-02-01T00:00:00.000Z',
      app: 'stacktask-web',
      includes_wallpaper_blobs: false,
      data: {
        task_groups: [
          { id: 'g1', name: 'New', created_at: '2026-02-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 },
          { id: 'g2', name: 'Older incoming', created_at: '2025-01-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 },
        ],
        tasks: [
          task({ id: 't1', group_id: 'g1', title: 'New title', created_at: '2026-02-01T00:00:00.000Z' }),
          task({ id: 't2', group_id: 'g2', title: 'Older incoming task loses to nothing existing', created_at: '2025-01-01T00:00:00.000Z' }),
        ],
        notes: [
          note({ id: 'n1', group_id: 'g1', title: 'New note', created_at: '2026-02-01T00:00:00.000Z' }),
        ],
        main_state: { key: 'main', selected_group_id: 'g1', archive_group_filter: null },
      },
    };

    const imported = await backupService.importBackupText(JSON.stringify(backup));
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.groups.updated).toBe(1);
    expect(imported.value.tasks.updated).toBe(1);
    expect(imported.value.notes.updated).toBe(1);

    expect((await db.task_groups.get('g1'))?.name).toBe('New');
    expect((await db.tasks.get('t1'))?.title).toBe('New title');
    expect((await db.notes.get('n1'))?.title).toBe('New note');

    const olderBackup = {
      ...backup,
      data: {
        ...backup.data,
        tasks: [task({ id: 't1', group_id: 'g1', title: 'Older title should not win', created_at: '2025-01-01T00:00:00.000Z' })],
        task_groups: [backup.data.task_groups[0]],
        notes: [],
      },
    };
    const importedOlder = await backupService.importBackupText(JSON.stringify(olderBackup));
    expect(importedOlder.ok).toBe(true);
    expect((await db.tasks.get('t1'))?.title).toBe('New title');
  });

  it('never renames or deletes Default group on import', async () => {
    const existingDefault = (await db.task_groups.get(DEFAULT_GROUP_ID))!;
    const backup = {
      format: 'stacktasks-export',
      version: 1,
      exported_at: '2026-02-01T00:00:00.000Z',
      app: 'stacktask-web',
      includes_wallpaper_blobs: false,
      data: {
        task_groups: [
          { ...existingDefault, name: 'Renamed Default', created_at: '2099-01-01T00:00:00.000Z' },
        ],
        tasks: [],
        notes: [],
        main_state: { key: 'main', selected_group_id: DEFAULT_GROUP_ID, archive_group_filter: null },
      },
    };
    const imported = await backupService.importBackupText(JSON.stringify(backup));
    expect(imported.ok).toBe(true);
    const def = await db.task_groups.get(DEFAULT_GROUP_ID);
    expect(def?.name).toBe(createDefaultGroup().name);
  });

  it('rejects malformed backup and does not wipe existing data', async () => {
    await db.tasks.put(task({ id: 'keep', title: 'Keep me' }));

    const bad = await backupService.importBackupText('{not json');
    expect(bad.ok).toBe(false);

    const wrongShape = await backupService.importBackupText(JSON.stringify({ hello: 'world' }));
    expect(wrongShape.ok).toBe(false);

    const missingGroup = await backupService.importBackupText(JSON.stringify({
      format: 'stacktasks-export',
      version: 1,
      exported_at: '2026-02-01T00:00:00.000Z',
      app: 'stacktask-web',
      includes_wallpaper_blobs: false,
      data: {
        task_groups: [],
        tasks: [task({ id: 't-missing', group_id: 'nope', title: 'Bad' })],
        notes: [],
        main_state: null,
      },
    }));
    expect(missingGroup.ok).toBe(false);

    const tasks = await db.tasks.toArray();
    expect(tasks).toHaveLength(1);
    expect(tasks[0].id).toBe('keep');
  });

  it('exports empty DB and supports wallpaper blob round-trip when requested', async () => {
    const empty = await backupService.exportBackup({ includeWallpaperBlobs: false });
    expect(empty.ok).toBe(true);
    if (!empty.ok) return;
    expect(empty.value.backup.data.task_groups.length).toBeGreaterThanOrEqual(1); // default group seeded
    expect(empty.value.backup.data.tasks).toEqual([]);
    expect(empty.value.backup.data.notes).toEqual([]);

    const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
    await db.wallpaper_blobs.put({ id: 'w1', blob, mime: 'image/png', updated_at: '2026-01-01T00:00:00.000Z' });
    await db.task_groups.put({ id: DEFAULT_GROUP_ID, name: 'Default', created_at: '2026-01-01T00:00:00.000Z', wallpaper_uri: 'appblob://w1', blur_enabled: false, blur_strength: 0, darkening: 0 });

    const exported = await backupService.exportBackup({ includeWallpaperBlobs: true });
    expect(exported.ok).toBe(true);
    if (!exported.ok) return;
    expect(exported.value.backup.data.wallpaper_blobs?.[0].id).toBe('w1');
    expect(exported.value.blobBytes).toBeGreaterThan(0);

    await db.wallpaper_blobs.clear();
    const imported = await backupService.importBackupText(exported.value.json);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.wallpaperBlobs.added).toBe(1);
    const restored = await db.wallpaper_blobs.get('w1');
    expect(restored?.mime).toBe('image/png');

    // Re-export to verify bytes survived round-trip across environments.
    const exported2 = await backupService.exportBackup({ includeWallpaperBlobs: true });
    expect(exported2.ok).toBe(true);
    if (!exported2.ok) return;
    expect(exported2.value.backup.data.wallpaper_blobs?.[0].data_base64).toBe(
      exported.value.backup.data.wallpaper_blobs?.[0].data_base64,
    );
  });
});
