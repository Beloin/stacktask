import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureDefaultState } from '../../../src/core/db/database';
import { taskService, groupService, noteService, stateService } from '../../../src/core/services';
import { DEFAULT_GROUP_ID } from '../../../src/core/models';

async function resetDb() {
  await db.open();
  await Promise.all([
    db.tasks.clear(), db.notes.clear(), db.task_changes.clear(), db.sync_changes.clear(),
    db.group_sync.clear(), db.main_state.clear(), db.wallpaper_blobs.clear(), db.task_groups.clear(),
  ]);
  await ensureDefaultState();
}

describe('services', () => {
  beforeEach(async () => { await resetDb(); });

  it('validates task create/update', async () => {
    const bad = await taskService.create({ groupId: DEFAULT_GROUP_ID, title: ' ', tag: 'x' });
    expect(bad.ok).toBe(false);
    const okRes = await taskService.create({ groupId: DEFAULT_GROUP_ID, title: 'A', tag: 'work', description: 'd' });
    expect(okRes.ok).toBe(true);
    if (!okRes.ok) return;
    const badUpdate = await taskService.update(okRes.value, { title: '', tag: 'work' });
    expect(badUpdate.ok).toBe(false);
  });

  it('creates, completes, ignores, restores, deletes tasks', async () => {
    const created = await taskService.create({ groupId: DEFAULT_GROUP_ID, title: 'A', tag: 'work' });
    if (!created.ok) throw new Error('create failed');
    const done = await taskService.complete(created.value);
    expect(done.ok && done.value.status).toBe('done');
    if (!done.ok) return;
    const restored = await taskService.restore(done.value);
    expect(restored.ok && restored.value.status).toBe('doing');
    if (!restored.ok) return;
    const ignored = await taskService.ignore(restored.value);
    expect(ignored.ok && ignored.value.status).toBe('ignored');
    if (!ignored.ok) return;
    const del = await taskService.remove(ignored.value);
    expect(del.ok).toBe(true);
    const all = await db.tasks.toArray();
    expect(all).toHaveLength(0);
  });

  it('reorders doing tasks by id list', async () => {
    const a = await taskService.create({ groupId: DEFAULT_GROUP_ID, title: 'A', tag: 't' });
    const b = await taskService.create({ groupId: DEFAULT_GROUP_ID, title: 'B', tag: 't' });
    const c = await taskService.create({ groupId: DEFAULT_GROUP_ID, title: 'C', tag: 't' });
    if (!a.ok || !b.ok || !c.ok) throw new Error('setup');
    const r = await taskService.reorderDoing(DEFAULT_GROUP_ID, [c.value.id, a.value.id, b.value.id]);
    expect(r.ok).toBe(true);
    const doing = await taskService.listDoing(DEFAULT_GROUP_ID);
    expect(doing.ok && doing.value.map((t) => t.title)).toEqual(['C', 'A', 'B']);
  });

  it('group service blocks default rename/delete and supports CRUD', async () => {
    const badRename = await groupService.rename(DEFAULT_GROUP_ID, 'No');
    expect(badRename.ok).toBe(false);
    const g = await groupService.create('G1');
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    const renamed = await groupService.rename(g.value.id, 'G2');
    expect(renamed.ok && renamed.value.name).toBe('G2');
  });

  it('note service validates and reorders', async () => {
    const bad = await noteService.create(DEFAULT_GROUP_ID, ' ', ' ');
    expect(bad.ok).toBe(false);
    const n1 = await noteService.create(DEFAULT_GROUP_ID, 'N1', 'c');
    const n2 = await noteService.create(DEFAULT_GROUP_ID, 'N2', 'c');
    if (!n1.ok || !n2.ok) throw new Error('setup');
    await noteService.reorder(DEFAULT_GROUP_ID, [n2.value.id, n1.value.id]);
    const list = await noteService.list(DEFAULT_GROUP_ID);
    expect(list.ok && list.value[0].id).toBe(n2.value.id);
  });

  it('state service restores selected group and archive filter', async () => {
    const g = await groupService.create('G');
    if (!g.ok) throw new Error('setup');
    await stateService.setSelectedGroup(g.value.id);
    await stateService.setArchiveGroupFilter(g.value.id);
    const st = await stateService.get();
    expect(st.ok && st.value.selected_group_id).toBe(g.value.id);
    expect(st.ok && st.value.archive_group_filter).toBe(g.value.id);
  });
});
