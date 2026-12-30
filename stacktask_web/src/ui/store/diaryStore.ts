import { create } from 'zustand';
import { diaryService } from '../../core/services';
import type { DiaryEntry } from '../../core/models';
import { formatLocalDay, isValidDay, shiftLocalDay } from '../../core/models';

interface DiaryState {
  day: string;
  entries: DiaryEntry[];
  loading: boolean;
  busy: boolean;
  error: string | null;
  openToday: () => Promise<void>;
  openDay: (day: string) => Promise<void>;
  prevDay: () => Promise<void>;
  nextDay: () => Promise<void>;
  send: (content: string) => Promise<boolean>;
  edit: (entry: DiaryEntry, content: string) => Promise<boolean>;
  remove: (entry: DiaryEntry) => Promise<boolean>;
  clearError: () => void;
}

let requestToken = 0;

export const useDiaryStore = create<DiaryState>((set, get) => ({
  day: formatLocalDay(new Date()),
  entries: [],
  loading: false,
  busy: false,
  error: null,

  openToday: () => get().openDay(formatLocalDay(new Date())),

  openDay: async (day) => {
    if (!isValidDay(day)) return set({ error: 'Invalid day' });
    const token = ++requestToken;
    set({ day, entries: [], loading: true, error: null });
    const res = await diaryService.listByDay(day);
    if (token !== requestToken) return;
    if (!res.ok) return set({ loading: false, error: res.error.message });
    set({ entries: res.value, loading: false });
  },

  prevDay: () => get().openDay(shiftLocalDay(get().day, -1)),
  nextDay: () => get().openDay(shiftLocalDay(get().day, 1)),

  send: async (content) => {
    const body = content.trim();
    if (!body) return false;
    const day = get().day;
    set({ busy: true, error: null });
    const res = await diaryService.create(body, day);
    if (!res.ok) {
      set({ busy: false, error: res.error.message });
      return false;
    }
    set((s) => ({ entries: s.day === day ? [...s.entries, res.value] : s.entries, busy: false }));
    return true;
  },

  edit: async (entry, content) => {
    set({ busy: true, error: null });
    const res = await diaryService.update(entry, content);
    if (!res.ok) {
      set({ busy: false, error: res.error.message });
      return false;
    }
    set((s) => ({ entries: s.entries.map((e) => (e.id === res.value.id ? res.value : e)), busy: false }));
    return true;
  },

  remove: async (entry) => {
    set({ busy: true, error: null });
    const res = await diaryService.remove(entry);
    if (!res.ok) {
      set({ busy: false, error: res.error.message });
      return false;
    }
    set((s) => ({ entries: s.entries.filter((e) => e.id !== entry.id), busy: false }));
    return true;
  },

  clearError: () => set({ error: null }),
}));
