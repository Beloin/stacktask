import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../../src/core/db/database';
import { diaryService } from '../../../src/core/services';
import { formatLocalDay, shiftLocalDay } from '../../../src/core/models';

describe('diaryService', () => {
  beforeEach(async () => {
    await db.open();
    await db.diary_entries.clear();
    await db.sync_changes.clear();
  });

  it('validates day and content on list/create', async () => {
    expect((await diaryService.listByDay('2026-02-30')).ok).toBe(false);
    expect((await diaryService.listByDay('nope')).ok).toBe(false);
    expect((await diaryService.create('   ')).ok).toBe(false);
    expect((await diaryService.create('x', '2026-02-30')).ok).toBe(false);
  });

  it('trims content, defaults day to today, and preserves day/created_at on edit', async () => {
    const day = formatLocalDay(new Date());
    const created = await diaryService.create('  **hello**  ', day);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.value.content).toBe('**hello**');
    expect(created.value.day).toBe(day);
    expect(created.value.updated_at).toBeNull();
    expect(created.value.deleted_at).toBeNull();

    expect((await diaryService.update(created.value, '   ')).ok).toBe(false);
    const edited = await diaryService.update(created.value, '  edited  ');
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.value.content).toBe('edited');
    expect(edited.value.day).toBe(created.value.day);
    expect(edited.value.created_at).toBe(created.value.created_at);
    expect(edited.value.updated_at).not.toBeNull();

    const list = await diaryService.listByDay(day);
    expect(list.ok && list.value.map((e) => e.id)).toEqual([created.value.id]);
    const yesterday = await diaryService.listByDay(shiftLocalDay(day, -1));
    expect(yesterday.ok && yesterday.value).toEqual([]);
  });

  it('rejects editing deleted entries and tombstones on remove', async () => {
    const created = await diaryService.create('note');
    if (!created.ok) throw new Error('create failed');
    expect((await diaryService.remove(created.value)).ok).toBe(true);
    const row = await db.diary_entries.get(created.value.id);
    expect(row?.deleted_at).not.toBeNull();
    expect(row?.updated_at).not.toBeNull();
    expect((await diaryService.update(row!, 'again')).ok).toBe(false);
  });
});
