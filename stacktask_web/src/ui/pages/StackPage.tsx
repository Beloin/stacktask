import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../store/appStore';
import type { TaskCard, TaskStatus, Note } from '../../core/models';
import { DEFAULT_GROUP_ID } from '../../core/models';
import { backupService } from '../../core/services';
import { downloadTextFile } from '../../core/utils/download';
import { Modal } from '../components/Modal';
import { TaskMarkdown } from '../components/TaskMarkdown';
import { useCardStack } from '../hooks/useCardStack';
import { useWideLayout } from '../hooks/useResponsiveLayout';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { useAuthUiStore } from '../store/authStore';

function TaskForm(props: {
  initial?: Partial<TaskCard>;
  submitLabel: string;
  onSubmit: (v: { title: string; description: string; tag: string; timeEstimate: string; priority: number }) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(props.initial?.title ?? '');
  const [description, setDescription] = useState(props.initial?.description ?? '');
  const [tag, setTag] = useState(props.initial?.tag ?? 'general');
  const [timeEstimate, setTimeEstimate] = useState(props.initial?.time_estimate ?? '');
  const [priority, setPriority] = useState(props.initial?.priority ?? 1);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); props.onSubmit({ title, description, tag, timeEstimate, priority: Number(priority) }); }}>
      <label className="label">Title<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required autoFocus /></label>
      <label className="label">Description<textarea className="input min-h-28" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <label className="label">Tag<input className="input" value={tag} onChange={(e) => setTag(e.target.value)} required /></label>
        <label className="label">Time<input className="input" value={timeEstimate} onChange={(e) => setTimeEstimate(e.target.value)} placeholder="30m" /></label>
        <label className="label">Priority<input className="input" type="number" min={1} max={5} value={priority} onChange={(e) => setPriority(Number(e.target.value))} /></label>
      </div>
      <div className="flex gap-2 justify-end">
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
      <label className="label">Content<textarea className="input min-h-28" value={content} onChange={(e) => setContent(e.target.value)} /></label>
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
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [showWallpaper, setShowWallpaper] = useState(false);
  const [showConflicts, setShowConflicts] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [includeWallpaperBlobs, setIncludeWallpaperBlobs] = useState(false);
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importText, setImportText] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const archiveRef = useRef<HTMLElement>(null);
  const wide = useWideLayout();

  useEffect(() => { void s.init(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => auth.init({ onDataChanged: () => { void s.refresh(); } }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (auth.sync.lastSyncedAt) void s.refresh();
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

  const selectedGroup = useMemo(() => s.groups.find((g) => g.id === s.selectedGroupId) ?? s.groups[0], [s.groups, s.selectedGroupId]);
  const stack = useCardStack(s.doing, (from, to) => { void s.reorderDoing(from, to); });
  const canReorder = s.doing.length > 1;
  const stackStyle = { minHeight: `${Math.max(300, 220 + Math.min(s.doing.length, 6) * 28)}px` };

  const onExportBackup = async () => {
    setBackupBusy('export');
    setBackupMessage(null);
    const result = await backupService.exportBackup({ includeWallpaperBlobs });
    if (!result.ok) {
      setBackupBusy(null);
      setBackupMessage(`Export failed: ${result.error.message}`);
      return;
    }
    if (result.value.includesWallpaperBlobs && result.value.blobBytes >= backupService.getBlobWarningBytes()) {
      const mb = (result.value.blobBytes / (1024 * 1024)).toFixed(2);
      const proceed = confirm(`Wallpaper images add about ${mb} MB to this backup. Continue export?`);
      if (!proceed) {
        setBackupBusy(null);
        setBackupMessage('Export canceled.');
        return;
      }
    }
    downloadTextFile(result.value.filename, result.value.json);
    setBackupBusy(null);
    setBackupMessage(`Exported ${result.value.filename}.`);
  };

  const onPickImportFile = async (file: File | null) => {
    if (!file) return;
    setImportFileName(file.name);
    setImportText(await file.text());
    setBackupMessage(null);
  };

  const onImportBackup = async () => {
    if (!importText) {
      setBackupMessage('Choose a backup JSON file first.');
      return;
    }
    const parsed = backupService.parseBackupText(importText);
    if (!parsed.ok) {
      setBackupMessage(`Import failed: ${parsed.error.message}`);
      return;
    }
    const groups = parsed.value.data.task_groups.length;
    const tasks = parsed.value.data.tasks.length;
    const notes = parsed.value.data.notes.length;
    const blobs = parsed.value.data.wallpaper_blobs?.length ?? 0;
    const confirmed = confirm(
      `Import backup from ${importFileName ?? 'selected file'}? This changes local data.\n\n` +
      `Backup contains ${groups} groups, ${tasks} tasks, ${notes} notes, ${blobs} wallpaper blobs.\n` +
      `Rule: same-id records keep the newer timestamp; Default group is never renamed/deleted.`,
    );
    if (!confirmed) return;
    setBackupBusy('import');
    setBackupMessage(null);
    const result = await backupService.importBackupText(importText);
    if (!result.ok) {
      setBackupBusy(null);
      setBackupMessage(`Import failed: ${result.error.message}`);
      return;
    }
    await s.init();
    setBackupBusy(null);
    const r = result.value;
    setBackupMessage(
      `Imported. Groups +${r.groups.added}/~${r.groups.updated}/=${r.groups.skipped}, ` +
      `tasks +${r.tasks.added}/~${r.tasks.updated}/=${r.tasks.skipped}, ` +
      `notes +${r.notes.added}/~${r.notes.updated}/=${r.notes.skipped}, ` +
      `wallpapers +${r.wallpaperBlobs.added}/~${r.wallpaperBlobs.updated}/=${r.wallpaperBlobs.skipped}, ` +
      `main state ${r.mainState}.`,
    );
  };

  if (!s.ready) return <div className="p-8 text-muted">Loading...</div>;

  const blurPx = selectedGroup?.blur_enabled ? (selectedGroup.blur_strength ?? 0) : 0;

  return (
    <div className="min-h-screen bg-bg text-text relative overflow-x-hidden">
      {s.wallpaperObjectUrl && (
        <div className="wallpaper-layer">
          <div
            className="wallpaper-image"
            style={{ backgroundImage: `url(${s.wallpaperObjectUrl})`, filter: `blur(${blurPx}px)`, transform: `scale(1.08) translateY(${stack.drag && stack.drag.id === s.doing[0]?.id ? stack.drag.dy * 0.3 : 0}px)` }}
          />
          <div className="wallpaper-scrim" style={{ background: `rgba(10,11,16,${selectedGroup?.darkening ?? 0.2})` }} />
        </div>
      )}
      <div className="relative z-10 min-h-screen">
        <header className="topbar">
          <div className="flex items-center gap-3">
            <button className="btn-secondary wide:hidden" onClick={() => setGroupsOpen(true)} aria-label="Open groups">Groups</button>
            <div>
              <div className="text-xl font-semibold tracking-tight">StackTasks</div>
              <div className="text-xs text-muted">Local-first. No auth required.</div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <button className="btn-secondary" onClick={() => archiveRef.current?.scrollIntoView({ behavior: 'smooth' })}>Archive</button>
            <button className="btn-secondary" onClick={() => setShowWallpaper(true)}>Wallpaper</button>
            <span className="pill" title={auth.sync.message}>{auth.signedIn ? (auth.userLabel ? `Signed in: ${auth.userLabel}` : 'Signed in') : 'Local only'}</span>
            <span className="pill" aria-live="polite">{auth.sync.isLeader ? 'leader' : 'follower'} · {auth.sync.online ? 'online' : 'offline'} · {auth.sync.status}: {auth.sync.message}</span>
            {auth.sync.conflicts.length > 0 && <button className="btn-secondary" onClick={() => setShowConflicts(true)}>Conflicts ({auth.sync.conflicts.length})</button>}
            <button className="btn-secondary" onClick={() => { setBackupMessage(null); setShowBackup(true); }}>Backup</button>
            {auth.signedIn ? (
              <>
                <button className="btn-secondary" onClick={() => { void auth.syncNow().then(() => { void s.refresh(); }); }} disabled={auth.sync.status === 'syncing'}>{auth.sync.isLeader ? 'Sync now' : 'Ask leader to sync'}</button>
                <button className="btn-secondary" onClick={() => { void auth.logout(); }}>Sign out</button>
              </>
            ) : (
              <GoogleSignInButton onCredential={(token) => { void auth.loginWithGoogleIdToken(token).then((r) => { if (r.ok) void s.refresh(); }); }} disabledReason="Set VITE_GOOGLE_CLIENT_ID to enable sign-in" />
            )}
            <button className="btn-secondary wide:hidden" onClick={() => setNotesOpen(true)} aria-label="Open notes">Notes</button>
          </div>
        </header>

        {s.error && (
          <div className="mx-4 mt-4 panel border-red-500/40 text-red-200 flex justify-between gap-4">
            <span>{s.error}</span>
            <button className="text-muted" onClick={s.clearError}>dismiss</button>
          </div>
        )}
        {!s.error && auth.sync.status === 'failed' && (
          <div className="mx-4 mt-4 panel border-red-500/40 text-red-200 flex justify-between gap-4">
            <span>{auth.sync.message}</span>
            <button className="text-muted" onClick={() => { void auth.syncNow().then(() => void s.refresh()); }}>retry</button>
          </div>
        )}
        {auth.sync.status === 'local_only' && (
          <div className="mx-4 mt-4 panel border-amber-500/40 text-amber-100">
            <span>{auth.sync.message}</span>
          </div>
        )}
        {(auth.sync.status === 'offline' || auth.sync.status === 'retrying') && (
          <div className="mx-4 mt-4 panel border-amber-500/40 text-amber-100">
            <span>{auth.sync.message}</span>
          </div>
        )}

        <div className="app-shell">
          <aside className={`sidebar-panel ${groupsOpen ? 'drawer-open' : ''}`}>
            <div className="panel space-y-3 h-full">
              <div className="flex items-center justify-between"><h2 className="section-title">Groups</h2><button className="btn-secondary text-xs wide:hidden" onClick={() => setGroupsOpen(false)}>Close</button></div>
              <div className="space-y-1">
                {s.groups.map((g) => (
                  <div key={g.id} className={`group-row ${s.selectedGroupId === g.id ? 'group-row-active' : ''}`}>
                    <button className="text-left flex-1 truncate" onClick={() => { void s.selectGroup(g.id); setGroupsOpen(false); }}>{g.name}</button>
                    {g.id !== DEFAULT_GROUP_ID && (
                      <div className="flex gap-1">
                        <button className="icon-btn" title="Rename group" onClick={() => { setRenameId(g.id); setRenameName(g.name); }}>e</button>
                        <button className="icon-btn text-red-300" title="Delete group" onClick={() => { if (confirm(`Delete group "${g.name}"?`)) void s.deleteGroup(g.id); }}>x</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {renameId && (
                <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void s.renameGroup(renameId, renameName); setRenameId(null); }}>
                  <input className="input" value={renameName} onChange={(e) => setRenameName(e.target.value)} aria-label="Rename group" />
                  <div className="flex gap-2"><button className="btn text-xs" type="submit">Save</button><button className="btn-secondary text-xs" type="button" onClick={() => setRenameId(null)}>Cancel</button></div>
                </form>
              )}
              <form className="space-y-2 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); if (!newGroup.trim()) return; void s.createGroup(newGroup); setNewGroup(''); }}>
                <label className="label">New group<input className="input" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="Group name" /></label>
                <button className="btn-secondary w-full" type="submit">Create group</button>
              </form>
            </div>
          </aside>
          {groupsOpen && <button className="drawer-backdrop wide:hidden" aria-label="Close groups" onClick={() => setGroupsOpen(false)} />}

          <main className="stack-main">
            <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight">{selectedGroup?.name ?? 'Group'}</h1>
                <div className="text-sm text-muted mt-1">{s.doing.length} doing · {s.archive.length} {s.archiveStatus}</div>
              </div>
              <div className="flex gap-2">
                <button className="btn-secondary" disabled={!canReorder} onClick={() => void s.cycleDoing()}>Cycle</button>
                <button className="btn" onClick={() => { setEditing(null); setShowAdd(true); }}>Add task</button>
              </div>
            </div>

            <div className="stack-area" onPointerMove={stack.handlers.onPointerMove} onPointerUp={stack.handlers.onPointerUp} onPointerCancel={stack.handlers.onPointerCancel}>
              <div className="stack-stage" style={stackStyle}>
                {s.doing.length === 0 && <div className="panel text-muted">No doing tasks. Add one.</div>}
                {stack.visual.map(({ task, index, y, opacity, z, dragging }) => {
                  const isFront = index === 0;
                  return (
                    <article key={task.id} className={`stack-card ${isFront ? 'stack-card-front' : ''} ${dragging ? 'stack-card-dragging' : ''}`}
                      style={{ transform: `translateY(${y}px)`, opacity, zIndex: z }}
                      onPointerDown={(e) => stack.startPointerDrag(task.id, index, e)}
                      onClick={(e) => { if ((e.target as HTMLElement).closest('button,input,select,textarea,a')) return; if (stack.consumeClick()) return; setDetail(task); }}
                      onKeyDown={(e) => {
                        if ((e.target as HTMLElement) !== e.currentTarget) return;
                        if (e.key === 'Enter') setDetail(task);
                        if (e.key === 'ArrowUp') { e.preventDefault(); stack.moveByKeyboard(index, index - 1); }
                        if (e.key === 'ArrowDown') { e.preventDefault(); stack.moveByKeyboard(index, index + 1); }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-label={`Open details for ${task.title}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-semibold text-lg">{task.title}</h3>
                            <span className="pill">{task.tag}</span>
                            {task.time_estimate && <span className="pill">{task.time_estimate}</span>}
                            <span className="pill">p{task.priority}</span>
                          </div>
                          {task.description && <p className="text-sm text-muted mt-2 whitespace-pre-wrap line-clamp-3">{task.description}</p>}
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <button className="icon-btn" title="Move up" aria-label="Move task up" disabled={index === 0} onClick={(e) => { e.stopPropagation(); stack.moveByKeyboard(index, index - 1); }}>↑</button>
                          <button className="icon-btn" title="Move down" aria-label="Move task down" disabled={index === s.doing.length - 1} onClick={(e) => { e.stopPropagation(); stack.moveByKeyboard(index, index + 1); }}>↓</button>
                        </div>
                      </div>
                      <div className="flex gap-2 flex-wrap mt-4">
                        <button className="btn-secondary text-xs" onClick={() => setDetail(task)}>Details</button>
                        <button className="btn-secondary text-xs" onClick={() => { setShowAdd(false); setEditing(task); }}>Edit</button>
                        <button className="btn-secondary text-xs" onClick={() => void s.completeTask(task)}>Complete</button>
                        <button className="btn-secondary text-xs" onClick={() => void s.ignoreTask(task)}>Ignore</button>
                        <button className="btn-danger text-xs" onClick={() => { if (confirm('Delete task?')) void s.deleteTask(task); }}>Delete</button>
                      </div>
                      {!isFront && canReorder && <div className="text-[11px] text-muted mt-3">Hold and drag to reorder. Use arrows for keyboard reorder.</div>}
                    </article>
                  );
                })}
              </div>
              <div className="sr-only" aria-live="polite">{stack.announce}</div>
            </div>

            <section ref={archiveRef} className="panel space-y-3 mt-6">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="section-title">Archive</h2>
                <div className="flex gap-2 flex-wrap">
                  <select className="input !w-auto" value={s.archiveStatus} aria-label="Archive status" onChange={(e) => void s.setArchiveStatus(e.target.value as TaskStatus)}>
                    <option value="done">Done</option>
                    <option value="ignored">Ignored</option>
                  </select>
                  <select className="input !w-auto" value={s.archiveGroupFilter ?? ''} aria-label="Archive group filter" onChange={(e) => void s.setArchiveGroupFilter(e.target.value || null)}>
                    <option value="">Current group</option>
                    {s.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
              </div>
              {s.archive.length === 0 && <div className="text-sm text-muted">No archived tasks.</div>}
              {s.archive.map((task) => (
                <div key={task.id} className="border border-border rounded-lg p-3 flex items-start justify-between gap-3 bg-panel2/60">
                  <div>
                    <div className="font-medium">{task.title}</div>
                    <div className="text-xs text-muted mt-1">{task.tag} · {task.status}</div>
                  </div>
                  <div className="flex gap-2">
                    <button className="btn-secondary text-xs" onClick={() => void s.restoreTask(task)}>Restore</button>
                    <button className="btn-danger text-xs" onClick={() => { if (confirm('Delete task?')) void s.deleteTask(task); }}>Delete</button>
                  </div>
                </div>
              ))}
            </section>
          </main>

          <aside className={`notes-panel ${notesOpen ? 'drawer-open' : ''}`}>
            <div className="panel space-y-3 h-full">
              <div className="flex items-center justify-between">
                <h2 className="section-title">Notes</h2>
                <div className="flex gap-2">
                  <button className="btn-secondary text-xs" onClick={() => { setEditingNote(null); setShowNoteForm(true); }}>Add</button>
                  <button className="btn-secondary text-xs wide:hidden" onClick={() => setNotesOpen(false)}>Close</button>
                </div>
              </div>
              {showNoteForm && !editingNote && (
                <NoteForm submitLabel="Create" onCancel={() => setShowNoteForm(false)} onSubmit={(title, content) => { void s.addNote(title, content); setShowNoteForm(false); }} />
              )}
              {editingNote && (
                <NoteForm initial={editingNote} submitLabel="Save" onCancel={() => setEditingNote(null)} onSubmit={(title, content) => { void s.editNote(editingNote, title, content); setEditingNote(null); }} />
              )}
              <div className="space-y-2">
                {s.notes.length === 0 && <div className="text-sm text-muted">No notes.</div>}
                {s.notes.map((note, index) => (
                  <div key={note.id} className="border border-border rounded-lg p-3 space-y-2 bg-panel2/50">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium">{note.title}</div>
                      <div className="flex gap-1">
                        <button className="icon-btn" aria-label="Move note up" disabled={index === 0} onClick={() => void s.reorderNote(index, index - 1)}>↑</button>
                        <button className="icon-btn" aria-label="Move note down" disabled={index === s.notes.length - 1} onClick={() => void s.reorderNote(index, index + 1)}>↓</button>
                      </div>
                    </div>
                    {note.content && <div className="text-sm text-muted whitespace-pre-wrap">{note.content}</div>}
                    <div className="flex gap-2">
                      <button className="btn-secondary text-xs" onClick={() => { setShowNoteForm(false); setEditingNote(note); }}>Edit</button>
                      <button className="btn-danger text-xs" onClick={() => { if (confirm('Delete note?')) void s.deleteNote(note); }}>Delete</button>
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
          <TaskForm submitLabel="Add task" onCancel={() => setShowAdd(false)} onSubmit={(v) => { void s.addTask(v); setShowAdd(false); }} />
        </Modal>
      )}
      {editing && (
        <Modal title="Edit task" onClose={() => setEditing(null)}>
          <TaskForm initial={editing} submitLabel="Save task" onCancel={() => setEditing(null)} onSubmit={(v) => { void s.editTask(editing, v); setEditing(null); }} />
        </Modal>
      )}
      {detail && (
        <Modal title="Task details" onClose={() => setDetail(null)}>
          <div className="space-y-3">
            <div><div className="text-xs text-muted">Title</div><div className="text-lg font-semibold">{detail.title}</div></div>
            <div className="flex gap-2 flex-wrap"><span className="pill">{detail.tag}</span>{detail.time_estimate && <span className="pill">{detail.time_estimate}</span>}<span className="pill">priority {detail.priority}</span><span className="pill">{detail.status}</span></div>
            <div>
              <div className="text-xs text-muted">Description</div>
              {detail.description.trim() ? (
                <TaskMarkdown text={detail.description} className="mt-1" />
              ) : (
                <div className="text-sm text-muted mt-1">No description.</div>
              )}
            </div>
            <div className="text-xs text-muted">Created {new Date(detail.created_at).toLocaleString()}</div>
            <div className="flex gap-2 justify-end">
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
            {s.wallpaperObjectUrl && <img src={s.wallpaperObjectUrl} alt="Wallpaper preview" className="rounded-xl border border-border max-h-56 object-cover w-full" />}
          </div>
        </Modal>
      )}
      {showConflicts && (
        <Modal title="Sync conflicts" onClose={() => setShowConflicts(false)} wide>
          <div className="space-y-3">
            <p className="text-sm text-muted">Conflicts keep local data safe. Choose per item: keep local (push on next sync) or keep server.</p>
            {auth.sync.conflicts.length === 0 && <div className="text-sm text-muted">No conflicts.</div>}
            {auth.sync.conflicts.map((c) => (
              <div key={`${c.kind}:${c.id}`} className="border border-border rounded-lg p-3 space-y-2 bg-panel2/50">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="font-medium">{c.kind} conflict</div>
                  <div className="text-xs text-muted">{c.reason}</div>
                </div>
                <div className="text-xs text-muted break-all">id: {c.id}</div>
                {c.server != null && <pre className="text-xs text-muted whitespace-pre-wrap overflow-auto max-h-40 border border-border rounded p-2">{JSON.stringify(c.server, null, 2)}</pre>}
                <div className="flex gap-2 justify-end">
                  <button className="btn-secondary text-xs" onClick={() => { void auth.resolveConflict(c, true).then(() => void s.refresh()); }}>Keep local</button>
                  <button className="btn text-xs" onClick={() => { void auth.resolveConflict(c, false).then(() => void s.refresh()); }}>Keep server</button>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}

      {showBackup && (
        <Modal title="Backup (local JSON)" onClose={() => { if (!backupBusy) setShowBackup(false); }}>
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Export/import local data while signed out. No auth, no backend calls. Export format is versioned (`stacktasks-export` v1).
            </p>
            <div className="panel space-y-3">
              <div className="font-medium">Export</div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={includeWallpaperBlobs} onChange={(e) => setIncludeWallpaperBlobs(e.target.checked)} />
                Include wallpaper images (base64)
              </label>
              <p className="text-xs text-muted">
                Data-only export is smaller. With wallpapers, export can be large; you will get a size warning above ~1 MB of image data.
              </p>
              <button className="btn" disabled={backupBusy !== null} onClick={() => void onExportBackup()}>
                {backupBusy === 'export' ? 'Exporting...' : 'Export JSON'}
              </button>
            </div>
            <div className="panel space-y-3">
              <div className="font-medium">Import</div>
              <p className="text-xs text-muted">
                Import merges by record id. For same id, newer timestamp wins. Default group is never renamed or deleted. Import runs in a local DB transaction; invalid files do not wipe existing data.
              </p>
              <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0] ?? null; void onPickImportFile(f); e.currentTarget.value = ''; }} />
              <div className="flex gap-2 flex-wrap items-center">
                <button className="btn-secondary" disabled={backupBusy !== null} onClick={() => importRef.current?.click()}>Choose backup file</button>
                <span className="text-xs text-muted">{importFileName ?? 'No file selected'}</span>
              </div>
              <button className="btn" disabled={backupBusy !== null || !importText} onClick={() => void onImportBackup()}>
                {backupBusy === 'import' ? 'Importing...' : 'Import JSON'}
              </button>
            </div>
            {backupMessage && <div className="text-sm border border-border rounded-lg p-3 bg-panel2/60 whitespace-pre-wrap">{backupMessage}</div>}
          </div>
        </Modal>
      )}
    </div>
  );
}
