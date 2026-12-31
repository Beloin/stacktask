# Diary Plan (StackTasks)

Status: plan only. No application code, no schema migration, no backend change in this task.
Scope: mobile (`stacktask_mobile/`, Flutter local SQLite MVVM) + web (`stacktask_web/`, React TS Dexie local-first) + backend contract impact (`stacktask_back/`, Go/Postgres). Diary works signed out (local-first, Google-independent).

## 1. Product shape

Diary is a personal, unary log: only owner writes. Entries render like chat messages (same-side bubbles/rows), newest at bottom by default, with send box. One thread per local day. Day navigation moves by calendar day (left/right) and shows a clear day label.

Parity:
- Mobile: button to the RIGHT of the "create group" button in `GroupsDrawer` bottom action row (`stacktask_mobile/lib/src/ui/widgets/groups_drawer.dart`) opens TODAY diary.
- Web: entry beside `+ Add group` / `Archive` row in sidebar (`stacktask_web/src/ui/pages/StackPage.tsx` groups panel footer), same level, same visual weight as quiet action.

## 2. Data model

Entry = timestamped unary message. Day thread = logical grouping by local day key (no separate day table in v1).

Recommended type (shared semantics, platform-native naming):
- `id`: string UUIDv4 client-generated.
- `day`: string `YYYY-MM-DD` local calendar day (day bucket / thread key).
- `content`: string markdown body (non-empty after trim).
- `created_at`: ISO8601 UTC timestamp (ordering + display time).
- `updated_at`: ISO8601 UTC nullable/set-on-edit (optional but recommended for sync/edit conflict proof).
- `deleted_at`: ISO8601 UTC nullable tombstone (recommended for sync delete propagation; local-only hard delete would break sync). Local-only v1 may hard-delete; sync-ready schema uses tombstone.

Derived:
- `day` computed from local time at creation; editing keeps original `day` (entry belongs to day it was written). "Move to another day" not supported.
- Render markdown via existing markdown widgets/components (`stacktask_mobile/lib/src/ui/widgets/markdown_view.dart`, web `TaskMarkdown`-style renderer; reuse/adapt, do not fork semantics).

Indexes/queries:
- by day ascending `created_at` for thread view.
- by `updated_at`/change cursor for sync.

## 3. Local persistence

### Mobile (SQLite, source of truth)
- New migration `v9_add_diary_entries.dart` (next after v8), registered in `migrations_barrel.dart`, `_dbVersion` becomes 9 in `stacktask_mobile/lib/src/core/database/database_helper.dart`.
- Table `diary_entries`:
  - `id TEXT PRIMARY KEY`
  - `day TEXT NOT NULL` (`YYYY-MM-DD` local)
  - `content TEXT NOT NULL`
  - `created_at TEXT NOT NULL`
  - `updated_at TEXT`
  - `deleted_at TEXT` (null = active; kept for sync-ready shape)
- Indexes: `idx_diary_entries_day_created (day, created_at)`, `idx_diary_entries_updated (updated_at)`.
- Repository: `DiaryRepository` (DB only). Service: `DiaryService` (validation/use-cases, no DB/Flutter). ViewModel/controller owns transient UI state.
- Change recording: diary is per-user but sync scope is PER DAY (mirrors group scope). Do not fake group coupling. When sync lands, add diary pending-sync records keyed by `day` (entity type `diary_entry`, change types insert/update/delete) and a per-day sync-state record (`day`, `cursor`, last applied order/hash if needed) — same shape/discipline as `group_sync` + `sync_changes`, but day-scoped. Local-only milestones may skip sync tables.

### Web (Dexie, source of truth)
- Bump Dexie schema version in `stacktask_web/src/core/db/database.ts` (next version after current v8).
- Store `diary_entries`: `id, day, [day+created_at], created_at, updated_at, deleted_at`.
- Add model/repo/service (`core/models/diary.ts`, `core/repositories/diaryRepository.ts`, `core/services/diaryService.ts`) mirroring layer rules.
- `main_state` may keep `selectedDiaryDay` optional for resume; not required.

Both platforms: local CRUD works fully offline/signed out.

## 4. Mobile UI

Entry point:
- `GroupsDrawer` bottom row becomes two actions: existing `New Group` (left/primary existing behavior) + `Diary` icon/text button to its RIGHT. Same row, clear tap targets, no behavior change to New Group.
- Tapping Diary closes drawer and pushes `DiaryScreen` (or opens route/sheet) defaulting to today.

Diary screen:
- AppBar/header: back, title `Diary`, day label (`Today`, `Yesterday`, or formatted `EEE, MMM d, yyyy`), prev/next day controls.
- Body: message list (reverse-friendly but natural chronological read) of active entries for selected day; empty state `No entries for this day`.
- Composer: bottom safe-area input + send button. Multiline short text; send trims, rejects empty, creates entry with `day = selectedDay`, `created_at = now UTC`, `day` key local. Keyboard inset handled (`resizeToAvoidBottomInset` true on diary screen only if needed).
- Entry row: chat-bubble-like container, right/left alignment can be constant (unary) but visually "sent by me" (single side, accent tint). Show time, markdown content, edited marker.
- Long-press/context menu on own entry: Edit, Delete.

Day navigation:
- `PageView.builder` or equivalent horizontal pager keyed by day offset from anchor (today). Swipe LEFT = next day, RIGHT = previous day (natural page direction; document in UI copy if needed). Keeps adjacent-day state cheap.
- Also explicit prev/next icons for accessibility/desktop.
- Day indicator updates on page settle; lazy-load entries for visible day only.
- Performance: query by day index (`day = ? ORDER BY created_at ASC`), no full-table scan; list builder (`ListView.builder`/`SliverList`); paginate only if needed later (unlikely per-day).

## 5. Web UI

Entry point:
- Groups sidebar footer currently has `+ Add group` and `Archive` (`StackPage.tsx`). Add `Diary` action beside them (same row/wrap), consistent quiet button style; opens diary view/panel.

View:
- Main-column diary mode (`view = 'tasks' | 'archive' | 'diary'`) or dedicated panel route; simplest parity is main-column mode with selected group context untouched.
- Layout: day header (prev/today/next), scrollable chat-like message list, bottom composer.
- Day nav: arrow buttons + touch swipe (pointer/touch horizontal gesture) left/right; keyboard arrow support optional.
- Responsive: composer sticks to bottom of diary pane; list scrolls independently; mobile-width keeps drawer behavior unchanged.

## 6. Sync strategy (PER DAY, mirrors group sync)

Diary is per-user data, but sync scope is PER DAY — same pattern as group sync (`POST /groups/{id}/sync` with per-group cursor/mapping). Each day is an independent sync scope with its own cursor/version and idempotency scope.

Options:
- **A. Per-day diary sync endpoint (recommended).** `POST /diary/{day}/sync` (day = `YYYY-MM-DD`, validated). Same envelope discipline as group sync: `request_id`, per-day `version` cursor, `entries {added,updated,deleted}` for that day only, conflicts, idempotency. Scope key is per user+day (not one global diary cursor). This mirrors current group behavior exactly: independent cursors, independent retries, no cross-day coupling.
- **B. Hidden system group piggyback.** Rejected: pollutes group model/counts/UI filters and couples diary to group lifecycle/delete/default rules.
- **C. One bulk per-user diary sync.** Rejected by owner: loses per-day isolation, makes cursor/retry/conflict surface coarse, and diverges from group-sync mental model.
- **D. Local-only v1.** Simplest ship; acceptable only as milestones 1-2 behind sync-ready schema.

Recommendation: **A**. Milestones 1-2 ship local-only with sync-ready schema (stable IDs, day key, timestamps, tombstones, updated_at). Milestone 3+ adds per-day sync.

Wire types (recommended A, mirrors group sync shape; no new conflict model):
```ts
DiaryEntryWire {
  id: string;           // uuid
  day: string;          // YYYY-MM-DD local day key (must match path day)
  content: string;      // markdown
  created_at: string;   // ISO8601 UTC
  updated_at?: string | null;
  deleted_at?: string | null; // tombstone marker for sync-ready deletes
}

DiarySyncRequest {
  request_id: string;   // uuid; idempotency key for this day-scope request
  version: number;      // last applied cursor for THIS day
  entries?: {
    added?: DiaryEntryWire[];
    updated?: DiaryEntryWire[];
    deleted?: string[]; // ids deleted in this day
  };
}

DiarySyncResponse {
  version: number;      // new cursor for THIS day
  entries?: {
    added?: DiaryEntryWire[];
    updated?: DiaryEntryWire[];
    deleted?: string[];
  };
  conflicts?: Array<{
    kind: 'diary_entry'; // entity kind, same conflict object shape as group sync
    id: string;
    reason: 'concurrent_edit' | 'deleted' | 'recreated';
    server?: DiaryEntryWire | null;
  }>;
}
```

Conflict solver (MUST reuse existing group-sync algorithm, no new model):
- Same reasons only: `concurrent_edit | deleted | recreated` (no reorder for diary entries).
- Same flow as `SyncService.syncGroup` / backend group sync engine: send pending day changes + day cursor; on response with conflicts, apply server delta except conflicted entity IDs, ack only non-conflicted change IDs, persist conflicts for UI; on clean response apply delta, advance day cursor, mark changes synced.
- Same idempotency behavior: replayed `request_id` for same user+day scope returns stored response.
- Same resolution UI/semantics as existing conflict handling: keep local (leave pending change for resend / next sync wins by normal rules) or keep server (drop pending change, apply server record when present).
- Per-day isolation: conflict/ack/cursor in day A never affects day B.

Backend changes implied by A:
- Schema: `diary_entries` table (per user) with `id`, `user_id`, `day`, `content`, `created_at`, `updated_at/deleted metadata`, `creation_version`, `last_change_version`, `deleted`, `deletion_version` (mirrors task/note versioning fields as needed).
- Schema: per-(user, day) cursor/state table, mirroring `groups` per-scope version semantics / mobile `group_sync` mapping semantics; e.g. `diary_day_sync(user_id, day, version, last_entry_order_or_hash optional)` with PK `(user_id, day)`.
- Store: list day entries, list changes since day version, upsert/tombstone, bump day version atomically, read/write per-day cursor.
- Sync engine: `SyncDiaryDay` mirroring group content-sync engine (`internal/sync`): validate request, idempotency lookup/store in `sync_requests` with scope `diary:<user_id>:<day>`, detect conflicts with same reason rules, apply non-conflicted mutations, return day delta/conflicts.
- HTTP: authenticated `POST /diary/{day}/sync` in `internal/httpapi`; validate day path (`YYYY-MM-DD`); CORS unchanged.
- Auth: no change (existing bearer user).
- No collection-level diary cursor; day cursor is the authority (mirrors group cursor).

Client sync mapping (when implemented):
- Mobile: add `diary_day_sync` (or equivalent) + pending diary change records keyed by day; `SyncService` gets `syncDiaryDay(day)` mirroring `syncGroup(groupId)`.
- Web: add Dexie `diary_day_sync` + diary pending changes keyed by day; sync service method per day.
- Sync triggers: sign-in reconcile/sync recent/touched days; manual sync; optional day-open sync. Signed out = no backend calls.

## 7. Editing/deleting entries

v1 behavior:
- Edit allowed (long-press mobile / action button web). Updates `content`, sets `updated_at = now`; keeps `day` and `created_at`.
- Delete allowed with confirmation. Sync-ready path: soft delete (`deleted_at`/`deleted` tombstone, `updated_at` set) so delete propagates. Local-only milestone may hard-delete but must switch to tombstone before sync milestone.
- No undelete UI in v1.

Sync semantics (per-day scope, same conflict algorithm as group sync):
- Create: pending insert in that day scope.
- Edit: pending update with full entry payload in that day scope; server detects concurrent edit/deleted/recreated with same reason rules.
- Delete: pending delete/tombstone in that day scope.
- Conflict resolution: same as group sync — partial ack non-conflicted IDs, keep-local or keep-server; no new conflict model.

## 8. Risks / open questions

- Day boundary uses local calendar day; timezone/DST travel can make "today" shift. Decision: store `day` local key at write time; never recompute from UTC for grouping.
- Web+mobile clock skew affects ordering inside day; sort by `created_at` then `id`.
- Per-day sync means many day cursors; this is intended (mirrors per-group cursors) and keeps payloads small.
- Which days to sync on sign-in? Recommended: days with pending local changes + recently opened/edited days (bounded window), not full history scan by default.
- Backend schema+endpoint work required for sync milestone; keep local-only milestones useful before it.
- Soft-delete retention grows table; acceptable (small text). Add compaction later if needed.
- Large history: day-indexed queries + paged day loading keep UI fast; avoid loading all days.
- Markdown rendering must be safe (no raw HTML execution) consistent with existing renderers.
- Entry moves across days not supported; editing near midnight should not change bucket.

Open questions (owner):
- Should future-day navigation be allowed? (plan assumes yes, empty future day writable).
- Should entries support delete only, or edit+delete? (plan assumes edit+delete).
- Sync milestone priority relative to other backlog?
- On sign-in, sync only pending/recent days or also full diary history?

## 9. Milestones

1. **Mobile local diary (M1)**
   - DB v9 `diary_entries` + repo/service/tests.
   - GroupsDrawer Diary button right of New Group.
   - Diary screen: today default, day pager swipe L/R, day label, send box, markdown render, edit/delete.
   - `flutter analyze` + `flutter test`.

2. **Web local diary (M2)**
   - Dexie diary store + repo/service/tests.
   - Sidebar Diary entry beside `+ Add group` / Archive.
   - Diary view: day nav arrows/swipe, composer, markdown render, edit/delete, responsive.
   - Web lint/typecheck/tests/build.

3. **Sync-ready backend contract, per-day (M3, optional but recommended)**
   - Add per-user diary schema + per-(user,day) cursor/state + `POST /diary/{day}/sync`.
   - Reuse existing group-sync conflict/idempotency algorithm (`sync_requests` scope `diary:<user_id>:<day>`).
   - Go tests for engine/handler/day validation/conflicts/idempotency.

4. **Client sync integration, per-day (M4)**
   - Mobile/web per-day diary sync state + pending-change fold + `syncDiaryDay(day)` mirroring group sync.
   - Reuse existing conflict solver/UI semantics (partial ack, keep local/server).
   - Signed out remains fully local; sign-in triggers sync for pending/recent days.

Acceptance for plan delivery: this document exists, is uncommitted, and no app code/schema/backend code changed.