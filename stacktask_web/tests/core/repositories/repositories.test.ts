import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureDefaultState } from '../../../src/core/db/database';
import { groupRepository, taskRepository, noteRepository, stateRepository } from '../../../src/core/repositories';
import { DEFAULT_GROUP_ID } from '../../../src/core/models';
import type { TaskCard } from '../../../src/core/models';

async function resetDb() {
  await db.open();
  await Promise.all([
    db.tasks.clear(),
    db.notes.clear(),
    db.task_changes.clear(),
    db.sync_changes.clear(),
    db.group_sync.clear(),
    db.main_state.clear(),
    db.wallpaper_blobs.clear(),
    db.task_groups.clear(),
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
    created_at: overrides.created_at ?? new Date().toISOString(),
  };
}

describe('repositories', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('seeds default group and protects it', async () => {
    const groups = await groupRepository.list();
    expect(groups.ok && groups.value.some((g) => g.id === DEFAULT_GROUP_ID)).toBe(true);
    const rename = await groupRepository.rename(DEFAULT_GROUP_ID, 'x');
    const del = await groupRepository.remove(DEFAULT_GROUP_ID);
    expect(rename.ok).toBe(false);
    expect(del.ok).toBe(false);
  });

  it('creates, renames, deletes groups and cleans related rows', async () => {
    const created = await groupRepository.create('Work');
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await taskRepository.insert(makeTask({ group_id: created.value.id, id: 't1' }));
    await noteRepository.create(created.value.id, 'n', 'c');
    const renamed = await groupRepository.rename(created.value.id, 'Work2');
    expect(renamed.ok && renamed.value.name).toBe('Work2');
    const removed = await groupRepository.remove(created.value.id);
    expect(removed.ok).toBe(true);
    expect(await db.tasks.where('group_id').equals(created.value.id).count()).toBe(0);
    expect(await db.notes.where('group_id').equals(created.value.id).count()).toBe(0);
  });

  it('task reorder updates only doing task positions in group', async () => {
    const t1 = makeTask({ id: 'a', position: 0 });
    const t2 = makeTask({ id: 'b', position: 1 });
    const t3 = makeTask({ id: 'c', position: 2, status: 'done' });
    await taskRepository.insert(t1);
    await taskRepository.insert(t2);
    await taskRepository.insert(t3);
    const r = await taskRepository.reorderDoing(DEFAULT_GROUP_ID, ['b', 'a']);
    expect(r.ok).toBe(true);
    const doing = await taskRepository.listByGroup(DEFAULT_GROUP_ID, 'doing');
    expect(doing.ok && doing.value.map((t) => t.id)).toEqual(['b', 'a']);
    const done = await taskRepository.listByGroup(DEFAULT_GROUP_ID, 'done');
    expect(done.ok && done.value[0].position).toBe(2);
  });

  it('note reorder updates positions', async () => {
    const n1 = await noteRepository.create(DEFAULT_GROUP_ID, '1', '');
    const n2 = await noteRepository.create(DEFAULT_GROUP_ID, '2', '');
    if (!n1.ok || !n2.ok) throw new Error('setup failed');
    const r = await noteRepository.reorder(DEFAULT_GROUP_ID, [n2.value.id, n1.value.id]);
    expect(r.ok).toBe(true);
    const notes = await noteRepository.listByGroup(DEFAULT_GROUP_ID);
    expect(notes.ok && notes.value.map((n) => n.id)).toEqual([n2.value.id, n1.value.id]);
  });

  it('persists selected group and archive filter state', async () => {
    const g = await groupRepository.create('Z');
    if (!g.ok) throw new Error('setup failed');
    await stateRepository.setSelectedGroup(g.value.id);
    await stateRepository.setArchiveGroupFilter(g.value.id);
    const state = await stateRepository.get();
    expect(state.ok && state.value.selected_group_id).toBe(g.value.id);
    expect(state.ok && state.value.archive_group_filter).toBe(g.value.id);
  });
});
