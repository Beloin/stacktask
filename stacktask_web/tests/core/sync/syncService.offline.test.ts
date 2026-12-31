import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, ensureDefaultState } from '../../../src/core/db/database';
import { DEFAULT_GROUP_ID, type TaskCard } from '../../../src/core/models';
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

describe('SyncService offline/online transitions', () => {
  beforeEach(async () => {
    await resetDb();
    authStore.clearSession();
    authStore.setSession({ access_token: 'a', refresh_token: 'r' });
  });

  it('marks offline and does not fail local state', async () => {
    const svc = new SyncService({ client: new SyncClient('https://api.test', vi.fn() as any), isOnline: () => false });
    svc.setLeader(true);
    svc.handleOffline();
    expect(svc.getState().status).toBe('offline');
    expect(svc.getState().message).toMatch(/Offline/);
    const res = await svc.syncAll();
    expect(res.ok).toBe(false);
    expect(svc.getState().status).toBe('offline');
  });

  it('retries on network failure with backoff and then succeeds', async () => {
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 0, last_task_order: '[]', last_note_order: '[]' });

    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('net down'))
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const waiters: Array<() => void> = [];
    let now = 0;
    const svc = new SyncService({ client: new SyncClient('https://api.test', fetchMock as any), isOnline: () => true, baseRetryMs: 100, maxRetryMs: 100, now: () => now, sleep: async () => { await new Promise<void>((r) => waiters.push(r)); } });
    svc.setLeader(true);

    const res = await svc.syncAll();
    expect(res.ok).toBe(false);
    expect(svc.getState().status).toBe('retrying');
    expect(svc.getState().pendingRetryAt).not.toBeNull();

    now = 100;
    expect(waiters.length).toBe(0); // uses timer, not sleep
    const deadline = Date.now() + 5000;
    while (svc.getState().status !== 'synced' && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 10));
    }

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(svc.getState().status).toBe('synced');
    expect(svc.getState().pendingRetryAt).toBeNull();
  });

  it('follower does not run sync; leader can run after promotion', async () => {
    await db.group_sync.put({ local_group_id: DEFAULT_GROUP_ID, server_group_id: 'srv-default', cursor: 0, last_task_order: '[]', last_note_order: '[]' });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 1 }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const svc = new SyncService({ client: new SyncClient('https://api.test', fetchMock as any), isOnline: () => true });
    svc.setLeader(false);
    const r1 = await svc.syncAll();
    expect(r1.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(0);
    expect(svc.getState().message).toMatch(/Leader handles sync/);

    svc.setLeader(true);
    const r2 = await svc.syncAll();
    expect(r2.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(svc.getState().status).toBe('synced');
  });
});
