# StackTasks Frontend Plan (React Web)

Status: plan only (no implementation). Replaces rejected Flutter-web plan.
Scope: new React web frontend in `stacktask_web/` (same repo, alongside `stacktask_back/` and `stacktask_mobile/`) for existing StackTasks system (`stacktask_back` Go + Postgres + Google OIDC, `stacktask_mobile` Flutter reference app). Backend contract unchanged.

## 1. Requirements (owner)

1. No authentication required. App fully usable signed out. All user data saved locally.
2. Login optional. User may log in with Google OIDC via existing backend. Nothing requires login.
3. Same product idea as mobile: stack UI, groups, notes, archive, reorder; local-first, backend only optional sync authority for signed-in users.

## 2. Recommendation

**Recommended form:** React + TypeScript SPA (PWA) built with Vite, local-first on IndexedDB, optional sync/auth layered on top.

**Why this stack:**
- **Vite + React + TS (not Next/Remix):** app is client-first, offline/local-first, no SSR/SEO need. Vite gives fast dev, static deploy, simple env (`VITE_STACKTASK_API_URL`), and no server runtime. Next adds routing/server complexity and can pressure backend-coupled data fetching; unnecessary here.
- **TypeScript:** sync/conflict logic is correctness-critical; TS models mirror Dart/Go wire types and catch porting drift.
- **State: Zustand + small service layer (not Redux, not Query-first):** local DB is source of truth, not remote cache. Zustand stores hold UI/session/sync state (`selectedGroupId`, archive filter, modal state, sync status, conflicts) with low boilerplate. Domain logic lives in plain TS services/repos (mirrors mobile MVVM/service/repo boundaries) so sync engine is testable without React. TanStack Query not primary; optional later only for backend metadata calls.
- **Routing: React Router (minimal):** app is mostly one screen, but router gives URL/deep-link anchors (`/`, `/archive/:status`) and clean modal/location state; can be omitted in M1, added by M2.
- **Styling: Tailwind CSS + CSS variables + small component classes:** fast to reproduce mobile visual language (dark theme tokens, stack cards, pills, drawers). CSS variables hold brand tokens (`AppColors` equivalent). Avoid heavy UI kit; stack interactions are custom.
- **Animation/gesture:** CSS transitions + pointer events for drag/reorder/swipe; Framer Motion optional for card exit/stack polish. Keep gesture math in controller-style hooks (no DOM-measurement magic hidden in libs).
- **Testing:** Vitest + Testing Library (unit/component), Playwright (E2E web), fake-indexeddb for Dexie/service tests.

**Not recommended:** Next SSR (violates local-first simplicity), Redux boilerplate (overkill), remote-state-only Query architecture (wrong source of truth), DOM-heavy drag libs that fight custom stack behavior.

## 3. Current baseline (observed, contract to preserve)

- Backend (`stacktask_back`, Go, Postgres): `POST /auth/google` (id_token -> access/refresh + user), `POST /auth/refresh` (rotating), `POST /auth/logout`; groups CRUD `/groups`; per-group bidirectional idempotent sync `POST /groups/{id}/sync` with `request_id`, `version` cursor, task/note added/updated/deleted, `order.task_ids`/`order.note_ids`, conflicts (`task|note|order`, `concurrent_edit|deleted|recreated|reorder`, optional server record), cross-group task move via destination-group update + source delta deletion.
- Mobile reference (`stacktask_mobile`): local SQLite schema v8 (`task_groups`, `tasks`, `notes`, `task_changes` legacy, `group_sync`, `sync_changes`); `MainState` selected group/archive filter; local-first `StackService`/repos; optional sync (`SyncService` reconcile/upload/syncAll/conflict resolve, 401 refresh retry, idempotent request ids).
- Gaps for React web: no web app package; no IndexedDB schema/migrations; no web GIS auth flow; backend has no visible CORS allowlist; no multi-tab sync guard.

## 4. Architecture

### 4.1 Layers (mirror mobile boundaries)

```
UI (React pages/components/hooks, no direct DB/network)
  -> Stores/View hooks (Zustand + controller hooks; orchestration/UI state)
      -> Services (stack/group/note/sync/auth/state/file; no DB SQL)
          -> Repositories (Dexie access, sync-change recording)
              -> Local DB (IndexedDB/Dexie, source of truth)
          -> SyncClient (fetch) -> existing Go backend -> Postgres
```

Rules (adapted from AGENTS):
- Components do not call repositories or fetch backend directly.
- Stores/hooks do not contain SQL/Dexie table logic.
- Services own use-cases; repos own persistence; `SyncClient` owns HTTP wire.
- Result-style errors across boundaries (`Result<T,E>` union), no thrown errors for expected failures.
- No backend contract change.

### 4.2 Proposed frontend module layout

`stacktask_web/` sits at repo root (sibling to `stacktask_back/` and `stacktask_mobile/`; no workspace move of existing packages).

```
stacktask_web/
  package.json
  pnpm-lock.yaml|package-lock.json   # one lockfile, committed
  vite.config.ts
  tsconfig.json
  index.html
  public/
  src/
    app/                 # App shell, providers, router
    core/
      models/            # TaskCard, TaskGroup, Note, Sync* wire types
      db/                # Dexie DB, schema v8-equivalent, migrations
      repositories/      # stack/group/note/sync repositories
      services/          # stack/group/note/file/state/auth/sync services
      sync/              # sync engine, conflict rules, request builder
      result/            # Result/ErrorCode
      theme/             # tokens
    ui/
      pages/             # StackPage (main), Archive view
      components/        # CardStack, TaskCard, GroupRail/Drawer, NotesPanel, modals
      hooks/             # useCardStackController, useLongPressDrag, useSync
      store/             # zustand stores
  tests/                 # Vitest/Playwright config + fixtures as needed
```

### 4.3 Repo placement, scaffold, build

- **Placement:** `stacktask_web/` in same repo root, alongside `stacktask_back/` and `stacktask_mobile/`. No backend/mobile code moves; shared only by convention (sync contract mirrored, not imported cross-language).
- **Scaffold:** `pnpm create vite stacktask_web --template react-ts` (or npm equivalent) from repo root, then add Tailwind/Zustand/React Router/Dexie/Vitest/Playwright deps inside `stacktask_web/`. Commit `stacktask_web/` as normal source (no generated `dist/`, no `node_modules/`).
- **Build/dev commands (run from `stacktask_web/`):** `pnpm install`; `pnpm dev` (Vite, local API URL via env); `pnpm build` (typecheck + `vite build` to `stacktask_web/dist/`); `pnpm preview`; `pnpm test` (Vitest); `pnpm test:e2e` (Playwright). Env: `VITE_STACKTASK_API_URL` (default local backend origin), `VITE_GOOGLE_CLIENT_ID`.
- **Monorepo/CI implications:** keep separate pipelines by path filter. Existing Flutter/Go jobs unchanged, scoped to `stacktask_mobile/**` and `stacktask_back/**`. Add web job scoped to `stacktask_web/**` (Node LTS, cache `stacktask_web/pnpm-lock.yaml`, working-directory `stacktask_web`): install, lint, typecheck, unit/integration tests, build. Optional root Makefile/justfile convenience targets only; no required cross-package build coupling. Deploy artifact is static `stacktask_web/dist/` (same-origin proxy to backend preferred; else CORS). `.gitignore` adds `stacktask_web/node_modules/`, `stacktask_web/dist/`, Playwright/Vitest caches.

## 5. Local persistence (signed out)

### 5.1 DB choice

**Dexie (IndexedDB) as primary local store.** Justification: browser-native durable storage, structured indexes, transactions, observable queries (`dexie-react-hooks` optional), mature migration path. Mirrors SQLite semantics closely enough for this schema. (Alternative `sqlite-wasm` considered; heavier and less idiomatic for web worker setup; Dexie is lower risk for v1.)

### 5.2 Schema (mirror mobile v8 semantics)

Dexie DB `stacktasks` with migrations v1..v8-equivalent:

| Table | Key fields / indexes | Notes |
|---|---|---|
| `task_groups` | `id` PK, `name` unique, `created_at`, `wallpaper_uri`, `blur_enabled`, `blur_strength`, `darkening` | seed Default group (`id`/name same as mobile) |
| `tasks` | `id` PK, `[group_id+status+position]`, `group_id`, `status`, `position`, `created_at` | status `doing|done|ignored`; position per group/status ordering |
| `notes` | `id` PK, `[group_id+position]`, `group_id`, `position`, `created_at` | group-scoped |
| `task_changes` | `id` PK, `task_id`, `timestamp` | legacy append log kept for parity/debug; not sync authority |
| `group_sync` | `local_group_id` PK, `server_group_id`, `cursor`, `last_task_order`, `last_note_order` | mirrors mobile sync mapping/cursor |
| `sync_changes` | `id` PK, `[group_id+synced]`, `[entity_id+synced]`, `entity_type`, `change_type`, `payload`, `created_at`, `synced` | pending outbox for sync |

`main_state` stored as small keyed record (Dexie `state` table or localStorage): `group`, `archiveGroupFilter`.

**Parity rules:**
- IDs are UUIDv4 client-generated (match mobile/`uuid`).
- Timestamps ISO strings (UTC) matching mobile/backend expectations.
- Task/Note/Group field names match wire/model maps (`group_id`, `time_estimate`, `created_at`, etc.).
- Task reorder updates `position` for active (`doing`) tasks in group.
- Note reorder updates `position`.
- Mutations append to `sync_changes` (task/note insert/update/delete, and order changes represented by current order at sync time as mobile does). Group mutations not change-logged (same as mobile).
- Default group seeded on first run; cannot be renamed/deleted.

### 5.3 Files/wallpaper (web)

No local file paths. `FileService` web adapter:
- store uploaded image as Blob in IndexedDB `wallpaper_blobs` (`id`, `blob`, `mime`, `updated_at`).
- `wallpaper_uri` uses app scheme `appblob://<id>` (alongside existing `file://` meaning in mobile only; web never writes `file://`).
- render via object URL; revoke on replace/unload.
- remove image deletes blob + clears URI.

### 5.4 Signed-out behavior

- All CRUD reads/writes local DB only.
- No backend calls.
- Sync controls show "Local only / Sign in to sync (optional)".
- Export/import JSON (recommended M5) for backup safety.

## 6. Sync engine port (TS, contract unchanged)

Port mobile `SyncService`/`SyncClient`/`SyncRepository`/models behavior to TS:

### 6.1 Wire types (unchanged)

```ts
SyncRequest { request_id, version, tasks?{added,updated,deleted}, notes?{added,updated,deleted}, order?{task_ids,note_ids} }
SyncResponse { version, tasks?..., notes?..., order?..., conflicts?[] }
SyncConflict { kind: 'task'|'note'|'order', id, reason: 'concurrent_edit'|'deleted'|'recreated'|'reorder', server? }
```

Client omits empty sections (same as mobile). `version` is last applied cursor (0 fresh).

### 6.2 Client (`SyncClient`)

- `loginWithGoogle(idToken)`, `refresh(refreshToken)`, `logout(refreshToken)`.
- `listGroups`, `createGroup`, `renameGroup`, `deleteGroup`.
- `syncGroup(groupId, request)`.
- Errors map status/code (`401 unauthorized`, `409 conflict`, `404 not found`); body `{error}` message parsed.

### 6.3 Service behavior (parity)

- `reconcileGroups()`: list server groups, map by name/id, adopt server groups locally, record `group_sync` mapping, return unmapped local-only groups.
- `uploadGroup(local)`: create on server; on 409 map by name.
- `syncGroup(localGroupId)`: ensure mapping (upload if missing); build outgoing from unsynced `sync_changes` folded per entity (insert wins as added, latest update as updated, delete wins); include task/note order only when changed vs `last_*_order`; send with `request_id` UUID; on 401 refresh once then retry.
- Conflict response: apply server delta except conflicted entity ids, ack only non-conflicted change ids, store conflicts for UI.
- Success response: apply response (upsert tasks/notes by server record + local group id, apply deletions, set cursor, store last order), mark changes synced.
- `syncAll()`: sequential per known group.
- `resolveConflict(conflict, keepLocal)`: keepLocal=false deletes pending change and applies server record; keepLocal=true leaves pending change for next sync.

### 6.4 Idempotency / ordering

- New `request_id` per sync attempt (UUIDv4). Replayed response safe server-side.
- Outgoing changes ordered by `created_at`; folded by entity to avoid duplicate/no-op replay.
- Cursor advanced only from server response `version` after apply.

### 6.5 CORS enablement (backend note, no contract change)

Browser calls require backend CORS allowlist:
- allow configured web origin(s) (`STACKTASK_WEB_ORIGIN` / env list),
- allow `Authorization`, `Content-Type`,
- methods GET/POST/PATCH/DELETE/OPTIONS,
- no credential cookies needed (Bearer tokens).
Also confirm `GOOGLE_CLIENT_IDS` includes web OAuth client id.

## 7. Optional login flow (web)

### 7.1 Auth mechanism

Use **Google Identity Services** for web (GIS script / `@react-oauth/google` or thin wrapper) to obtain a Google **ID token** for configured web client id. Exchange with existing backend:

1. User clicks optional "Sign in with Google" (never blocking).
2. GIS returns Google ID token (`credential`).
3. Frontend `POST /auth/google {id_token}`.
4. Backend verifies/upserts/seeds default group; returns tokens + user.
5. Frontend stores tokens, sets signed-in state, runs `reconcileGroups()` then `syncAll()`.

### 7.2 Token handling / storage policy

| Token | Storage | Rationale |
|---|---|---|
| Access token (JWT, ~15m) | In-memory only (Zustand/module state) | limits persistence/XSS blast radius; refreshed as needed |
| Refresh token (opaque, rotating, ~30d) | `localStorage` (web) behind small `AuthStore` adapter; cleared on logout/refresh failure | needed for session continuity across reload; backend rotates on refresh |
| User profile | localStorage/non-sensitive | display only |

**Policy notes:**
- Acknowledge web XSS risk: no true secure storage in SPA. Mitigations: strict CSP, no `dangerouslySetInnerHTML`, no token logging, dependency audit, short access TTL, refresh rotation (backend), logout revokes refresh token best-effort.
- On 401: attempt refresh once; if refresh fails/absent, clear session and remain local-only (no blocking).
- Future hardening option (out of scope): BFF/same-origin HttpOnly cookie session; would require backend change, so not v1.

### 7.3 Signed-in/out behavior

- Signed out: no backend calls, local DB only, pending `sync_changes` may accumulate locally.
- Sign in: reconcile + initial sync; local pre-login data reconciled/uploaded by normal mapping/upload flow (name-map default group, upload unmapped local groups, push pending changes). Conflicts visible, never silent loss.
- Signed in: manual Sync now, sync on sign-in, sync on app regain-focus/online (best effort), optional periodic interval. Failures non-blocking, status shown.
- Sign out: POST `/auth/logout` best effort, clear tokens/state, stop sync; **keep local data intact**.

## 8. UI/UX parity and responsive layout

### 8.1 Feature parity (mobile-equivalent)

- Stack screen: front card focus, swipe/dismiss/cycle semantics adapted to web pointer/keyboard, long-press+drag reorder, card detail modal, add task modal.
- Groups: list/create/rename/delete (except default), select group, task counts.
- Notes: group-scoped notes list/create/edit/delete/reorder.
- Archive: done/ignored views and counts, group filter.
- Wallpaper: per-group image, blur/darkening controls, preview.
- Sync: sign in/out, sync now, syncing state, conflict banner/dialog (keep server / keep mine).
- State restore: reopen last selected group/archive filter.

### 8.2 Responsive layout

- **Narrow (<900px):** mobile-like single column; group/notes via drawers/sheets; FAB/add button.
- **Wide (>=900px):** left group rail (persistent), center stack column (max width ~720px), right notes panel; archive/conflict/sync in top bar.
- Keyboard: Esc closes modal, Enter submits forms, arrows/tab focus; drag has pointer + keyboard fallback (move up/down controls) for accessibility.
- Visual parity: reuse color tokens, card radii/shadows/typography scale, tag pills, dark background/wallpaper treatment.

### 8.3 Gestures mapping

- Mobile long-press+drag reorder -> pointer down hold (or handle) + drag; touch supported.
- Swipe actions -> drag thresholds/buttons (web has no native swipe guarantee); keep explicit action buttons visible.
- No 3D card transforms; Y/opacity/shadow depth (same rule).

## 9. Risks and open questions

### Risks
- **Sync port correctness:** highest risk. Dart logic (folding, cursor/order handling, conflict partial-ack, group mapping) must be ported exactly; mitigate with golden contract tests against recorded backend fixtures and integration tests against real backend.
- **Conflict UX:** merge semantics limited to keep-local/keep-server; acceptable for v1, but must be clear and lossless.
- **Multi-tab:** two tabs can race Dexie writes and sync cursors/request ordering. Mitigate with Web Locks/`BroadcastChannel` leader election; only leader syncs, others reload on change.
- **Token storage/XSS:** refresh token in localStorage is exposed to XSS. Mitigate with CSP, sanitization, minimal deps, short access token, rotation; document residual risk.
- **CORS:** backend lacks visible CORS middleware; browser sync/auth blocked until configured. Enablement required before M3.
- **IndexedDB quota/eviction:** browser may evict under pressure; wallpaper blobs increase size. Mitigate by size limits, export/import backup, graceful quota errors.
- **Clock/ID drift:** IDs client UUIDv4 ok; timestamps must be ISO UTC consistent with backend/mobile.
- **Wallpaper blobs:** large images affect storage/perf; compress/resize client-side.

### Open questions
- Hosting: same origin reverse-proxied to backend (simpler, minimal CORS) or separate origin (needs CORS allowlist)?
- Google OAuth: web client id and authorized JS origins available? same Google project as mobile?
- First-login local data: auto-reconcile/upload (plan default) or explicit user choice?
- Export/import JSON in v1 (recommended) or later?
- Wallpaper upload on web v1 or defer?
- Sync trigger policy: manual+sign-in only (safe) vs also periodic/on-focus (better UX, needs leader guard)?
- Browser support baseline (modern evergreen only?).

## 10. Milestones

### M0 — Decisions/spike (no product code)
- Confirm Vite+React+TS stack, hosting/origin model, Google web client id/origins.
- Confirm token storage policy and CORS env shape.
- Capture backend sync contract fixtures (request/response/conflict examples).
- Exit: decisions recorded.

### M1 — Local-first foundation (signed out)
- Scaffold `stacktask_web/` in repo root (Vite React TS), lint/test/build setup, lockfile and `stacktask_web/**` CI job.
- Implement Dexie schema/migrations equivalent to mobile v8 + seeded Default group.
- Implement models/result/repos/services for groups/tasks/notes/state.
- Signed-out CRUD, reorder, archive, notes, local state restore.
- Exit: web app usable signed out from `stacktask_web/`; reload persists; tests pass.

### M2 — Stack UI + responsive shell
- Build stack UI (cards, swipe/drag reorder, detail/add modals) with mobile parity.
- Responsive layout: narrow drawers, wide group rail + notes panel.
- Wallpaper blob storage/editor.
- PWA manifest/service worker for offline shell.
- Exit: usable on desktop/mobile browser signed out.

### M3 — Optional auth + sync
- Add backend CORS/origin config (enablement) and web env config.
- Implement GIS sign-in -> `/auth/google`, token store/refresh/logout.
- Port `SyncClient`/`SyncRepository`/`SyncService` and conflict UI.
- Manual sync, sign-in sync, 401 refresh retry.
- Exit: signed-out still fully usable; signed-in sync works end-to-end against real backend.

### M4 — Hardening
- Multi-tab leader guard (Web Locks/BroadcastChannel).
- Conflict matrix tests (concurrent edit/delete/reorder/cross-group move).
- Offline/online transitions, retry/backoff, sync status polish.
- Export/import JSON backup.
- Exit: no data loss in tested scenarios.

### M5 — Release readiness
- CI: lint, typecheck, unit/integration/E2E, web build.
- CSP/security headers review, dependency audit, token/logging review.
- Perf pass (bundle split, image compression, Dexie indexes).
- Runbook: env vars, Google OAuth setup, CORS/origin config, deploy.
- Exit: deployable static artifact.

## 11. Deliverable / scope control

- This document is the requested plan only.
- No application code, schema, or backend behavior changed.
- Planned code location: `stacktask_web/` (same repo, alongside `stacktask_back/` and `stacktask_mobile/`).
- Implementation should preserve local-first/no-auth invariant and backend sync contract.
