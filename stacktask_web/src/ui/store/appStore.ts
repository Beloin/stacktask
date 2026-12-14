import { create } from 'zustand';
import type { TaskCard, TaskGroup, Note, TaskStatus } from '../../core/models';
import { taskService, groupService, noteService, stateService } from '../../core/services';
import { DEFAULT_GROUP_ID } from '../../core/models';

interface AppState {
  ready: boolean;
  groups: TaskGroup[];
  selectedGroupId: string;
  doing: TaskCard[];
  archiveStatus: TaskStatus;
  archiveGroupFilter: string | null;
  archive: TaskCard[];
  notes: Note[];
  error: string | null;
  syncHint: string;

  init: () => Promise<void>;
  selectGroup: (groupId: string) => Promise<void>;
  refresh: () => Promise<void>;

  createGroup: (name: string) => Promise<void>;
  renameGroup: (id: string, name: string) => Promise<void>;
  deleteGroup: (id: string) => Promise<void>;

  addTask: (input: { title: string; description: string; tag: string; timeEstimate: string; priority: number }) => Promise<void>;
  editTask: (task: TaskCard, input: { title: string; description: string; tag: string; timeEstimate: string; priority: number }) => Promise<void>;
  completeTask: (task: TaskCard) => Promise<void>;
  ignoreTask: (task: TaskCard) => Promise<void>;
  restoreTask: (task: TaskCard) => Promise<void>;
  deleteTask: (task: TaskCard) => Promise<void>;
  reorderDoing: (from: number, to: number) => Promise<void>;

  setArchiveStatus: (status: TaskStatus) => Promise<void>;
  setArchiveGroupFilter: (groupId: string | null) => Promise<void>;

  addNote: (title: string, content: string) => Promise<void>;
  editNote: (note: Note, title: string, content: string) => Promise<void>;
  deleteNote: (note: Note) => Promise<void>;
  reorderNote: (from: number, to: number) => Promise<void>;

  clearError: () => void;
}

async function loadAll(selectedGroupId: string, archiveStatus: TaskStatus, archiveGroupFilter: string | null) {
  const [groupsRes, doingRes, archiveRes, notesRes] = await Promise.all([
    groupService.list(),
    taskService.listDoing(selectedGroupId),
    taskService.listArchive(archiveGroupFilter ?? selectedGroupId, archiveStatus),
    noteService.list(selectedGroupId),
  ]);
  return { groupsRes, doingRes, archiveRes, notesRes };
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  groups: [],
  selectedGroupId: DEFAULT_GROUP_ID,
  doing: [],
  archiveStatus: 'done',
  archiveGroupFilter: null,
  archive: [],
  notes: [],
  error: null,
  syncHint: 'Sign in to sync (optional)',

  init: async () => {
    await groupService.ensureDefault();
    const stateRes = await stateService.get();
    const selectedGroupId = stateRes.ok && stateRes.value.selected_group_id ? stateRes.value.selected_group_id : DEFAULT_GROUP_ID;
    const archiveGroupFilter = stateRes.ok ? stateRes.value.archive_group_filter : null;
    const archiveStatus: TaskStatus = 'done';
    const { groupsRes, doingRes, archiveRes, notesRes } = await loadAll(selectedGroupId, archiveStatus, archiveGroupFilter);
    set({
      ready: true,
      selectedGroupId,
      archiveGroupFilter,
      archiveStatus,
      groups: groupsRes.ok ? groupsRes.value : [],
      doing: doingRes.ok ? doingRes.value : [],
      archive: archiveRes.ok ? archiveRes.value : [],
      notes: notesRes.ok ? notesRes.value : [],
      error: !groupsRes.ok ? groupsRes.error.message : !doingRes.ok ? doingRes.error.message : !archiveRes.ok ? archiveRes.error.message : !notesRes.ok ? notesRes.error.message : null,
    });
  },

  refresh: async () => {
    const { selectedGroupId, archiveStatus, archiveGroupFilter } = get();
    const { groupsRes, doingRes, archiveRes, notesRes } = await loadAll(selectedGroupId, archiveStatus, archiveGroupFilter);
    set({
      groups: groupsRes.ok ? groupsRes.value : get().groups,
      doing: doingRes.ok ? doingRes.value : get().doing,
      archive: archiveRes.ok ? archiveRes.value : get().archive,
      notes: notesRes.ok ? notesRes.value : get().notes,
      error: !groupsRes.ok ? groupsRes.error.message : !doingRes.ok ? doingRes.error.message : !archiveRes.ok ? archiveRes.error.message : !notesRes.ok ? notesRes.error.message : null,
    });
  },

  selectGroup: async (groupId) => {
    await stateService.setSelectedGroup(groupId);
    set({ selectedGroupId: groupId });
    await get().refresh();
  },

  createGroup: async (name) => {
    const res = await groupService.create(name);
    if (!res.ok) return set({ error: res.error.message });
    await get().refresh();
  },
  renameGroup: async (id, name) => {
    const res = await groupService.rename(id, name);
    if (!res.ok) return set({ error: res.error.message });
    await get().refresh();
  },
  deleteGroup: async (id) => {
    const res = await groupService.remove(id);
    if (!res.ok) return set({ error: res.error.message });
    const { selectedGroupId } = get();
    if (selectedGroupId === id) {
      await stateService.setSelectedGroup(DEFAULT_GROUP_ID);
      set({ selectedGroupId: DEFAULT_GROUP_ID });
    }
    await get().refresh();
  },

  addTask: async (input) => {
    const res = await taskService.create({
      groupId: get().selectedGroupId,
      title: input.title,
      description: input.description,
      tag: input.tag,
      timeEstimate: input.timeEstimate || null,
      priority: input.priority,
    });
    if (!res.ok) return set({ error: res.error.message });
    await get().refresh();
  },
  editTask: async (task, input) => {
    const res = await taskService.update(task, { ...input, timeEstimate: input.timeEstimate || null });
    if (!res.ok) return set({ error: res.error.message });
    await get().refresh();
  },
  completeTask: async (task) => { const r = await taskService.complete(task); if (!r.ok) return set({ error: r.error.message }); await get().refresh(); },
  ignoreTask: async (task) => { const r = await taskService.ignore(task); if (!r.ok) return set({ error: r.error.message }); await get().refresh(); },
  restoreTask: async (task) => { const r = await taskService.restore(task); if (!r.ok) return set({ error: r.error.message }); await get().refresh(); },
  deleteTask: async (task) => { const r = await taskService.remove(task); if (!r.ok) return set({ error: r.error.message }); await get().refresh(); },
  reorderDoing: async (from, to) => {
    const list = [...get().doing];
    if (from < 0 || from >= list.length || to < 0 || to >= list.length) return;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    set({ doing: list });
    const r = await taskService.reorderDoing(get().selectedGroupId, list.map((t) => t.id));
    if (!r.ok) { set({ error: r.error.message }); await get().refresh(); }
  },

  setArchiveStatus: async (status) => { set({ archiveStatus: status }); await get().refresh(); },
  setArchiveGroupFilter: async (groupId) => {
    await stateService.setArchiveGroupFilter(groupId);
    set({ archiveGroupFilter: groupId });
    await get().refresh();
  },

  addNote: async (title, content) => { const r = await noteService.create(get().selectedGroupId, title, content); if (!r.ok) return set({ error: r.error.message }); await get().refresh(); },
  editNote: async (note, title, content) => { const r = await noteService.update(note, title, content); if (!r.ok) return set({ error: r.error.message }); await get().refresh(); },
  deleteNote: async (note) => { const r = await noteService.remove(note); if (!r.ok) return set({ error: r.error.message }); await get().refresh(); },
  reorderNote: async (from, to) => {
    const list = [...get().notes];
    if (from < 0 || from >= list.length || to < 0 || to >= list.length) return;
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    set({ notes: list });
    const r = await noteService.reorder(get().selectedGroupId, list.map((n) => n.id));
    if (!r.ok) { set({ error: r.error.message }); await get().refresh(); }
  },

  clearError: () => set({ error: null }),
}));
