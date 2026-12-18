# StackTasks Web (M1)

Local-first React web frontend for StackTasks. M1 scope: signed-out only, IndexedDB persistence, no backend calls.

## Commands

Run from `stacktask_web/`:

```sh
npm install
npm run dev
npm run typecheck
npm test
npm run build
```

## Notes

- Source of truth plan: `FRONTEND_PLAN.md`.
- Data stored in browser IndexedDB (`stacktasks`).
- Sync UI is disabled placeholder: "Sign in to sync (optional)".
