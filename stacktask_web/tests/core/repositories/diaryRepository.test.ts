import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../src/core/db/database';
import { diaryRepository } from '../../../src/core/repositories';
import type { DiaryEntry } from '../../../src/core/models';

function entry(overrides: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    day: overrides.day ?? '2026-12-30',
    content: overrides.content ?? 'Hello',
    created_at: overrides.created_at ?? '2026-12-30T10:00:00.000Z',
    updated_at: overrides.updated_at ?? null,
    deleted_at: overrides.deleted_at ?? null,
  };
}

describe('diaryRepository', () => {
  beforeEach(async () => {
    await db.open();
    await Promise.all([
      db.diary_entries.clear(),
      db.sync_changes.clear(),
      db.task_changes.clear(),
    ]);
  });

  it('lists entries by day sorted by created_at then id, excluding tombstones', async () => {
    const a = entry({ id: 'a', created_at: '2026-12-30T10:00:00.000Z' });
    const b = entry({ id: 'b', created_at: '2026-12-30T10:00:00.000Z' });
    const c = entry({ id: 'c', created_at: '2026-12-30T09:00:00.000Z' });
    const other = entry({ id: 'd', day: '2026-12-29', created_at: '2026-12-29T10:00:00.000Z' });
    const deleted = entry({ id: 'e', deleted_at: '2026-12-30T11:00:00.000Z' });
    for (const e of [a, b, c, other, deleted]) {
      const r = await diaryRepository.insert(e);
      expect(r.ok).toBe(true);
    }
    const list = await diaryRepository.listByDay('2026-12-30');
    expect(list.ok).toBe(true);
    if (!list.ok) return;
    expect(list.value.map((e) => e.id)).toEqual(['c', 'a', 'b']);
  });

  it('updates and soft-deletes entries, writing day-keyed diary outbox rows', async () => {
    const e = entry({ id: 'e1' });
    expect((await diaryRepository.insert(e)).ok).toBe(true);
    const updated = { ...e, content: 'Edited', updated_at: '2026-12-30T10:30:00.000Z' };
    expect((await diaryRepository.update(updated)).ok).toBe(true);
    expect((await db.diary_entries.get('e1'))?.content).toBe('Edited');

    expect((await diaryRepository.softDelete(updated)).ok).toBe(true);
    const row = await db.diary_entries.get('e1');
    expect(row?.deleted_at).not.toBeNull();
    expect(row?.updated_at).not.toBeNull();
    const list = await diaryRepository.listByDay('2026-12-30');
    expect(list.ok && list.value).toEqual([]);

    const changes = await db.sync_changes.toArray();
    expect(changes.map((c) => `${c.entity_type}:${c.change_type}`).sort()).toEqual(['diary_entry:delete', 'diary_entry:insert', 'diary_entry:update']);
    for (const c of changes) {
      expect(c.group_id).toBe('2026-12-30');
      expect(c.entity_id).toBe('e1');
      expect(c.synced).toBe(0);
    }
    expect(await db.task_changes.count()).toBe(0);
  });
});
