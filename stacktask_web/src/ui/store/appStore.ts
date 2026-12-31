import { create } from 'zustand';
import type { TaskCard, TaskGroup, Note, TaskStatus } from '../../core/models';
import { taskService, groupService, noteService, stateService, wallpaperService } from '../../core/services';
import { DEFAULT_GROUP_ID } from '../../core/models';

interface AppState {
  ready: boolean;
  groups: TaskGroup[];
  selectedGroupId: string;
  doing: TaskCard[];
  archiveStatus: TaskStatus;
  archiveGroupFilter: string | null;
  archive: TaskCard[];
  archiveTotalCount: number;
  notes: Note[];
  error: string | null;
  syncHint: string;
  wallpaperObjectUrl: string | null;

  init: () => Promise<void>;
  selectGroup: (groupId: string) => Promise<void>;
  refresh: () => Promise<void>;
  refreshWallpaper: () => Promise<void>;

  createGroup: (name: string) => Promise<void>;
  renameGroup: (id: string, name: string) => Promise<void>;
  deleteGroup: (id: string) => Promise<void>;
  setWallpaper: (file: File) => Promise<void>;
  removeWallpaper: () => Promise<void>;
  updateWallpaperSettings: (s: { blurEnabled: boolean; blurStrength: number; darkening: number }) => Promise<void>;

  addTask: (input: { title: string; description: string; tag: string; timeEstimate: string; priority: number }) => Promise<void>;
  editTask: (task: TaskCard, input: { title: string; description: string; tag: string; timeEstimate: string; priority: number }) => Promise<void>;
  completeTask: (task: TaskCard) => Promise<void>;
  ignoreTask: (task: TaskCard) => Promise<void>;
  restoreTask: (task: TaskCard) => Promise<void>;
  deleteTask: (task: TaskCard) => Promise<void>;
  reorderDoing: (from: number, to: number) => Promise<void>;
  cycleDoing: () => Promise<void>;

  setArchiveStatus: (status: TaskStatus) => Promise<void>;
  setArchiveGroupFilter: (groupId: string | null) => Promise<void>;

  addNote: (title: string, content: string) => Promise<void>;
  editNote: (note: Note, title: string, content: string) => Promise<void>;
  deleteNote: (note: Note) => Promise<void>;
  reorderNote: (from: number, to: number) => Promise<void>;

  clearError: () => void;
}

async function loadAll(selectedGroupId: string, archiveStatus: TaskStatus, archiveGroupFilter: string | null) {
  const [groupsRes, doingRes, archiveRes, notesRes, archiveCountRes] = await Promise.all([
    groupService.list(),
    taskService.listDoing(selectedGroupId),
    taskService.listArchive(archiveGroupFilter, archiveStatus),
    noteService.list(selectedGroupId),
    taskService.countArchiveAll(),
  ]);
  return { groupsRes, doingRes, archiveRes, notesRes, archiveCountRes };
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  groups: [],
  selectedGroupId: DEFAULT_GROUP_ID,
  doing: [],
  archiveStatus: 'done',
  archiveGroupFilter: null,
  archive: [],
  archiveTotalCount: 0,
  notes: [],
  error: null,
  syncHint: 'Sign in to sync (optional)',
  wallpaperObjectUrl: null,

  init: async () => {
    await groupService.ensureDefault();
    const stateRes = await stateService.get();
    const selectedGroupId = stateRes.ok && stateRes.value.selected_group_id ? stateRes.value.selected_group_id : DEFAULT_GROUP_ID;
    const archiveGroupFilter = stateRes.ok ? stateRes.value.archive_group_filter : null;
    const archiveStatus: TaskStatus = 'done';
    const { groupsRes, doingRes, archiveRes, notesRes, archiveCountRes } = await loadAll(selectedGroupId, archiveStatus, archiveGroupFilter);
    const groups = groupsRes.ok ? groupsRes.value : [];
    const selectedGroup = groups.find((g) => g.id === selectedGroupId) ?? groups[0];
    let wallpaperObjectUrl: string | null = null;
    if (selectedGroup?.wallpaper_uri) {
      const w = await wallpaperService.loadObjectUrl(selectedGroup.wallpaper_uri);
      wallpaperObjectUrl = w.ok ? w.value : null;
    }
    set({
      ready: true,
      selectedGroupId,
      archiveGroupFilter,
      archiveStatus,
      groups,
      doing: doingRes.ok ? doingRes.value : [],
      archive: archiveRes.ok ? archiveRes.value : [],
      archiveTotalCount: archiveCountRes.ok ? archiveCountRes.value : 0,
      notes: notesRes.ok ? notesRes.value : [],
      wallpaperObjectUrl,
      error: !groupsRes.ok ? groupsRes.error.message : !doingRes.ok ? doingRes.error.message : !archiveRes.ok ? archiveRes.error.message : !notesRes.ok ? notesRes.error.message : null,
    });
  },

  refresh: async () => {
    const { selectedGroupId, archiveStatus, archiveGroupFilter } = get();
    const { groupsRes, doingRes, archiveRes, notesRes, archiveCountRes } = await loadAll(selectedGroupId, archiveStatus, archiveGroupFilter);
    set({
      groups: groupsRes.ok ? groupsRes.value : get().groups,
      doing: doingRes.ok ? doingRes.value : get().doing,
      archive: archiveRes.ok ? archiveRes.value : get().archive,
      archiveTotalCount: archiveCountRes.ok ? archiveCountRes.value : get().archiveTotalCount,
      notes: notesRes.ok ? notesRes.value : get().notes,
      error: !groupsRes.ok ? groupsRes.error.message : !doingRes.ok ? doingRes.error.message : !archiveRes.ok ? archiveRes.error.message : !notesRes.ok ? notesRes.error.message : null,
    });
  },

  refreshWallpaper: async () => {
    const { groups, selectedGroupId, wallpaperObjectUrl } = get();
    const group = groups.find((g) => g.id === selectedGroupId);
    if (wallpaperObjectUrl) URL.revokeObjectURL(wallpaperObjectUrl);
    if (!group?.wallpaper_uri) {
      set({ wallpaperObjectUrl: null });
      return;
    }
    const r = await wallpaperService.loadObjectUrl(group.wallpaper_uri);
    if (!r.ok) set({ wallpaperObjectUrl: null, error: r.error.message });
    else set({ wallpaperObjectUrl: r.value });
  },

  selectGroup: async (groupId) => {
    await stateService.setSelectedGroup(groupId);
    set({ selectedGroupId: groupId });
    await get().refresh();
    await get().refreshWallpaper();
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
    await get().refreshWallpaper();
  },

  setWallpaper: async (file) => {
    const group = get().groups.find((g) => g.id === get().selectedGroupId);
    if (!group) return;
    const res = await wallpaperService.setWallpaper(group, file);
    if (!res.ok) return set({ error: res.error.message });
    await get().refresh();
    await get().refreshWallpaper();
  },

  removeWallpaper: async () => {
    const group = get().groups.find((g) => g.id === get().selectedGroupId);
    if (!group) return;
    const res = await wallpaperService.removeWallpaper(group);
    if (!res.ok) return set({ error: res.error.message });
    await get().refresh();
    await get().refreshWallpaper();
  },

  updateWallpaperSettings: async (settings) => {
    const group = get().groups.find((g) => g.id === get().selectedGroupId);
    if (!group) return;
    const res = await wallpaperService.updateSettings(group, settings);
    if (!res.ok) return set({ error: res.error.message });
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
  cycleDoing: async () => {
    const list = [...get().doing];
    if (list.length < 2) return;
    list.push(list.shift()!);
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
