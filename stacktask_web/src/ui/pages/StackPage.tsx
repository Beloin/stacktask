import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../store/appStore';
import type { TaskCard, TaskStatus, Note } from '../../core/models';
import { DEFAULT_GROUP_ID } from '../../core/models';
import { Modal } from '../components/Modal';
import { ConnectionStatus } from '../components/ConnectionStatus';
import { TaskMarkdown } from '../components/TaskMarkdown';
import { DiaryView } from './DiaryView';
import { useWideLayout } from '../hooks/useResponsiveLayout';
import { usePointerReorder } from '../hooks/usePointerReorder';
import { useAuthUiStore } from '../store/authStore';
import { useDiaryStore } from '../store/diaryStore';

type TaskInput = { title: string; description: string; tag: string; priority: number };

function TaskForm(props: { initial?: Partial<TaskCard>; submitLabel: string; onSubmit: (v: TaskInput) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(props.initial?.title ?? '');
  const [description, setDescription] = useState(props.initial?.description ?? '');
  const [tag, setTag] = useState(props.initial?.tag ?? 'general');
  const [priority, setPriority] = useState(props.initial?.priority ?? 1);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); props.onSubmit({ title, description, tag, priority: Number(priority) }); }}>
      <label className="label">Title<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus /></label>
      <label className="label">Description<textarea className="input min-h-28" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="label">Tag<input className="input" value={tag} onChange={(e) => setTag(e.target.value)} required /></label>
        <label className="label">Priority<input className="input" type="number" min={1} max={5} value={priority} onChange={(e) => setPriority(Number(e.target.value))} /></label>
      </div>
      <div className="flex gap-2 justify-end pt-2 border-t border-border">
        <button type="button" className="btn-secondary" onClick={props.onCancel}>Cancel</button>
        <button type="submit" className="btn">{props.submitLabel}</button>
      </div>
    </form>
  );
}

function NoteForm(props: { initial?: Partial<Note>; submitLabel: string; onSubmit: (title: string, content: string) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(props.initial?.title ?? '');
  const [content, setContent] = useState(props.initial?.content ?? '');
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); props.onSubmit(title, content); }}>
      <label className="label">Title<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <label className="label">Content<textarea className="input min-h-24" value={content} onChange={(e) => setContent(e.target.value)} /></label>
      <div className="flex gap-2 justify-end">
        <button type="button" className="btn-secondary" onClick={props.onCancel}>Cancel</button>
        <button type="submit" className="btn">{props.submitLabel}</button>
      </div>
    </form>
  );
}

export function StackPage() {
  const s = useAppStore();
  const auth = useAuthUiStore();
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<TaskCard | null>(null);
  const [detail, setDetail] = useState<TaskCard | null>(null);
  const [newGroup, setNewGroup] = useState('');
  const [addingGroup, setAddingGroup] = useState(false);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [showWallpaper, setShowWallpaper] = useState(false);
  const [view, setView] = useState<'tasks' | 'archive' | 'diary'>('tasks');
  const [switchingGroup, setSwitchingGroup] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const switchTimer = useRef<number | null>(null);
  const taskGridRef = useRef<HTMLDivElement>(null);
  const notesListRef = useRef<HTMLDivElement>(null);
  const wide = useWideLayout();
  const { dragIndex, overIndex, onPointerDown: onTaskGridPointerDown } = usePointerReorder({
    containerRef: taskGridRef,
    itemSelector: '.task-card',
    indexAttr: 'data-task-index',
    dragClass: 'task-card-dragging',
    dropClass: 'task-card-drop-target',
    onReorder: (from, to) => { void s.reorderDoing(from, to); },
  });
  const { dragIndex: noteDragIndex, overIndex: noteOverIndex, onPointerDown: onNotesPointerDown } = usePointerReorder({
    containerRef: notesListRef,
    itemSelector: '.note-item',
    indexAttr: 'data-note-index',
    dragClass: 'note-item-dragging',
    dropClass: 'note-item-drop-target',
    onReorder: (from, to) => { void s.reorderNote(from, to); },
  });

  const refreshAll = () => {
    void s.refresh();
    const diary = useDiaryStore.getState();
    void diary.openDay(diary.day);
  };

  useEffect(() => { void s.init(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => auth.init({ onDataChanged: refreshAll }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (auth.sync.lastSyncedAt) refreshAll();
  }, [auth.sync.lastSyncedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (wide) {
      setGroupsOpen(false);
      setNotesOpen(false);
    }
  }, [wide]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setGroupsOpen(false);
        setNotesOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => () => {
    if (switchTimer.current !== null) window.clearTimeout(switchTimer.current);
  }, []);

  const switchGroup = (groupId: string) => {
    if (switchTimer.current !== null) window.clearTimeout(switchTimer.current);
    setView('tasks');
    setGroupsOpen(false);
    setSwitchingGroup(false);
    switchTimer.current = window.setTimeout(() => setSwitchingGroup(true), 500);
    void s.selectGroup(groupId).finally(() => {
      if (switchTimer.current !== null) window.clearTimeout(switchTimer.current);
      switchTimer.current = null;
      setSwitchingGroup(false);
    });
  };

  const selectedGroup = useMemo(() => s.groups.find((g) => g.id === s.selectedGroupId) ?? s.groups[0], [s.groups, s.selectedGroupId]);

  if (!s.ready) return <div className="p-8 text-muted">Loading...</div>;

  const blurPx = selectedGroup?.blur_enabled ? (selectedGroup.blur_strength ?? 0) : 0;

  return (
    <div className="min-h-screen bg-bg text-text relative overflow-x-hidden">
      {s.wallpaperObjectUrl && (
        <div className="wallpaper-layer">
          <div
            className="wallpaper-image"
            style={{ backgroundImage: `url(${s.wallpaperObjectUrl})`, filter: `blur(${blurPx}px)`, transform: 'scale(1.08)' }}
          />
          <div className="wallpaper-scrim" style={{ background: `rgba(9,30,66,${Math.max(selectedGroup?.darkening ?? 0.2, 0.35)})` }} />
        </div>
      )}
      <div className="relative z-10 min-h-screen">
        <header className="topbar">
          <div className="flex items-center gap-3">
            <button className="btn-secondary wide:hidden" onClick={() => setGroupsOpen(true)} aria-label="Open groups">Groups</button>
            <span className="brand-mark" aria-hidden="true">S</span>
            <span className="text-base font-semibold tracking-tight">StackTasks</span>
          </div>
          <div className="flex items-center gap-2">
            <button className="btn-secondary wide:hidden" onClick={() => setNotesOpen(true)} aria-label="Open notes">Notes</button>
            <ConnectionStatus onDataChanged={refreshAll} />
          </div>
        </header>

        {s.error && (
          <div className="max-w-[1440px] mx-auto px-6 pt-4">
            <div className="panel border-danger text-danger flex justify-between gap-4 text-sm">
              <span>{s.error}</span>
              <button className="text-muted" onClick={s.clearError}>Dismiss</button>
            </div>
          </div>
        )}

        <div className="app-shell">
          <aside className={`sidebar-panel ${groupsOpen ? 'drawer-open' : ''}`}>
            <div className="sidebar-card space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="section-title">Groups</h2>
                <button className="icon-btn wide:hidden" onClick={() => setGroupsOpen(false)}>Close</button>
              </div>
              <nav className="space-y-0.5" aria-label="Groups">
                {s.groups.map((g) => (
                  <div key={g.id} className={`group-row ${view === 'tasks' && s.selectedGroupId === g.id ? 'group-row-active' : ''}`}>
                    <button className="text-left flex-1 truncate" onClick={() => switchGroup(g.id)}>{g.name}</button>
                    {g.id !== DEFAULT_GROUP_ID && (
                      <div className="flex gap-0.5 shrink-0">
                        <button className="icon-btn" title="Rename group" onClick={() => { setRenameId(g.id); setRenameName(g.name); setAddingGroup(false); }}>✎</button>
                        <button className="icon-btn text-danger" title="Delete group" onClick={() => { if (confirm(`Delete group "${g.name}"?`)) void s.deleteGroup(g.id); }}>×</button>
                      </div>
                    )}
                  </div>
                ))}
              </nav>
              {renameId && (
                <form className="subcard space-y-2" onSubmit={(e) => { e.preventDefault(); void s.renameGroup(renameId, renameName); setRenameId(null); }}>
                  <input className="input" value={renameName} onChange={(e) => setRenameName(e.target.value)} aria-label="Rename group" autoFocus />
                  <div className="flex justify-end gap-1">
                    <button className="btn text-xs" type="submit">Save</button>
                    <button className="btn-quiet text-xs" type="button" onClick={() => setRenameId(null)}>Cancel</button>
                  </div>
                </form>
              )}
              <div className="border-t border-border pt-3 space-y-2">
                {addingGroup ? (
                  <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); const name = newGroup.trim(); if (!name) return; void s.createGroup(name); setNewGroup(''); setAddingGroup(false); }}>
                    <input
                      className="input"
                      value={newGroup}
                      onChange={(e) => setNewGroup(e.target.value)}
                      placeholder="Group name"
                      aria-label="New group"
                      autoFocus
                      onKeyDown={(e) => { if (e.key === 'Escape') { setNewGroup(''); setAddingGroup(false); } }}
                    />
                    <div className="flex justify-end gap-1">
                      <button className="btn text-xs" type="submit">Add</button>
                      <button className="btn-quiet text-xs" type="button" onClick={() => { setNewGroup(''); setAddingGroup(false); }}>Cancel</button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center gap-1 flex-wrap">
                    <button className="btn-quiet text-left" aria-label="Add group" onClick={() => { setRenameId(null); setAddingGroup(true); }}>+ Add group</button>
                    <button
                      className={`btn-quiet ${view === 'diary' ? 'text-accent font-semibold bg-accent-soft hover:bg-accent-soft' : ''}`}
                      aria-label="Open diary"
                      onClick={() => { setView('diary'); setGroupsOpen(false); }}
                    >Diary</button>
                  </div>
                )}
                <div>
                  <button
                    className={`btn-quiet w-full flex items-center gap-1.5 ${view === 'archive' ? 'text-accent font-semibold bg-accent-soft hover:bg-accent-soft' : ''}`}
                    aria-label="Open archive"
                    onClick={() => { setView('archive'); setGroupsOpen(false); }}
                  >
                    <span>Archive</span>
                    <span className="text-xs text-muted">{s.archiveTotalCount}</span>
                  </button>
                </div>
              </div>
              <div className="border-t border-border pt-3">
                <button className="btn-quiet w-full text-left" onClick={() => setShowWallpaper(true)}>Wallpaper</button>
              </div>
            </div>
          </aside>
          {groupsOpen && <button className="drawer-backdrop wide:hidden" aria-label="Close groups" onClick={() => setGroupsOpen(false)} />}

          <main className="main-column">
            {view === 'tasks' ? (
              <>
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div>
                    <h1 className="text-2xl font-semibold tracking-tight">{selectedGroup?.name ?? 'Group'}</h1>
                    <div className="text-sm text-muted mt-0.5">{s.doing.length} {s.doing.length === 1 ? 'task' : 'tasks'}</div>
                  </div>
                  <button className="btn" onClick={() => { setEditing(null); setShowAdd(true); }}>Add task</button>
                </div>
                {switchingGroup && (
                  <div className="switch-loader" role="status" aria-label="Loading group">
                    <span className="switch-spinner" aria-hidden="true" />
                    <span>Loading group...</span>
                  </div>
                )}
                {s.doing.length === 0 ? (
                  <div className="panel text-sm text-muted">No tasks yet. Add one to get started.</div>
                ) : (
                  <div ref={taskGridRef} className="task-grid" onPointerDown={onTaskGridPointerDown}>
                    {s.doing.map((task, index) => (
                      <article key={task.id} data-task-index={index} className={`task-card ${dragIndex === index ? 'task-card-dragging' : ''} ${overIndex === index ? 'task-card-drop-target' : ''}`.trim()}>
                        <h3 className="font-semibold text-base leading-snug">{task.title}</h3>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="pill">{task.tag}</span>
                          <span className="pill">Priority {task.priority}</span>
                        </div>
                        {task.description && <TaskMarkdown text={task.description} compact />}
                        <div className="flex gap-1 flex-wrap pt-2 border-t border-border">
                          <button className="btn-quiet text-xs" onClick={() => setDetail(task)}>Details</button>
                          <button className="btn-quiet text-xs" onClick={() => { setShowAdd(false); setEditing(task); }}>Edit</button>
                          <button className="btn-quiet text-xs" onClick={() => void s.completeTask(task)}>Complete</button>
                          <button className="btn-quiet text-xs" onClick={() => void s.ignoreTask(task)}>Ignore</button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </>
            ) : view === 'archive' ? (
              <>
                <div className="flex items-center justify-between gap-3 flex-wrap mb-5">
                  <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Archive</h1>
                    <div className="text-sm text-muted mt-0.5">{s.archive.length} {s.archiveStatus} {s.archive.length === 1 ? 'task' : 'tasks'}</div>
                  </div>
                  <div className="flex gap-2">
                    <select className="input !w-auto" value={s.archiveStatus} aria-label="Archive status" onChange={(e) => void s.setArchiveStatus(e.target.value as TaskStatus)}>
                      <option value="done">Done</option>
                      <option value="ignored">Ignored</option>
                    </select>
                    <select className="input !w-auto" value={s.archiveGroupFilter ?? ''} aria-label="Archive group filter" onChange={(e) => void s.setArchiveGroupFilter(e.target.value || null)}>
                      <option value="">All groups</option>
                      {s.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                    </select>
                  </div>
                </div>
                {s.archive.length === 0 ? (
                  <div className="panel text-sm text-muted">No archived tasks.</div>
                ) : (
                  <div className="task-grid">
                    {s.archive.map((task) => (
                      <article key={task.id} className="task-card">
                        <div className="font-semibold text-base">{task.title}</div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="pill">{task.tag}</span>
                          <span className="pill">{task.status}</span>
                        </div>
                        {task.description && <TaskMarkdown text={task.description} compact />}
                        <div className="flex gap-1 pt-2 border-t border-border">
                          <button className="btn-quiet text-xs" onClick={() => void s.restoreTask(task)}>Restore</button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <DiaryView />
            )}
          </main>

          <aside className={`notes-panel ${notesOpen ? 'drawer-open' : ''}`}>
            <div className="notes-card space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="section-title">Notes</h2>
                <div className="flex gap-1">
                  <button className="btn-quiet text-xs" onClick={() => { setEditingNote(null); setShowNoteForm(true); }}>+ Add</button>
                  <button className="icon-btn wide:hidden" onClick={() => setNotesOpen(false)}>Close</button>
                </div>
              </div>
              {showNoteForm && !editingNote && (
                <NoteForm submitLabel="Create" onCancel={() => setShowNoteForm(false)} onSubmit={(title, content) => { void s.addNote(title, content); setShowNoteForm(false); }} />
              )}
              {editingNote && (
                <NoteForm initial={editingNote} submitLabel="Save" onCancel={() => setEditingNote(null)} onSubmit={(title, content) => { void s.editNote(editingNote, title, content); setEditingNote(null); }} />
              )}
              <div ref={notesListRef} className="space-y-2" onPointerDown={onNotesPointerDown}>
                {s.notes.length === 0 && <div className="text-sm text-muted">No notes.</div>}
                {s.notes.map((note, index) => (
                  <div
                    key={note.id}
                    data-note-index={index}
                    className={`subcard note-item space-y-2 ${noteDragIndex === index ? 'note-item-dragging' : ''} ${noteOverIndex === index ? 'note-item-drop-target' : ''}`.trim()}
                  >
                    <div className="font-medium text-sm">{note.title}</div>
                    {note.content && <TaskMarkdown text={note.content} compact className="!max-h-24" />}
                    <div className="flex gap-1 pt-1 border-t border-border">
                      <button className="btn-quiet text-xs" onClick={() => { setShowNoteForm(false); setEditingNote(note); }}>Edit</button>
                      <button className="btn-quiet text-xs text-danger" onClick={() => { if (confirm('Delete note?')) void s.deleteNote(note); }}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
          {notesOpen && <button className="drawer-backdrop wide:hidden" aria-label="Close notes" onClick={() => setNotesOpen(false)} />}
        </div>
      </div>

      {showAdd && !editing && (
        <Modal title="Add task" onClose={() => setShowAdd(false)}>
          <TaskForm submitLabel="Add task" onCancel={() => setShowAdd(false)} onSubmit={(v) => { void s.addTask({ ...v, timeEstimate: '' }); setShowAdd(false); }} />
        </Modal>
      )}
      {editing && (
        <Modal title="Edit task" onClose={() => setEditing(null)}>
          <TaskForm initial={editing} submitLabel="Save task" onCancel={() => setEditing(null)} onSubmit={(v) => { void s.editTask(editing, { ...v, timeEstimate: editing.time_estimate ?? '' }); setEditing(null); }} />
        </Modal>
      )}
      {detail && (
        <Modal title="Task details" onClose={() => setDetail(null)}>
          <div className="space-y-4">
            <div><div className="text-xs text-muted">Title</div><div className="text-lg font-semibold">{detail.title}</div></div>
            <div className="flex gap-2 flex-wrap"><span className="pill">{detail.tag}</span><span className="pill">priority {detail.priority}</span><span className="pill">{detail.status}</span></div>
            <div>
              <div className="text-xs text-muted">Description</div>
              {detail.description.trim() ? (
                <TaskMarkdown text={detail.description} className="mt-1" />
              ) : (
                <div className="text-sm text-muted mt-1">No description.</div>
              )}
            </div>
            <div className="flex gap-2 justify-end pt-3 border-t border-border">
              <button className="btn-secondary" onClick={() => { setEditing(detail); setDetail(null); }}>Edit</button>
              <button className="btn" onClick={() => setDetail(null)}>Close</button>
            </div>
          </div>
        </Modal>
      )}
      {showWallpaper && selectedGroup && (
        <Modal title="Wallpaper" onClose={() => setShowWallpaper(false)}>
          <div className="space-y-4">
            <p className="text-sm text-muted">Per-group wallpaper. Image stored locally in IndexedDB (`appblob://` URI). No file paths on web.</p>
            <div className="flex gap-2 flex-wrap">
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void s.setWallpaper(f); e.currentTarget.value = ''; }} />
              <button className="btn" onClick={() => fileRef.current?.click()}>Upload image</button>
              <button className="btn-secondary" onClick={() => void s.removeWallpaper()} disabled={!selectedGroup.wallpaper_uri}>Remove</button>
            </div>
            <label className="label">Darkening ({selectedGroup.darkening.toFixed(2)})
              <input type="range" min={0} max={0.9} step={0.05} value={selectedGroup.darkening} onChange={(e) => void s.updateWallpaperSettings({ blurEnabled: selectedGroup.blur_enabled, blurStrength: selectedGroup.blur_strength, darkening: Number(e.target.value) })} />
            </label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selectedGroup.blur_enabled} onChange={(e) => void s.updateWallpaperSettings({ blurEnabled: e.target.checked, blurStrength: selectedGroup.blur_strength, darkening: selectedGroup.darkening })} /> Blur enabled</label>
            <label className="label">Blur strength ({selectedGroup.blur_strength}px)
              <input type="range" min={0} max={25} step={1} value={selectedGroup.blur_strength} disabled={!selectedGroup.blur_enabled} onChange={(e) => void s.updateWallpaperSettings({ blurEnabled: selectedGroup.blur_enabled, blurStrength: Number(e.target.value), darkening: selectedGroup.darkening })} />
            </label>
            {s.wallpaperObjectUrl && <img src={s.wallpaperObjectUrl} alt="Wallpaper preview" className="rounded-lg border border-border max-h-56 object-cover w-full" />}
          </div>
        </Modal>
      )}
    </div>
  );
}
