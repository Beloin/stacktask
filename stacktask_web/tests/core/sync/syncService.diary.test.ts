import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, ensureDefaultState } from '../../../src/core/db/database';
import { formatLocalDay, shiftLocalDay, type DiaryEntry, type SyncChange } from '../../../src/core/models';
import { SyncService, foldDiaryChanges } from '../../../src/core/sync/syncService';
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

function makeEntry(overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    day: overrides.day ?? '2026-12-30',
    content: overrides.content ?? 'Hello',
    created_at: overrides.created_at ?? '2026-12-30T10:00:00.000Z',
    updated_at: overrides.updated_at ?? null,
    deleted_at: overrides.deleted_at ?? null,
  };
}

function diaryChange(entry: DiaryEntry, changeType: SyncChange['change_type'], createdAt: string): SyncChange {
  return {
    id: `sc-${changeType}-${entry.id}-${createdAt}`,
    group_id: entry.day,
    entity_id: entry.id,
    entity_type: 'diary_entry',
    change_type: changeType,
    payload: JSON.stringify(entry),
    created_at: createdAt,
    synced: 0,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('diary sync folding', () => {
  it('folds insert then update into a single added entry with latest content', () => {
    const e = makeEntry({ id: 'e1', content: 'v2' });
    const folded = foldDiaryChanges([
      diaryChange({ ...e, content: 'v1' }, 'insert', '2026-12-30T10:00:00.000Z'),
      diaryChange({ ...e, content: 'v2' }, 'update', '2026-12-30T10:01:00.000Z'),
    ]);
    expect(folded.added).toHaveLength(1);
    expect(folded.added[0].content).toBe('v2');
    expect(folded.updated).toHaveLength(0);
    expect(folded.deleted).toHaveLength(0);
  });

  it('folds delete as winner', () => {
    const e = makeEntry({ id: 'e1' });
    const folded = foldDiaryChanges([
      diaryChange(e, 'insert', '2026-12-30T10:00:00.000Z'),
      { id: 'd1', group_id: e.day, entity_id: e.id, entity_type: 'diary_entry', change_type: 'delete', payload: JSON.stringify({ id: e.id, day: e.day }), created_at: '2026-12-30T10:02:00.000Z', synced: 0 },
    ]);
    expect(folded.added).toHaveLength(0);
    expect(folded.updated).toHaveLength(0);
    expect(folded.deleted).toEqual(['e1']);
  });

  it('folds repeated updates to the latest update', () => {
    const e = makeEntry({ id: 'e1', content: 'v2' });
    const folded = foldDiaryChanges([
      diaryChange({ ...e, content: 'v1' }, 'update', '2026-12-30T10:00:00.000Z'),
      diaryChange({ ...e, content: 'v2' }, 'update', '2026-12-30T10:01:00.000Z'),
    ]);
    expect(folded.updated).toHaveLength(1);
    expect(folded.updated[0].content).toBe('v2');
    expect(folded.added).toHaveLength(0);
  });
});

describe('SyncService diary sync', () => {
  beforeEach(async () => {
    await resetDb();
    authStore.clearSession();
    authStore.setSession({ access_token: 'a', refresh_token: 'r' });
  });

  it('syncDiaryDay sends folded wire with day cursor and request_id, applies delta, acks pending, advances cursor', async () => {
    const e1 = makeEntry({ id: 'e1', content: 'Local v2' });
    await db.diary_entries.put(e1);
    await db.sync_changes.bulkPut([
      diaryChange({ ...e1, content: 'Local v1' }, 'insert', '2026-12-30T10:00:00.000Z'),
      diaryChange({ ...e1, content: 'Local v2' }, 'update', '2026-12-30T10:01:00.000Z'),
    ]);
    await db.diary_day_sync.put({ day: '2026-12-30', cursor: 4 });

    const serverEntry = makeEntry({ id: 'srv-e', content: 'From server', created_at: '2026-12-30T09:00:00.000Z' });
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ version: 5, entries: { added: [serverEntry] } }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);

    const res = await svc.syncDiaryDay('2026-12-30');
    expect(res.ok).toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0][0] as string)).toBe('https://api.test/diary/2026-12-30/sync');
    const req = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(req.version).toBe(4);
    expect(req.request_id).toMatch(/[0-9a-f-]{36}/i);
    expect(req.entries.added).toHaveLength(1);
    expect(req.entries.added[0].content).toBe('Local v2');
    expect(req.entries.updated).toBeUndefined();

    const cursorRow = await db.diary_day_sync.get('2026-12-30');
    expect(cursorRow?.cursor).toBe(5);
    const applied = await db.diary_entries.get('srv-e');
    expect(applied?.content).toBe('From server');
    const pending = await db.sync_changes.where('[group_id+synced]').equals(['2026-12-30', 0]).count();
    expect(pending).toBe(0);
  });

  it('syncDiaryDay on pure refresh (no pending) still pulls server delta and advances cursor', async () => {
    await db.diary_day_sync.put({ day: '2026-12-30', cursor: 2 });
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ version: 3, entries: { added: [makeEntry({ id: 'srv-only' })] } }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);

    const res = await svc.syncDiaryDay('2026-12-30');
    expect(res.ok).toBe(true);
    const req = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(req.version).toBe(2);
    expect(req.entries).toBeUndefined();
    expect((await db.diary_entries.get('srv-only'))?.content).toBe('Hello');
    expect((await db.diary_day_sync.get('2026-12-30'))?.cursor).toBe(3);
  });

  it('partial-ack: non-conflicted diary changes acked, conflicted kept pending, cursor advances, conflict surfaced', async () => {
    const e1 = makeEntry({ id: 'e1', content: 'local1' });
    const e2 = makeEntry({ id: 'e2', content: 'local2' });
    await db.diary_entries.bulkPut([e1, e2]);
    await db.sync_changes.bulkPut([
      diaryChange(e1, 'update', '2026-12-30T10:00:00.000Z'),
      diaryChange(e2, 'update', '2026-12-30T10:00:01.000Z'),
    ]);
    await db.diary_day_sync.put({ day: '2026-12-30', cursor: 6 });

    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({
      version: 7,
      entries: { updated: [{ ...e2, content: 'server2' }] },
      conflicts: [{ kind: 'diary_entry', id: 'e1', reason: 'concurrent_edit', server: { ...e1, content: 'server1' } }],
    }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);

    const res = await svc.syncDiaryDay('2026-12-30');
    expect(res.ok).toBe(true);

    expect((await db.diary_entries.get('e2'))?.content).toBe('server2');
    expect((await db.diary_entries.get('e1'))?.content).toBe('local1');
    const pending = await db.sync_changes.where('[group_id+synced]').equals(['2026-12-30', 0]).toArray();
    expect(pending.map((p) => p.entity_id)).toEqual(['e1']);
    expect((await db.diary_day_sync.get('2026-12-30'))?.cursor).toBe(7);
    expect(svc.getState().conflicts[0]).toMatchObject({ kind: 'diary_entry', id: 'e1', reason: 'concurrent_edit' });

    const keepLocal = await svc.resolveConflict(svc.getState().conflicts[0], true);
    expect(keepLocal.ok).toBe(true);
    expect((await db.sync_changes.where('entity_id').equals('e1').count())).toBe(1);
    expect((await db.diary_entries.get('e1'))?.content).toBe('local1');
    expect(svc.getState().conflicts).toHaveLength(0);

    (svc as any).setState({ conflicts: [{ kind: 'diary_entry', id: 'e1', reason: 'concurrent_edit', server: { ...e1, content: 'server1' } }] });
    const keepServer = await svc.resolveConflict({ kind: 'diary_entry', id: 'e1', reason: 'concurrent_edit', server: { ...e1, content: 'server1' } }, false);
    expect(keepServer.ok).toBe(true);
    expect((await db.sync_changes.where('entity_id').equals('e1').count())).toBe(0);
    expect((await db.diary_entries.get('e1'))?.content).toBe('server1');
  });

  it('refreshes once on 401 during diary sync then retries with the new token and applies the delta', async () => {
    await db.diary_day_sync.put({ day: '2026-12-30', cursor: 0 });
    authStore.setSession({ access_token: 'old-access', refresh_token: 'r1' });

    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'unauthorized' }, 401))
      .mockResolvedValueOnce(jsonResponse({ access_token: 'new-access', refresh_token: 'r2' }))
      .mockResolvedValueOnce(jsonResponse({ version: 1, entries: { added: [makeEntry({ id: 'after-refresh' })] } }));
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);

    const res = await svc.syncDiaryDay('2026-12-30');
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/diary/2026-12-30/sync');
    expect(fetchMock.mock.calls[1][0]).toBe('https://api.test/auth/refresh');
    expect(fetchMock.mock.calls[2][0]).toBe('https://api.test/diary/2026-12-30/sync');
    const firstHeaders = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    const retryHeaders = (fetchMock.mock.calls[2][1] as RequestInit).headers as Record<string, string>;
    expect(firstHeaders.Authorization).toBe('Bearer old-access');
    expect(retryHeaders.Authorization).toBe('Bearer new-access');
    expect(authStore.getAccessToken()).toBe('new-access');
    expect((await db.diary_entries.get('after-refresh'))?.content).toBe('Hello');
    expect((await db.diary_day_sync.get('2026-12-30'))?.cursor).toBe(1);
  });

  it('diaryDaysToSync returns today plus at most the 7 most recent pending days', async () => {
    const today = formatLocalDay(new Date());
    const days = Array.from({ length: 9 }, (_, i) => shiftLocalDay(today, -(i + 1)));
    for (const day of days) {
      const e = makeEntry({ id: `e-${day}`, day, content: `pending ${day}` });
      await db.diary_entries.put(e);
      await db.sync_changes.put(diaryChange(e, 'insert', '2026-01-01T00:00:00.000Z'));
    }

    const svc = new SyncService(new SyncClient('https://api.test', vi.fn() as any));
    const selected = await svc.diaryDaysToSync();
    expect(selected).toHaveLength(8);
    expect(selected[0]).toBe(today);
    expect(selected.slice(1)).toEqual(days.slice(0, 7));
    expect(selected).toEqual([...selected].sort().reverse());
  });

  it('signed out: syncDiaryDay makes zero backend calls and syncAll reports signed_out', async () => {
    authStore.clearSession();
    const fetchMock = vi.fn();
    const svc = new SyncService(new SyncClient('https://api.test', fetchMock as any));
    svc.setLeader(true);

    const day = await svc.syncDiaryDay('2026-12-30');
    expect(day.ok).toBe(false);
    expect(!day.ok && day.error.code).toBe('auth_error');

    const all = await svc.syncAll();
    expect(all.ok).toBe(true);
    expect(svc.getState().status).toBe('signed_out');
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });
});
