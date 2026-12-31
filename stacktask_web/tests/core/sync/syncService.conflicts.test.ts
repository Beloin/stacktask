import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, ensureDefaultState } from '../../../src/core/db/database';
import { DEFAULT_GROUP_ID, type SyncChange, type TaskCard, type Note } from '../../../src/core/models';
import { SyncService } from '../../../src/core/sync/syncService';
import { SyncClient } from '../../../src/core/sync/syncClient';
import { authStore } from '../../../src/core/auth/authStore';

async function resetDb() {
  await db.open();
  await Promise.all([
    db.tasks.clear(), db.notes.clear(), db.task_changes.clear(), db.sync_changes.clear(),
    db.group_sync.clear(), db.main_state.clear(), db.wallpaper_blobs.clear(), db.task_groups.clear(),
    db.diary_entries.clear(), db.diary_day_sync.clear(),
  ]);
  await ensureDefaultState();
}

function makeTask(overrides: Partial<TaskCard> = {}): TaskCard {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    group_id: overrides.group_id ?? DEFAULT_GROUP_ID,
    title: overrides.title ?? 'Task',
    description: overrides.description ?? '',
    tag: overrides.tag ?? 'tag',
    time_estimate: overrides.time_estimate ?? null,
    priority: overrides.priority ?? 1,
    status: overrides.status ?? 'doing',
    position: overrides.position ?? 0,
    created_at: overrides.created_at ?? '2026-01-01T00:00:00.000Z',
  };
}

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    group_id: overrides.group_id ?? DEFAULT_GROUP_ID,
    title: overrides.title ?? 'Note',
    content: overrides.content ?? '',
    position: overrides.position ?? 0,
    created_at: overrides.created_at ?? '2026-01-01T00:00:00.000Z',
  };
}

function taskChange(task: TaskCard, changeType: SyncChange['change_type'], createdAt: string): SyncChange {
  return { id: `sc-${changeType}-${task.id}-${createdAt}`, group_id: task.group_id, entity_id: task.id, entity_type: 'task', change_type: changeType, payload: JSON.stringify(task), created_at: createdAt, synced: 0 };
}
function noteChange(note: Note, changeType: SyncChange['change_type'], createdAt: string): SyncChange {
  return { id: `sc-${changeType}-${note.id}-${createdAt}`, group_id: note.group_id, entity_id: note.id, entity_type: 'note', change_type: changeType, payload: JSON.stringify(note), created_at: createdAt, synced: 0 };
}

const golden = {
  localTask: (id: string, title: string, position = 0, groupId = DEFAULT_GROUP_ID) => makeTask({ id, title, position, group_id: groupId }),
  serverTask: (id: string, title: string, position = 0, groupId = DEFAULT_GROUP_ID) => ({ ...makeTask({ id, title, position, group_id: groupId }) }),
};

describe('SyncService conflict matrix (M3 golden fixtures)', () => {
  beforeEach(async () => {
    await resetDb();
    authStore.clearSession();
    authStore.setSession({ access_token: 'a', refresh_token: 'r' });
  });

  it('concurrent edit: keeps local conflicted change pending, applies server conflict record only via resolve, cursor advances', async () => {
    const t1 = golden.localTask('t1', 'local-edit', 0);
    await db.tasks.put(t1);
    await db.sync_changes.put(taskChange(t1, 'update', '2026-01-01T00:00:00.000Z'));
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 5, last_task_order: JSON.stringify(['t1']), last_note_order: '[]' });

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      version: 6,
      conflicts: [{ kind: 'task', id: 't1', reason: 'concurrent_edit', server: golden.serverTask('t1', 'server-edit', 0) }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);

    const res = await svc.syncGroup(DEFAULT_GROUP_ID);
    expect(res.ok).toBe(true);
    expect((await db.tasks.get('t1'))?.title).toBe('local-edit');
    expect((await db.sync_changes.where('[group_id+synced]').equals([DEFAULT_GROUP_ID, 0]).toArray()).map((c) => c.entity_id)).toEqual(['t1']);
    expect((await db.group_sync.get(DEFAULT_GROUP_ID))?.cursor).toBe(6);
    expect(svc.getState().conflicts[0]).toMatchObject({ kind: 'task', id: 't1', reason: 'concurrent_edit' });
  });

  it('concurrent delete: server delete conflict removes local only when keepServer chosen; cursor advances', async () => {
    const t1 = golden.localTask('t1', 'local-edit', 0);
    await db.tasks.put(t1);
    await db.sync_changes.put(taskChange(t1, 'update', '2026-01-01T00:00:00.000Z'));
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 1, last_task_order: JSON.stringify(['t1']), last_note_order: '[]' });

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      version: 2,
      conflicts: [{ kind: 'task', id: 't1', reason: 'deleted', server: null }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);

    const res = await svc.syncGroup(DEFAULT_GROUP_ID);
    expect(res.ok).toBe(true);
    expect((await db.tasks.get('t1'))?.title).toBe('local-edit');
    expect((await db.group_sync.get(DEFAULT_GROUP_ID))?.cursor).toBe(2);

    const keepServer = await svc.resolveConflict({ kind: 'task', id: 't1', reason: 'deleted', server: null }, false);
    expect(keepServer.ok).toBe(true);
    expect(await db.tasks.get('t1')).toBeUndefined();
    expect((await db.sync_changes.where('entity_id').equals('t1').count())).toBe(0);
  });

  it('delete-vs-edit: local delete loses to server edit when keepServer chosen; cursor advances', async () => {
    const t1 = golden.localTask('t1', 'local', 0);
    await db.tasks.put(t1);
    await db.sync_changes.put({ id: 'del-t1', group_id: DEFAULT_GROUP_ID, entity_id: 't1', entity_type: 'task', change_type: 'delete', payload: JSON.stringify({ id: 't1', group_id: DEFAULT_GROUP_ID }), created_at: '2026-01-01T00:00:00.000Z', synced: 0 });
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 3, last_task_order: '[]', last_note_order: '[]' });

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      version: 4,
      conflicts: [{ kind: 'task', id: 't1', reason: 'concurrent_edit', server: golden.serverTask('t1', 'server-wins', 0) }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);
    await svc.syncGroup(DEFAULT_GROUP_ID);

    expect((await db.group_sync.get(DEFAULT_GROUP_ID))?.cursor).toBe(4);
    const keepServer = await svc.resolveConflict({ kind: 'task', id: 't1', reason: 'concurrent_edit', server: golden.serverTask('t1', 'server-wins', 0) as any }, false);
    expect(keepServer.ok).toBe(true);
    expect((await db.tasks.get('t1'))?.title).toBe('server-wins');
    expect((await db.sync_changes.where('entity_id').equals('t1').count())).toBe(0);
  });

  it('reorder race: order conflict keeps local pending, server order applied only on keepServer; cursor advances', async () => {
    const t1 = golden.localTask('t1', 'A', 0);
    const t2 = golden.localTask('t2', 'B', 1);
    await db.tasks.bulkPut([t1, t2]);
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 7, last_task_order: JSON.stringify(['t2', 't1']), last_note_order: '[]' });

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      version: 8,
      order: { task_ids: ['t1', 't2'], note_ids: [] },
      conflicts: [{ kind: 'order', id: DEFAULT_GROUP_ID, reason: 'reorder', server: { task_ids: ['t1', 't2'], note_ids: [] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);
    const res = await svc.syncGroup(DEFAULT_GROUP_ID);
    expect(res.ok).toBe(true);

    const after = await db.tasks.where('[group_id+status+position]').between([DEFAULT_GROUP_ID, 'doing', -Infinity], [DEFAULT_GROUP_ID, 'doing', Infinity]).sortBy('position');
    expect(after.map((t) => t.id)).toEqual(['t1', 't2']); // local rows unchanged
    const map = await db.group_sync.get(DEFAULT_GROUP_ID);
    expect(map?.cursor).toBe(8);
    expect(map?.last_task_order).toBe(JSON.stringify(['t2', 't1'])); // conflict kept baseline

    const keepServer = await svc.resolveConflict({ kind: 'order', id: DEFAULT_GROUP_ID, reason: 'reorder', server: { task_ids: ['t1', 't2'], note_ids: [] } as any }, false);
    expect(keepServer.ok).toBe(true);
    const afterServer = await db.tasks.where('[group_id+status+position]').between([DEFAULT_GROUP_ID, 'doing', -Infinity], [DEFAULT_GROUP_ID, 'doing', Infinity]).sortBy('position');
    expect(afterServer.map((t) => t.id)).toEqual(['t1', 't2']);
    expect((await db.group_sync.get(DEFAULT_GROUP_ID))?.last_task_order).toBe(JSON.stringify(['t1', 't2']));
  });

  it('cross-group move: destination update applies and source deletion delta applies; cursor advances after each', async () => {
    await db.task_groups.bulkPut([
      { id: DEFAULT_GROUP_ID, name: 'Default', created_at: '2026-01-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 },
      { id: 'g2', name: 'Work', created_at: '2026-01-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 },
    ]);
    await db.tasks.put(golden.localTask('t-move', 'Move me', 0, DEFAULT_GROUP_ID));
    await db.group_sync.bulkPut([
      { local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 1, last_task_order: JSON.stringify(['t-move']), last_note_order: '[]' },
      { local_group_id: 'g2', server_group_id: 'srv-g2', cursor: 10, last_task_order: '[]', last_note_order: '[]' },
    ]);

    const fetchMock = vi.fn()
      // destination group sync
      .mockResolvedValueOnce(new Response(JSON.stringify({
        version: 11,
        tasks: { updated: [{ ...golden.serverTask('t-move', 'Move me', 0, 'g2'), group_id: 'g2' }] },
        order: { task_ids: ['t-move'], note_ids: [] },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      // source group sync
      .mockResolvedValueOnce(new Response(JSON.stringify({
        version: 2,
        tasks: { deleted: ['t-move'] },
        order: { task_ids: [], note_ids: [] },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);

    const dest = await svc.syncGroup('g2');
    expect(dest.ok).toBe(true);
    expect((await db.group_sync.get('g2'))?.cursor).toBe(11);
    const moved = await db.tasks.get('t-move');
    expect(moved?.group_id).toBe('g2');

    const src = await svc.syncGroup(DEFAULT_GROUP_ID);
    expect(src.ok).toBe(true);
    expect((await db.group_sync.get(DEFAULT_GROUP_ID))?.cursor).toBe(2);
    expect(await db.tasks.get('t-move')).toBeUndefined();
  });

  it('conflict partial-ack: non-conflicted changes acked, conflicted remain; cursor advances', async () => {
    const t1 = golden.localTask('t1', 'local1', 0);
    const t2 = golden.localTask('t2', 'local2', 1);
    const n1 = makeNote({ id: 'n1', title: 'local-note' });
    await db.tasks.bulkPut([t1, t2]);
    await db.notes.put(n1);
    await db.sync_changes.bulkPut([
      taskChange(t1, 'update', '2026-01-01T00:00:00.000Z'),
      taskChange(t2, 'update', '2026-01-01T00:00:01.000Z'),
      noteChange(n1, 'update', '2026-01-01T00:00:02.000Z'),
    ]);
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 9, last_task_order: JSON.stringify(['t1', 't2']), last_note_order: JSON.stringify(['n1']) });

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      version: 10,
      tasks: { updated: [{ ...t2, title: 'server2' }] },
      notes: { updated: [{ ...n1, title: 'server-note' }] },
      conflicts: [{ kind: 'task', id: 't1', reason: 'concurrent_edit', server: { ...t1, title: 'server1' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);

    const res = await svc.syncGroup(DEFAULT_GROUP_ID);
    expect(res.ok).toBe(true);
    expect((await db.tasks.get('t2'))?.title).toBe('server2');
    expect((await db.notes.get('n1'))?.title).toBe('server-note');
    expect((await db.tasks.get('t1'))?.title).toBe('local1');

    const pending = await db.sync_changes.where('[group_id+synced]').equals([DEFAULT_GROUP_ID, 0]).toArray();
    expect(pending.map((p) => `${p.entity_type}:${p.entity_id}`)).toEqual(['task:t1']);
    expect((await db.group_sync.get(DEFAULT_GROUP_ID))?.cursor).toBe(10);
  });
});
