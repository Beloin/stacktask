import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useDiaryStore } from '../store/diaryStore';
import { useDaySwipe } from '../hooks/useDaySwipe';
import { TaskMarkdown } from '../components/TaskMarkdown';
import { dayLabel, formatLocalDay } from '../../core/models';
import type { DiaryEntry } from '../../core/models';

const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

function formatEntryTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : TIME_FORMAT.format(d);
}

export function DiaryView() {
  const day = useDiaryStore((s) => s.day);
  const entries = useDiaryStore((s) => s.entries);
  const loading = useDiaryStore((s) => s.loading);
  const busy = useDiaryStore((s) => s.busy);
  const error = useDiaryStore((s) => s.error);
  const openToday = useDiaryStore((s) => s.openToday);
  const openDay = useDiaryStore((s) => s.openDay);
  const prevDay = useDiaryStore((s) => s.prevDay);
  const nextDay = useDiaryStore((s) => s.nextDay);
  const send = useDiaryStore((s) => s.send);
  const edit = useDiaryStore((s) => s.edit);
  const remove = useDiaryStore((s) => s.remove);
  const clearError = useDiaryStore((s) => s.clearError);

  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void openDay(useDiaryStore.getState().day);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [day, entries.length]);

  const { onPointerDown } = useDaySwipe({
    panelRef,
    listRef,
    enabled: editingId === null,
    onPrev: () => { void prevDay(); },
    onNext: () => { void nextDay(); },
  });

  const submitDraft = () => {
    const text = draft.trim();
    if (!text || busy) return;
    void send(text).then((ok) => { if (ok) setDraft(''); });
  };

  const onComposerSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitDraft();
  };

  const onComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitDraft();
    }
  };

  const onPanelKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowLeft') void prevDay();
    else if (e.key === 'ArrowRight') void nextDay();
  };

  const saveEdit = async (entry: DiaryEntry) => {
    const ok = await edit(entry, editDraft);
    if (ok) {
      setEditingId(null);
      setEditDraft('');
    }
  };

  return (
    <div ref={panelRef} className="diary-panel" onPointerDown={onPointerDown} onKeyDown={onPanelKeyDown}>
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border">
        <button className="btn-quiet" aria-label="Previous day" onClick={() => { void prevDay(); }}>‹</button>
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-base font-semibold truncate">{dayLabel(day)}</h1>
          {day !== formatLocalDay(new Date()) && (
            <button className="btn-quiet text-xs" aria-label="Jump to today" onClick={() => { void openToday(); }}>Today</button>
          )}
        </div>
        <button className="btn-quiet" aria-label="Next day" onClick={() => { void nextDay(); }}>›</button>
      </div>

      {error && (
        <div className="px-4 py-2 border-b border-border text-sm text-danger flex items-center justify-between gap-2">
          <span>{error}</span>
          <button className="btn-quiet text-xs" aria-label="Dismiss diary error" onClick={clearError}>Dismiss</button>
        </div>
      )}

      <div ref={listRef} className="diary-list flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3">
        {entries.length === 0 ? (
          <div className="text-sm text-muted">{loading ? 'Loading...' : 'No entries for this day'}</div>
        ) : entries.map((entry, index) => (
          <article key={entry.id} data-diary-index={index} className="diary-entry">
            <div className="flex items-center justify-between gap-2 text-xs text-muted mb-1">
              <span>{formatEntryTime(entry.created_at)}</span>
              {entry.updated_at !== null && <span>edited</span>}
            </div>
            {editingId === entry.id ? (
              <div className="space-y-2">
                <textarea
                  className="input min-h-16 resize-none"
                  aria-label="Edit diary entry"
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  autoFocus
                />
                <div className="flex justify-end gap-1">
                  <button className="btn text-xs" type="button" aria-label="Save entry" disabled={busy} onClick={() => { void saveEdit(entry); }}>Save</button>
                  <button className="btn-quiet text-xs" type="button" aria-label="Cancel edit" onClick={() => setEditingId(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <>
                <TaskMarkdown text={entry.content} compact />
                <div className="diary-entry-actions flex gap-1 pt-2 mt-1 border-t border-border">
                  <button className="btn-quiet text-xs" aria-label="Edit entry" onClick={() => { setEditingId(entry.id); setEditDraft(entry.content); }}>Edit</button>
                  <button className="btn-quiet text-xs text-danger" aria-label="Delete entry" onClick={() => { if (confirm('Delete entry?')) void remove(entry); }}>Delete</button>
                </div>
              </>
            )}
          </article>
        ))}
      </div>

      <form className="diary-composer border-t border-border p-3 flex items-end gap-2" onSubmit={onComposerSubmit}>
        <textarea
          className="input min-h-12 max-h-40 resize-none"
          rows={2}
          aria-label="Diary entry"
          placeholder="Write an entry..."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onComposerKeyDown}
        />
        <button className="btn" type="submit" aria-label="Send entry" disabled={busy}>Send</button>
      </form>
    </div>
  );
}
