# Web Diary Implementation Plan (StackTasks)

Status: plan only. No application code, no schema migration, no commits in this task.
Companion spec: `DIARY_PLAN.md` (product shape, data model, per-day sync, milestones).
Scope: `stacktask_web/` (React 18 + TS + Zustand + Dexie 4 + Tailwind, local-first).
Target milestone: M2 (Web local diary). Per-day sync (M3/M4 of `DIARY_PLAN.md`) explicitly out of scope.

## 1. Entry point (sidebar footer)

File: `stacktask_web/src/ui/pages/StackPage.tsx`.

- Current sidebar footer row at lines 198-228: `border-t border-border pt-3 space-y-2`, containing `+ Add group` (`btn-quiet`, `aria-label="Add group"`, line 217) and `Archive` (`btn-quiet`, `aria-label="Open archive"`, line 220-225) inside `flex items-center justify-between gap-2`.
- Add a third quiet action `Diary` in that same row, between `+ Add group` and `Archive`:
  - `className`: `btn-quiet` plus active style when `view === 'diary'`, mirroring Archive's active class at line 219: `text-accent font-semibold bg-accent-soft hover:bg-accent-soft`.
  - `aria-label="Open diary"`.
  - `onClick`: `setView('diary'); setGroupsOpen(false);` (same drawer-close behavior as Archive at line 221).
  - No `selectGroup` call: `s.selectedGroupId` (and `main_state.selected_group_id`) stay untouched. Wallpaper/scrim (`lines 138-146`) also unchanged.
  - Group-count badge not applicable (diary is unary).
- Row layout: keep `flex items-center justify-between gap-2`; three short `btn-quiet` labels fit 250px sidebar (`app-shell` grid at `styles.css:62`). Add `flex-wrap` only if needed so narrow drawer (`min(340px, 100vw - 24px)`, `styles.css:86`) never overflows.
- While `addingGroup === true` (lines 199-214), the existing form replaces the row; on submit/cancel it returns with `Diary` present. No change to `+ Add group` or `Archive` behavior.
- View mode state at line 65 widens to `useState<'tasks' | 'archive' | 'diary'>('tasks')`. Main-column branch (lines 236-314) becomes three-way:
  `view === 'tasks' ? <tasks> : view === 'archive' ? <archive> : <DiaryView />`.
- Selection side effect: `switchGroup` calls `setView('tasks')` (line 119), so picking a group intentionally leaves diary and returns to tasks. Document this; it matches Archive behavior.

## 2. Diary view layout in the 3-column shell

New component: `stacktask_web/src/ui/pages/DiaryView.tsx`.
Styling additions: `stacktask_web/src/styles.css`.

- Shell unchanged: `aside.sidebar-panel` (250px) | `main.main-column` (`min-w-0`) | `aside.notes-panel` (300px) on wide (`>=900px`, `styles.css:61-63`). Only `main-column` content swaps. Diary is independent of selected group and notes.
- Panel container `.diary-panel`: mirror sticky card semantics of `.sidebar-card, .notes-card` (`styles.css:66`) — `position: sticky; top: 84px; height: calc(100vh - 108px); display: flex; flex-direction: column; background: var(--panel); border: 1px solid var(--border); border-radius: 0.5rem; box-shadow: var(--shadow-card);`. Flex column with three zones:
  1. **Day header** (fixed, non-scrolling): `flex items-center justify-between gap-2 px-4 py-3 border-b border-border`.
     - Prev button: `btn-quiet` / `icon-btn`, `aria-label="Previous day"`, `‹` or text arrow (no emoji).
     - Label: `<h1 className="text-base font-semibold">` showing `Today`, `Yesterday`, or formatted date (`EEE, MMM d, yyyy` via `Intl.DateTimeFormat`, e.g. `Wed, Dec 30, 2026`). Optional small "Today" jump button when `day !== todayKey()`.
     - Next button: `aria-label="Next day"`. Future days allowed (DIARY_PLAN open-question assumption), empty and writable.
  2. **Entry list** `.diary-list`: `flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3`, `touch-action: pan-y`, scroll container ref for autoscroll and swipe.
     - Unary, single-side, accent-tinted bubbles: each `.diary-entry` right-aligned (constant "sent by me" side), `max-w-[85%] ml-auto rounded-lg bg-accent-soft border border-border px-3 py-2`, `data-diary-index` attribute.
     - Bubble header: local time from `created_at` (`HH:mm` via `Intl.DateTimeFormat`), plus `edited` marker (`text-xs text-muted`, no emoji) when `updated_at !== null`.
     - Bubble body: `TaskMarkdown` (`src/ui/components/TaskMarkdown.tsx`) — reuse `skipHtml` + `remarkGfm` safety. Use `compact` for entry rows, but override `.diary-entry .task-markdown-compact { max-height: none; }` because the shared compact class caps at `4.5rem` (`styles.css:78`) and would silently clip longer diary text. Links open with `rel="noopener noreferrer"` (already in `TaskMarkdown`).
     - Chronological order `created_at ASC, id ASC`, newest at bottom. On day load or send, set `listRef.current.scrollTop = listRef.current.scrollHeight` in a `useEffect` keyed by `[day, entries.length]`.
     - Empty state: `<div className="text-sm text-muted">No entries for this day</div>` (matches `DIARY_PLAN.md:65`); composer stays enabled.
  3. **Composer** (fixed bottom zone): `border-t border-border p-3 flex items-end gap-2`, `<textarea className="input min-h-12 max-h-40 resize-none" rows={2} placeholder="Write an entry...">` + `<button className="btn" type="submit">Send</button>` inside a `<form>`.
     - Submit handler: `e.preventDefault()`, `const text = draft.trim(); if (!text) return;` call `diaryStore.send(text)`, clear draft only on `ok`; keep draft on failure and surface error. `Enter` sends, `Shift+Enter` inserts newline. Disable Send while a request is in flight.
     - Per DIARY_PLAN: send trims, rejects empty (also enforced by `diaryService.create`).

**State ownership:**
- View mode stays local `useState` in `StackPage` (consistent with `'tasks' | 'archive'`). Do not add it to `appStore`.
- New Zustand store `stacktask_web/src/ui/store/diaryStore.ts` holds diary data and transient day state, keeping `appStore.ts` (`loadAll`, `refresh`) untouched:
  - `day: string` (local `YYYY-MM-DD`), `entries: DiaryEntry[]`, `loading: boolean`, `busy: boolean`, `error: string | null`.
  - Actions: `openToday()`, `openDay(day)`, `prevDay()`, `nextDay()`, `send(content)`, `edit(entry, content)`, `remove(entry)`, `clearError()`.
  - `DiaryView` reads the store and calls only store actions (never `diaryService` or `diaryRepository` directly), honoring the UI -> services -> repositories discipline.
  - Store error renders inline in the diary panel (or through the existing top error banner via `useAppStore().set`); prefer local `error` so a diary failure cannot overwrite task error messages.
  - `auth.sync.lastSyncedAt` triggers `s.refresh()` only (`StackPage.tsx:91-93`); diary data is unaffected, which is correct for local-only M2.

## 3. Day navigation

**Local day helpers** (`stacktask_web/src/core/models/diary.ts`, pure functions, no DB/React):
- `formatLocalDay(d: Date): string` -> `` `${y}-${pad(m+1)}-${pad(date)}` `` using `getFullYear()`, `getMonth()`, `getDate()`. Never use `toISOString().slice(0,10)` (UTC shift).
- `shiftLocalDay(day: string, delta: number): string` -> parse `y,m,d`, build `new Date(y, m - 1, d + delta)`, reformat. Avoids `+ 86400000 * delta` ms DST bugs.
- `dayLabel(day: string): string` -> `day === formatLocalDay(new Date())` -> `Today`; `day === shiftLocalDay(today, -1)` -> `Yesterday`; else `new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(y, m - 1, d))`.
- `isValidDay(day: string): boolean` -> `^\d{4}-\d{2}-\d{2}$` and round-trip calendar check (rejects `2026-02-30`).

**Arrow buttons:** `prevDay()` / `nextDay()` call `openDay(shiftLocalDay(day, ±1))`. Today default: `openDay(formatLocalDay(new Date()))` on first open (`setView('diary')` or `DiaryView` mount effect). Cross-view toggles preserve `day` in `diaryStore`; full page reload resets to today (`selectedDiaryDay` in `main_state` optional/deferred per `DIARY_PLAN.md:53`).

**Horizontal touch/pointer swipe:** new hook `stacktask_web/src/ui/hooks/useDaySwipe.ts`, modeled on `src/ui/hooks/usePointerReorder.ts` (window `pointermove`/`pointerup`/`pointercancel`, `pointerId` guard, cleanup removes listeners and inline transform).
- Constants: `SWIPE_THRESHOLD = 48`, `AXIS_RATIO = 1.5`, `SWIPE_MAX_DRAG = 80`.
- `onPointerDown` on `.diary-panel`: ignore when `e.button !== 0` or existing drag; ignore targets matching `button, a, input, textarea, select, label`; ignore while an inline edit is active (`editingId !== null`); record `{ pointerId, startX, startY, dragging: false }`.
- `onMove`: `dx = event.clientX - startX`, `dy = event.clientY - startY`. Engage only when `Math.abs(dx) > SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy) * AXIS_RATIO` (dominant horizontal axis so vertical list scroll wins). Optional feedback: `listEl.style.transform = translate3d(clamp(dx, -SWIPE_MAX_DRAG, SWIPE_MAX_DRAG), 0, 0)` with `transition: none`.
- `onUp`: if engaged, `dx < 0` (swipe LEFT) -> `nextDay()`; `dx > 0` (swipe RIGHT) -> `prevDay()`. Direction matches `DIARY_PLAN.md:71`. Otherwise snap back (remove transform). `onCancel` snaps back.
- `touch-action: pan-y` on `.diary-list` lets the browser handle vertical scroll while pointer events report horizontal drags. Do not attach `usePointerReorder` to the diary list (entries are not reorderable).
- Keyboard optional: `ArrowLeft`/`ArrowRight` when focus is inside `.diary-panel` but not in `textarea`/`input` (so text editing is not hijacked).

**Lazy load + race guard:** `openDay(day)` sets `loading = true`, increments an internal request counter (or captures latest requested day), calls `diaryService.listByDay(day)`, and commits entries only if the returned day still matches the latest request; stale results are discarded. Query hits the `[day+created_at]` index — no full-table scan, no loading other days.

## 4. Data layer (Dexie v9)

**Schema** — `stacktask_web/src/core/db/database.ts`:
- Add `diary_entries!: Table<DiaryEntry, string>;` to `StackTasksDB`.
- Add `this.version(9).stores({ ...all v8 stores verbatim..., diary_entries: 'id, day, [day+created_at], created_at, updated_at, deleted_at' });` with no `.upgrade` needed (new empty store; existing data untouched). Dexie requires restating every store in each new version — do not drop `task_groups`, `tasks`, `notes`, `task_changes`, `group_sync`, `sync_changes`, `main_state`, `wallpaper_blobs`.
- `on('populate')` and `ensureDefaultState()` unchanged.
- Update `tests/core/db/database.test.ts:22-31` expected table list to include `'diary_entries'`; add a v8 -> v9 upgrade test (fresh open has `diary_entries`, old v8 rows preserved).

**Model** — new `stacktask_web/src/core/models/diary.ts`, exported from `core/models/index.ts`:
```ts
export interface DiaryEntry {
  id: string;                // UUIDv4, client-generated
  day: string;               // YYYY-MM-DD local calendar day key
  content: string;           // markdown, non-empty after trim
  created_at: string;        // ISO8601 UTC
  updated_at: string | null; // set on edit, kept for edit/conflict proof
  deleted_at: string | null; // tombstone; null = active
}
```
Plus pure day helpers from section 3. No uuid, Dexie, or React imports in `core/models` (layer rule).

**Repository** — new `stacktask_web/src/core/repositories/diaryRepository.ts`, exported from `repositories/index.ts`. Mirror `noteRepository.ts` / `taskRepository.ts` (`Result<T, ErrorCode>`, `ok`/`err`/`dbError`):
- `listByDay(day): Promise<Result<DiaryEntry[], ErrorCode>>`: `db.diary_entries.where('[day+created_at]').between([day, -Infinity], [day, Infinity])`, filter `e.deleted_at == null`, sort by `created_at` then tie-break `id` (DIARY_PLAN clock-skew rule).
- `insert(entry): Promise<Result<DiaryEntry, ErrorCode>>`: `db.transaction('rw', db.diary_entries, ...)` -> `put(entry)`.
- `update(entry): Promise<Result<DiaryEntry, ErrorCode>>`: same transaction -> `put(entry)`.
- `softDelete(entry): Promise<Result<void, ErrorCode>>`: `put({ ...entry, deleted_at: now, updated_at: now })` tombstone (never hard-delete; sync-ready shape required by `DIARY_PLAN.md:24,161`).
- **No `sync_changes` or `task_changes` writes in v1.** Diary is not group-scoped; do not write `group_id` or fake group coupling (`DIARY_PLAN.md:47`).

**Service** — new `stacktask_web/src/core/services/diaryService.ts`, exported from `services/index.ts`. Mirror `noteService.ts` / `taskService.ts`:
- `listByDay(day)`: validate `isValidDay(day)` else `err(validation('Invalid day'))`; delegate to repo.
- `create(content: string, day: string = formatLocalDay(new Date()))`: `const body = content.trim();` reject empty with `err(validation('Entry content is required'))`; build `DiaryEntry` with `id: uuidv4()`, `created_at: new Date().toISOString()`, `updated_at: null`, `deleted_at: null`; call repo `insert`.
- `update(entry: DiaryEntry, content: string)`: reject empty after trim; reject when `entry.deleted_at !== null`; `{ ...entry, content: body, updated_at: new Date().toISOString() }` (keeps `day`, `created_at`); call repo `update`.
- `remove(entry: DiaryEntry)`: delegate to repo `softDelete`.
- Uses `uuid` v4 and `../result` only; never imports Dexie or React.

## 5. Entry edit / delete affordances (web)

Per `DIARY_PLAN.md` section 7:
- Each `.diary-entry` has an actions row (`Edit`, `Delete`, `btn-quiet text-xs`, matching task/note card buttons at `StackPage.tsx:264-269,341-344`).
- Reveal on hover/focus-within via CSS: `.diary-entry-actions { opacity: 0; } .diary-entry:hover .diary-entry-actions, .diary-entry:focus-within .diary-entry-actions { opacity: 1; }`; `@media (hover: none) { .diary-entry-actions { opacity: 1; } }` so touch devices always see the controls. Add `aria-label`s (`Edit entry`, `Delete entry`) for Cypress and accessibility.
- **Edit inline**: local `editingId` + `draft` in `DiaryView`. Clicking `Edit` replaces the bubble's markdown with a `<textarea>` prefilled with `entry.content` plus `Save` / `Cancel`. `Save` calls `diaryStore.edit(entry, draft)` -> `diaryService.update` (trims, rejects empty, sets `updated_at`, keeps `day`/`created_at`); on success show `TaskMarkdown` and `edited` marker. Cancel restores bubble; day swipe disabled while editing.
- **Delete with confirm**: `if (confirm('Delete entry?')) void diaryStore.remove(entry);` (same confirm pattern as `StackPage.tsx:343`), service writes tombstone; store filters the entry from `entries`. No undelete control in v1.

## 6. Responsive behavior (narrow)

- `WIDE_LAYOUT_BREAKPOINT = 900` (`src/ui/hooks/useResponsiveLayout.ts`); no layout logic change needed in `StackPage`.
- Wide (`>=900px`): 3-column `.app-shell`; `.diary-panel` sticky at `top: 84px`, `height: calc(100vh - 108px)`; `.diary-list` scrolls independently; composer fixed at panel bottom.
- Narrow (`<900px`): `.app-shell` single column; `.sidebar-panel`/`.notes-panel` are fixed drawers (`styles.css:84-91`). Diary remains reachable the same way as Archive: topbar `Groups` button -> footer `Diary` action -> `setGroupsOpen(false)` closes drawer and main column displays `DiaryView`. No extra topbar button (preserves parity and avoids crowding). `Escape` closes drawers (`StackPage.tsx:102-111`).
- Narrow `.diary-panel`: full width, `position: static`, `height: calc(100dvh - 84px)`; composer sticky at bottom (`sticky bottom-0` inside flex column) with `padding-bottom: env(safe-area-inset-bottom)`; list `flex-1 min-h-0 overflow-y-auto`, `touch-action: pan-y`. Entry action buttons always visible (`@media (hover: none)`). Use `100dvh` so mobile browser chrome/keyboard does not push composer off-screen; verify virtual keyboard behavior on a narrow viewport.

## 7. Cypress spec outline

**New spec** `stacktask_web/cypress/e2e/diary.cy.ts` (signed-out, `cy.clearAppState()` in `beforeEach`, `cy.on('window:confirm', () => true)` for delete). Add commands to `cypress/support/commands.ts`:
- `openDiary()`: `cy.openGroups(); cy.get('button[aria-label="Open diary"]').click(); cy.contains('h1', 'Today').should('be.visible');`
- `addDiaryEntry(text)`: type into `textarea[aria-label="Diary entry"]` and click `button[aria-label="Send entry"]` (or `contains('button', 'Send')`).
- `prevDiaryDay()` / `nextDiaryDay()`: click `button[aria-label="Previous day"]` / `button[aria-label="Next day"]`.
- Optional `swipeDiary(direction)`: mirror `dragTask`/`dragNote` (`commands.ts:149-185`) with `pointerdown`/`pointermove`/`pointerup` on `.diary-panel`, crossing `SWIPE_THRESHOLD` horizontally.

Cases:
1. **Open diary**: footer `Diary` beside `+ Add group` / `Archive`; empty state `No entries for this day`; label `Today`; `Diary` active class; selecting a group afterwards returns to its tasks with same group name (selected group untouched); `Archive` / `+ Add group` still work.
2. **Send entry**: whitespace-only send adds nothing; trim applied; markdown (`**bold**`, `` `code` ``, link) renders through `.task-markdown-compact`; time shown; composer clears; entry survives `cy.reload()` + reopen diary.
3. **Day navigation**: prev -> `Yesterday`, add entry, next -> `Today` (empty), prev -> yesterday entry still there; swipe left = next day, swipe right = prev day; vertical drag does not change day; arrow buttons have expected `aria-label`s.
4. **Edit / delete**: `Edit` reveals inline textarea; empty edit rejected; `Save` updates content and shows `edited`; `Delete` with confirm removes entry from view and after reload (tombstone); no undelete control.
5. **Responsive (`cy.viewport(390, 844)`)**: `Groups` drawer exposes `Diary`; composer visible at bottom; list scrolls; entry actions visible on touch (`@media (hover: none)` or force hover).

**Existing specs that must keep passing** (no regressions to v8 stores, group/task/note behavior, or sync):
- `cypress/e2e/signed_out.cy.ts` (default group restore, group CRUD, task CRUD/archive/filter, drag reorder, note edit/delete/reorder, compact markdown assertions).
- `cypress/e2e/api.cy.ts` (CORS + local-only on 401).
- `cypress/e2e/sync.cy.ts` (reconcile, push, pull, conflicts; needs backend/Postgres).
- Vitest (`npm test`): `tests/core/db/database.test.ts` (update table list + v9 upgrade), `tests/core/repositories/repositories.test.ts`, `tests/core/services/services.test.ts`, `tests/core/ui/taskMarkdown.test.tsx`, sync tests. Add `tests/core/repositories/diaryRepository.test.ts`, `tests/core/services/diaryService.test.ts`, and `tests/core/ui/diaryStore.test.ts` using `fake-indexeddb/auto` (`tests/setup.ts`).
- CI (`.github/workflows/stacktask-web.yml`): `npm run lint` (`tsc --noEmit`), `npm test`, `npm run build` (`tsc -b && vite build`).

## 8. Milestone split (one worker pass)

Single pass implementing Web local diary M2 (`DIARY_PLAN.md:196-200`), in this order:
1. **Core data**: `core/models/diary.ts` + `index.ts`; `database.ts` v9 + `diary_entries`; `diaryRepository.ts`, `diaryService.ts` + barrels; Vitest db/repo/service tests (including updating `database.test.ts` table list).
2. **Store**: `ui/store/diaryStore.ts` with day helpers, lazy load, race guard, send/edit/delete; Vitest store test.
3. **UI**: `StackPage.tsx` footer `Diary` action + `'diary'` view branch; `ui/pages/DiaryView.tsx`; `ui/hooks/useDaySwipe.ts`; `styles.css` diary panel/entry/actions/composer rules; reuse `TaskMarkdown` compact with max-height override.
4. **E2E**: `cypress/support/commands.ts` helpers + `cypress/e2e/diary.cy.ts`.
5. **Verify**: `npm run lint`, `npm test`, `npm run build`; run `npm run cy:run -- --spec cypress/e2e/diary.cy.ts,cypress/e2e/signed_out.cy.ts` locally when dev server is up (full sync spec needs backend).

**Explicitly out of scope (not implemented here):**
- M3 backend: `diary_entries` Postgres table, per-(user,day) `diary_day_sync` cursor, `POST /diary/{day}/sync`, idempotency scope `diary:<user_id>:<day>`, conflict engine and Go tests.
- M4 client sync: Dexie `diary_day_sync`, pending diary changes keyed by day, `syncDiaryDay(day)`, keep-local/keep-server conflict UI, sign-in sync of pending/recent days.
- Schema stays sync-ready (UUID ids, local `day`, ISO8601 UTC `created_at`/`updated_at`, `deleted_at` tombstones) so M4 folds in without a data migration.

## 9. Risks / open items specific to web

- Local `day` key vs UTC: compute at write with local getters and `shiftLocalDay` via `new Date(y, m-1, d+delta)`; never derive grouping from UTC `toISOString()` (timezone/DST travel, `DIARY_PLAN.md:172`).
- Ordering ties across web/mobile clock skew: sort `created_at ASC, id ASC` (`DIARY_PLAN.md:173`).
- Dexie v9 must restate all v8 stores; omission corrupts upgrades for existing IndexedDB users. `database.test.ts` exact table list must be updated in the same pass.
- Shared `TaskMarkdown` compact has `max-height: 4.5rem; overflow: hidden` (`styles.css:78`); diary entries need the max-height override (or full renderer) to avoid silent clipping. `skipHtml` already guards raw HTML.
- Touch gesture conflict: enforce axis dominance (`|dx| > |dy| * 1.5`), `touch-action: pan-y`, ignore interactive targets, disable swipe during inline edit; verify vertical list scroll still works.
- Composer/mobile keyboard: `100dvh` + sticky composer; test narrow viewport with keyboard; avoid `fixed` footer overlapping notes/groups drawers.
- Async day-load race on rapid arrow taps/swipes: guard with latest-day token in `diaryStore`.
- Soft-delete tombstones accumulate; acceptable for small text, compaction deferred (`DIARY_PLAN.md:177`).
- `view` is local `useState`, so reload returns to tasks and reopening diary starts at today (`selectedDiaryDay` in `main_state` is optional and deferred).
- Owner open questions from `DIARY_PLAN.md:182-186` (future-day navigation, edit+delete vs delete-only, sign-in sync day window, sync milestone priority): plan assumes future days allowed and edit+delete; confirm with owner, none block M2.
