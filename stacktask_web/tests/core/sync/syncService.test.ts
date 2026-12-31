import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, ensureDefaultState } from '../../../src/core/db/database';
import { DEFAULT_GROUP_ID, DEFAULT_GROUP_NAME, type SyncChange, type TaskCard, type Note } from '../../../src/core/models';
import { SyncService, foldTaskChanges, foldNoteChanges } from '../../../src/core/sync/syncService';
import { SyncClient } from '../../../src/core/sync/syncClient';
import { authStore } from '../../../src/core/auth/authStore';
import { groupRepository } from '../../../src/core/repositories/groupRepository';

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

describe('sync folding', () => {
  it('folds task changes: insert wins over updates, delete wins', () => {
    const t = makeTask({ id: 't1', title: 'v2' });
    const changes = [
      taskChange({ ...t, title: 'v1' }, 'insert', '2026-01-01T00:00:00.000Z'),
      taskChange({ ...t, title: 'v2' }, 'update', '2026-01-01T00:01:00.000Z'),
    ];
    const folded = foldTaskChanges(changes);
    expect(folded.added).toHaveLength(1);
    expect(folded.added[0].title).toBe('v2');
    expect(folded.updated).toHaveLength(0);
    expect(folded.deleted).toHaveLength(0);
  });

  it('folds delete as winner', () => {
    const t = makeTask({ id: 't1' });
    const folded = foldTaskChanges([
      taskChange(t, 'insert', '2026-01-01T00:00:00.000Z'),
      { id: 'd1', group_id: t.group_id, entity_id: t.id, entity_type: 'task', change_type: 'delete', payload: JSON.stringify({ id: t.id, group_id: t.group_id }), created_at: '2026-01-01T00:02:00.000Z', synced: 0 },
    ]);
    expect(folded.added).toHaveLength(0);
    expect(folded.updated).toHaveLength(0);
    expect(folded.deleted).toEqual(['t1']);
  });

  it('folds note updates to latest update', () => {
    const n = makeNote({ id: 'n1', content: 'v2' });
    const folded = foldNoteChanges([
      noteChange({ ...n, content: 'v1' }, 'update', '2026-01-01T00:00:00.000Z'),
      noteChange({ ...n, content: 'v2' }, 'update', '2026-01-01T00:01:00.000Z'),
    ]);
    expect(folded.updated).toHaveLength(1);
    expect(folded.updated[0].content).toBe('v2');
  });
});

describe('SyncService', () => {
  beforeEach(async () => {
    await resetDb();
    authStore.clearSession();
  });

  it('reconcile maps by name/id, adopts server groups, returns unmapped locals', async () => {
    await db.task_groups.put({ id: 'local-only', name: 'Local Only', created_at: '2026-01-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 });
    await db.task_groups.put({ id: DEFAULT_GROUP_ID, name: DEFAULT_GROUP_NAME, created_at: '2026-01-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 });

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'a1', refresh_token: 'r1', user: { id: 'u1', email: 'u@example.com' } }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify([
        { id: 'srv-default', name: 'Default' },
        { id: 'srv-work', name: 'Work' },
      ]), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'srv-local-only', name: 'Local Only' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const client = new SyncClient('https://api.test', fetchMock as any);
    const svc = new SyncService(client);

    const login = await svc.loginWithGoogleIdToken('gid');
    expect(login.ok).toBe(true);

    const mapping = await db.group_sync.toArray();
    expect(mapping.find((m) => m.local_group_id === DEFAULT_GROUP_ID)?.server_group_id).toBe('srv-default');
    expect(mapping.find((m) => m.server_group_id === 'srv-work')).toBeTruthy();
    const groups = await db.task_groups.toArray();
    expect(groups.some((g) => g.name === 'Work')).toBe(true);
  });

  it('uploads unmapped local group on 409 by mapping existing server group', async () => {
    await db.task_groups.put({ id: 'local-work', name: 'Work', created_at: '2026-01-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'conflict' }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'srv-work', name: 'Work' }]), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const client = new SyncClient('https://api.test', fetchMock as any);
    const svc = new SyncService(client);
    authStore.setSession({ access_token: 'a', refresh_token: 'r' });

    const res = await svc.uploadGroup({ id: 'local-work', name: 'Work', created_at: '2026-01-01T00:00:00.000Z', wallpaper_uri: null, blur_enabled: false, blur_strength: 0, darkening: 0 });
    expect(res.ok && res.value).toBe('srv-work');
    const map = await db.group_sync.get('local-work');
    expect(map?.server_group_id).toBe('srv-work');
  });

  it('syncGroup sends folded wire, advances cursor, applies server delta', async () => {
    const t1 = makeTask({ id: 't1', title: 'Local v2', position: 0 });
    await db.tasks.put(t1);
    await db.sync_changes.bulkPut([
      taskChange({ ...t1, title: 'Local v1' }, 'insert', '2026-01-01T00:00:00.000Z'),
      taskChange({ ...t1, title: 'Local v2' }, 'update', '2026-01-01T00:01:00.000Z'),
    ]);
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 2, last_task_order: '[]', last_note_order: '[]' });

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      version: 3,
      tasks: { added: [{ ...t1, id: 'srv-task', title: 'Server task' }] },
      order: { task_ids: ['t1'], note_ids: [] },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const client = new SyncClient('https://api.test', fetchMock as any);
    const svc = new SyncService(client);
    authStore.setSession({ access_token: 'a', refresh_token: 'r' });

    const res = await svc.syncGroup(DEFAULT_GROUP_ID);
    expect(res.ok).toBe(true);

    const req = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(req.version).toBe(2);
    expect(req.request_id).toMatch(/[0-9a-f-]{36}/i);
    expect(req.tasks.added).toHaveLength(1);
    expect(req.tasks.added[0].title).toBe('Local v2');
    expect(req.tasks.updated).toBeUndefined();
    expect(req.order.task_ids).toEqual(['t1']);

    const map = await db.group_sync.get(DEFAULT_GROUP_ID);
    expect(map?.cursor).toBe(3);
    expect(map?.last_task_order).toBe(JSON.stringify(['t1']));

    const serverTask = await db.tasks.get('srv-task');
    expect(serverTask?.title).toBe('Server task');
    const remaining = await db.sync_changes.where('[group_id+synced]').equals([DEFAULT_GROUP_ID, 0]).count();
    expect(remaining).toBe(0);
  });

  it('on conflict applies non-conflicted delta and acks only non-conflicted changes', async () => {
    const t1 = makeTask({ id: 't1', title: 'local1', position: 0 });
    const t2 = makeTask({ id: 't2', title: 'local2', position: 1 });
    await db.tasks.bulkPut([t1, t2]);
    await db.sync_changes.bulkPut([
      taskChange(t1, 'update', '2026-01-01T00:00:00.000Z'),
      taskChange(t2, 'update', '2026-01-01T00:00:00.000Z'),
    ]);
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 1, last_task_order: JSON.stringify(['t1', 't2']), last_note_order: '[]' });

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      version: 2,
      tasks: { updated: [{ ...t2, title: 'server2' }] },
      conflicts: [{ kind: 'task', id: 't1', reason: 'concurrent_edit', server: { ...t1, title: 'server1' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const client = new SyncClient('https://api.test', fetchMock as any);
    const svc = new SyncService(client);
    authStore.setSession({ access_token: 'a', refresh_token: 'r' });

    const res = await svc.syncGroup(DEFAULT_GROUP_ID);
    expect(res.ok).toBe(true);
    expect(svc.getState().conflicts).toHaveLength(1);
    expect(svc.getState().conflicts[0].id).toBe('t1');

    const t2After = await db.tasks.get('t2');
    expect(t2After?.title).toBe('server2');
    const pending = await db.sync_changes.where('[group_id+synced]').equals([DEFAULT_GROUP_ID, 0]).toArray();
    expect(pending.map((p) => p.entity_id)).toEqual(['t1']);
    const map = await db.group_sync.get(DEFAULT_GROUP_ID);
    expect(map?.cursor).toBe(2);
  });

  it('resolveConflict keepLocal keeps pending change and clears conflict; keepServer applies server and removes pending', async () => {
    const t1 = makeTask({ id: 't1', title: 'local1' });
    await db.tasks.put(t1);
    await db.sync_changes.put(taskChange(t1, 'update', '2026-01-01T00:00:00.000Z'));
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 2, last_task_order: '[]', last_note_order: '[]' });

    const client = new SyncClient('https://api.test', vi.fn() as any);
    const svc = new SyncService(client);
    // seed conflict state via private apply by invoking syncGroup-like path not needed; use direct resolve after state set
    (svc as any).setState({ conflicts: [{ kind: 'task', id: 't1', reason: 'concurrent_edit', server: { ...t1, title: 'server1' } }] });

    const keepLocal = await svc.resolveConflict({ kind: 'task', id: 't1', reason: 'concurrent_edit', server: { ...t1, title: 'server1' } }, true);
    expect(keepLocal.ok).toBe(true);
    expect((await db.sync_changes.where('entity_id').equals('t1').count())).toBe(1);
    expect((await db.tasks.get('t1'))?.title).toBe('local1');
    expect(svc.getState().conflicts).toHaveLength(0);

    (svc as any).setState({ conflicts: [{ kind: 'task', id: 't1', reason: 'concurrent_edit', server: { ...t1, title: 'server1' } }] });
    const keepServer = await svc.resolveConflict({ kind: 'task', id: 't1', reason: 'concurrent_edit', server: { ...t1, title: 'server1' } }, false);
    expect(keepServer.ok).toBe(true);
    expect((await db.sync_changes.where('entity_id').equals('t1').count())).toBe(0);
    expect((await db.tasks.get('t1'))?.title).toBe('server1');
  });

  it('refresh failure clears session and becomes local-only without wiping local data', async () => {
    const t1 = makeTask({ id: 't1', title: 'keep me' });
    await db.tasks.put(t1);
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } }));
    const client = new SyncClient('https://api.test', fetchMock as any);
    const svc = new SyncService(client);
    authStore.setSession({ access_token: 'old', refresh_token: 'r1' });

    const token = await svc.refreshAccessToken();
    expect(token).toBeNull();
    expect(authStore.getRefreshToken()).toBeNull();
    expect(authStore.getAccessToken()).toBeNull();
    expect((await db.tasks.get('t1'))?.title).toBe('keep me');
    expect(svc.getState().status).toBe('local_only');
  });
});
