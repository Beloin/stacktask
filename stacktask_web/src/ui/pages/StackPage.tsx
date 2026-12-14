import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../store/appStore';
import type { TaskCard, TaskStatus, Note } from '../../core/models';
import { DEFAULT_GROUP_ID } from '../../core/models';

function TaskForm(props: {
  initial?: Partial<TaskCard>;
  onSubmit: (v: { title: string; description: string; tag: string; timeEstimate: string; priority: number }) => void;
  onCancel: () => void;
  submitLabel: string;
}) {
  const [title, setTitle] = useState(props.initial?.title ?? '');
  const [description, setDescription] = useState(props.initial?.description ?? '');
  const [tag, setTag] = useState(props.initial?.tag ?? 'general');
  const [timeEstimate, setTimeEstimate] = useState(props.initial?.time_estimate ?? '');
  const [priority, setPriority] = useState(props.initial?.priority ?? 1);
  return (
    <form className="panel space-y-3" onSubmit={(e) => { e.preventDefault(); props.onSubmit({ title, description, tag, timeEstimate, priority: Number(priority) }); }}>
      <div className="grid gap-2">
        <label className="label">Title<input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
        <label className="label">Description<textarea className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <div className="grid grid-cols-3 gap-2">
          <label className="label">Tag<input className="input" value={tag} onChange={(e) => setTag(e.target.value)} required /></label>
          <label className="label">Time<input className="input" value={timeEstimate} onChange={(e) => setTimeEstimate(e.target.value)} placeholder="30m" /></label>
          <label className="label">Priority<input className="input" type="number" min={1} max={5} value={priority} onChange={(e) => setPriority(Number(e.target.value))} /></label>
        </div>
      </div>
      <div className="flex gap-2 justify-end">
        <button type="button" className="btn-secondary" onClick={props.onCancel}>Cancel</button>
        <button type="submit" className="btn">{props.submitLabel}</button>
      </div>
    </form>
  );
}

function NoteForm(props: {
  initial?: Partial<Note>;
  onSubmit: (title: string, content: string) => void;
  onCancel: () => void;
  submitLabel: string;
}) {
  const [title, setTitle] = useState(props.initial?.title ?? '');
  const [content, setContent] = useState(props.initial?.content ?? '');
  return (
    <form className="panel space-y-3" onSubmit={(e) => { e.preventDefault(); props.onSubmit(title, content); }}>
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
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<TaskCard | null>(null);
  const [newGroup, setNewGroup] = useState('');
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);

  useEffect(() => { void s.init(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedGroup = useMemo(() => s.groups.find((g) => g.id === s.selectedGroupId) ?? s.groups[0], [s.groups, s.selectedGroupId]);

  if (!s.ready) return <div className="p-8 text-muted">Loading...</div>;

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="border-b border-border px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xl font-semibold">StackTasks</div>
          <div className="text-xs text-muted">Local-first. No backend calls.</div>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="pill">{s.syncHint}</span>
          <button className="btn-secondary" disabled title="Sign in to sync (optional)">Sign in</button>
        </div>
      </header>

      {s.error && (
        <div className="mx-4 mt-4 panel border-red-500/40 text-red-200 flex justify-between gap-4">
          <span>{s.error}</span>
          <button className="text-muted" onClick={s.clearError}>dismiss</button>
        </div>
      )}

      <div className="grid lg:grid-cols-[260px_minmax(0,1fr)_320px] gap-4 p-4">
        <aside className="panel space-y-3">
          <div className="flex items-center justify-between"><h2 className="section-title">Groups</h2></div>
          <div className="space-y-1">
            {s.groups.map((g) => (
              <div key={g.id} className={`group-row ${s.selectedGroupId === g.id ? 'group-row-active' : ''}`}>
                <button className="text-left flex-1 truncate" onClick={() => void s.selectGroup(g.id)}>{g.name}</button>
                {g.id !== DEFAULT_GROUP_ID && (
                  <div className="flex gap-1">
                    <button className="icon-btn" title="Rename" onClick={() => { setRenameId(g.id); setRenameName(g.name); }}>e</button>
                    <button className="icon-btn text-red-300" title="Delete" onClick={() => { if (confirm(`Delete group "${g.name}"?`)) void s.deleteGroup(g.id); }}>x</button>
                  </div>
                )}
              </div>
            ))}
          </div>
          {renameId && (
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void s.renameGroup(renameId, renameName); setRenameId(null); }}>
              <input className="input" value={renameName} onChange={(e) => setRenameName(e.target.value)} />
              <div className="flex gap-2"><button className="btn text-xs" type="submit">Save</button><button className="btn-secondary text-xs" type="button" onClick={() => setRenameId(null)}>Cancel</button></div>
            </form>
          )}
          <form className="space-y-2 border-t border-border pt-3" onSubmit={(e) => { e.preventDefault(); if (!newGroup.trim()) return; void s.createGroup(newGroup); setNewGroup(''); }}>
            <label className="label">New group<input className="input" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="Group name" /></label>
            <button className="btn-secondary w-full" type="submit">Create group</button>
          </form>
        </aside>

        <main className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h1 className="text-2xl font-semibold">{selectedGroup?.name ?? 'Group'}</h1>
              <div className="text-sm text-muted">{s.doing.length} doing</div>
            </div>
            <button className="btn" onClick={() => { setEditing(null); setShowAdd(true); }}>Add task</button>
          </div>

          {showAdd && !editing && (
            <TaskForm submitLabel="Add task" onCancel={() => setShowAdd(false)} onSubmit={(v) => { void s.addTask(v); setShowAdd(false); }} />
          )}
          {editing && (
            <TaskForm initial={editing} submitLabel="Save task" onCancel={() => setEditing(null)} onSubmit={(v) => { void s.editTask(editing, v); setEditing(null); }} />
          )}

          <section className="space-y-3">
            {s.doing.length === 0 && <div className="panel text-muted">No doing tasks. Add one.</div>}
            {s.doing.map((task, index) => (
              <article key={task.id} className="panel space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-semibold">{task.title}</h3>
                      <span className="pill">{task.tag}</span>
                      {task.time_estimate && <span className="pill">{task.time_estimate}</span>}
                      <span className="pill">p{task.priority}</span>
                    </div>
                    {task.description && <p className="text-sm text-muted mt-1 whitespace-pre-wrap">{task.description}</p>}
                  </div>
                  <div className="flex gap-1 flex-wrap justify-end">
                    <button className="icon-btn" title="Move up" disabled={index === 0} onClick={() => void s.reorderDoing(index, index - 1)}>↑</button>
                    <button className="icon-btn" title="Move down" disabled={index === s.doing.length - 1} onClick={() => void s.reorderDoing(index, index + 1)}>↓</button>
                  </div>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button className="btn-secondary text-xs" onClick={() => { setShowAdd(false); setEditing(task); }}>Edit</button>
                  <button className="btn-secondary text-xs" onClick={() => void s.completeTask(task)}>Complete</button>
                  <button className="btn-secondary text-xs" onClick={() => void s.ignoreTask(task)}>Ignore</button>
                  <button className="btn-danger text-xs" onClick={() => { if (confirm('Delete task?')) void s.deleteTask(task); }}>Delete</button>
                </div>
              </article>
            ))}
          </section>

          <section className="panel space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="section-title">Archive</h2>
              <div className="flex gap-2 flex-wrap">
                <select className="input !w-auto" value={s.archiveStatus} onChange={(e) => void s.setArchiveStatus(e.target.value as TaskStatus)}>
                  <option value="done">Done</option>
                  <option value="ignored">Ignored</option>
                </select>
                <select className="input !w-auto" value={s.archiveGroupFilter ?? ''} onChange={(e) => void s.setArchiveGroupFilter(e.target.value || null)}>
                  <option value="">Current group</option>
                  {s.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
            </div>
            {s.archive.length === 0 && <div className="text-sm text-muted">No archived tasks.</div>}
            {s.archive.map((task) => (
              <div key={task.id} className="border border-border rounded-lg p-3 flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{task.title}</div>
                  <div className="text-xs text-muted">{task.tag} · {task.status}</div>
                </div>
                <div className="flex gap-2">
                  <button className="btn-secondary text-xs" onClick={() => void s.restoreTask(task)}>Restore</button>
                  <button className="btn-danger text-xs" onClick={() => { if (confirm('Delete task?')) void s.deleteTask(task); }}>Delete</button>
                </div>
              </div>
            ))}
          </section>
        </main>

        <aside className="panel space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="section-title">Notes</h2>
            <button className="btn-secondary text-xs" onClick={() => { setEditingNote(null); setShowNoteForm(true); }}>Add</button>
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
              <div key={note.id} className="border border-border rounded-lg p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-medium">{note.title}</div>
                  <div className="flex gap-1">
                    <button className="icon-btn" disabled={index === 0} onClick={() => void s.reorderNote(index, index - 1)}>↑</button>
                    <button className="icon-btn" disabled={index === s.notes.length - 1} onClick={() => void s.reorderNote(index, index + 1)}>↓</button>
                  </div>
                </div>
                {note.content && <div className="text-sm text-muted whitespace-pre-wrap">{note.content}</div>}
                <div className="flex gap-2">
                  <button className="btn-secondary text-xs" onClick={() => { setShowNoteForm(false); setEditingNote(note); }}>Edit</button>
                  <button className="btn-danger text-xs" onClick={() => void s.deleteNote(note)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
