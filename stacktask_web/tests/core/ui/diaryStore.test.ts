import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../../src/core/db/database';
import { diaryService } from '../../../src/core/services';
import { dayLabel, formatLocalDay, isValidDay, shiftLocalDay } from '../../../src/core/models';
import { useDiaryStore } from '../../../src/ui/store/diaryStore';

describe('diary day helpers', () => {
  it('formats and shifts local day keys', () => {
    expect(formatLocalDay(new Date(2026, 11, 30, 23, 30))).toBe('2026-12-30');
    expect(shiftLocalDay('2026-12-30', -1)).toBe('2026-12-29');
    expect(shiftLocalDay('2026-12-30', 1)).toBe('2026-12-31');
    expect(shiftLocalDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftLocalDay('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('validates calendar days and labels today/yesterday/other', () => {
    expect(isValidDay('2026-12-30')).toBe(true);
    expect(isValidDay('2026-02-30')).toBe(false);
    expect(isValidDay('2026-2-3')).toBe(false);
    expect(isValidDay('nope')).toBe(false);
    const today = formatLocalDay(new Date());
    expect(dayLabel(today)).toBe('Today');
    expect(dayLabel(shiftLocalDay(today, -1))).toBe('Yesterday');
    expect(dayLabel('2024-05-15')).toMatch(/2024/);
  });
});

describe('diaryStore', () => {
  beforeEach(async () => {
    await db.open();
    await db.diary_entries.clear();
    await db.sync_changes.clear();
    useDiaryStore.setState({ day: formatLocalDay(new Date()), entries: [], loading: false, busy: false, error: null });
  });

  it('loads only the requested day and navigates by day', async () => {
    const today = formatLocalDay(new Date());
    const yesterday = shiftLocalDay(today, -1);
    const store = useDiaryStore.getState();
    await store.send('today entry');
    await store.openDay(yesterday);
    expect(useDiaryStore.getState().day).toBe(yesterday);
    expect(useDiaryStore.getState().entries).toEqual([]);
    await store.prevDay();
    expect(useDiaryStore.getState().day).toBe(shiftLocalDay(yesterday, -1));
    await store.nextDay();
    expect(useDiaryStore.getState().day).toBe(yesterday);
    await store.openToday();
    expect(useDiaryStore.getState().day).toBe(today);
    expect(useDiaryStore.getState().entries.map((e) => e.content)).toEqual(['today entry']);
  });

  it('sends, edits, and removes entries', async () => {
    const store = useDiaryStore.getState();
    expect(await store.send('   ')).toBe(false);
    expect(useDiaryStore.getState().entries).toHaveLength(0);
    expect(await store.send('  hello  ')).toBe(true);
    const entry = useDiaryStore.getState().entries[0];
    expect(entry.content).toBe('hello');

    expect(await store.edit(entry, '   ')).toBe(false);
    expect(useDiaryStore.getState().error).toContain('required');
    expect(await store.edit(entry, '  edited  ')).toBe(true);
    expect(useDiaryStore.getState().entries[0].content).toBe('edited');
    expect(useDiaryStore.getState().entries[0].updated_at).not.toBeNull();

    expect(await store.remove(useDiaryStore.getState().entries[0])).toBe(true);
    expect(useDiaryStore.getState().entries).toHaveLength(0);
    expect(await db.diary_entries.get(entry.id)).toMatchObject({ deleted_at: expect.any(String) });
    useDiaryStore.getState().clearError();
    expect(useDiaryStore.getState().error).toBeNull();
  });

  it('discards stale day load results on rapid navigation', async () => {
    const deferred: Record<string, { resolve: (v: any) => void }> = {};
    const spy = vi.spyOn(diaryService, 'listByDay').mockImplementation((day) => new Promise((resolve) => {
      deferred[day] = { resolve };
    }));
    try {
      const store = useDiaryStore.getState();
      const first = store.openDay('2026-12-28');
      const second = store.openDay('2026-12-29');
      deferred['2026-12-29'].resolve({ ok: true, value: [{ id: 'second', day: '2026-12-29', content: 'second', created_at: '2026-12-29T10:00:00.000Z', updated_at: null, deleted_at: null }] });
      await second;
      deferred['2026-12-28'].resolve({ ok: true, value: [{ id: 'first', day: '2026-12-28', content: 'first', created_at: '2026-12-28T10:00:00.000Z', updated_at: null, deleted_at: null }] });
      await first;
      expect(useDiaryStore.getState().day).toBe('2026-12-29');
      expect(useDiaryStore.getState().entries.map((e) => e.id)).toEqual(['second']);
    } finally {
      spy.mockRestore();
    }
  });
});
