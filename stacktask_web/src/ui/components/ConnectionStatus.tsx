import { useEffect, useRef, useState } from 'react';
import { useAuthUiStore } from '../store/authStore';
import { GoogleSignInButton } from './GoogleSignInButton';
import { Modal } from './Modal';

function statusSummary(auth: ReturnType<typeof useAuthUiStore.getState>): string {
  if (!auth.sync.online) return 'Offline — changes saved locally';
  if (!auth.signedIn || auth.sync.status === 'local_only') return 'Online — signed out, data stored locally';
  switch (auth.sync.status) {
    case 'synced': return 'Online — synced just now';
    case 'syncing': return 'Online — syncing now';
    case 'retrying': return 'Online — retrying sync';
    case 'failed': return 'Online — last sync failed';
    default: return 'Online — signed in';
  }
}

export function ConnectionStatus(props: { onDataChanged?: () => void }) {
  const auth = useAuthUiStore();
  const [open, setOpen] = useState(false);
  const [showConflicts, setShowConflicts] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const summary = statusSummary(auth);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        className="w-8 h-8 rounded-full border border-border bg-white flex items-center justify-center transition-colors hover:bg-panel2"
        aria-label="Connection status"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`connection-dot ${auth.sync.online ? 'dot-online' : 'dot-offline'}`} />
      </button>
      {open && (
        <div className="connection-popover" role="region" aria-label="Connection status">
          <div className="flex items-center gap-2">
            <span className={`connection-dot ${auth.sync.online ? 'dot-online' : 'dot-offline'}`} />
            <span className="text-sm font-semibold text-text">{summary}</span>
          </div>
          {auth.signedIn && auth.userLabel && <div className="text-xs text-muted mt-1">{auth.userLabel}</div>}
          {auth.sync.message && auth.sync.message !== summary && (
            <div className="text-xs text-muted mt-2">{auth.sync.message}</div>
          )}
          <div className="mt-3 pt-3 border-t border-border space-y-2">
            {auth.signedIn ? (
              <>
                <button
                  className="btn w-full"
                  disabled={auth.sync.status === 'syncing' || !auth.sync.online}
                  onClick={() => { void auth.syncNow(); }}
                >
                  {auth.sync.isLeader ? 'Sync now' : 'Ask leader to sync'}
                </button>
                {auth.sync.conflicts.length > 0 && (
                  <button className="btn-secondary w-full" onClick={() => { setOpen(false); setShowConflicts(true); }}>
                    Conflicts ({auth.sync.conflicts.length})
                  </button>
                )}
                <button className="btn-secondary w-full" onClick={() => { void auth.logout(); }}>Sign out</button>
              </>
            ) : (
              <GoogleSignInButton
                onCredential={(token) => {
                  void auth.loginWithGoogleIdToken(token).then((r) => { if (r.ok) props.onDataChanged?.(); });
                }}
                disabledReason="Set VITE_GOOGLE_CLIENT_ID to enable sign-in"
              />
            )}
          </div>
        </div>
      )}
      {showConflicts && (
        <Modal title="Sync conflicts" onClose={() => setShowConflicts(false)} wide>
          <div className="space-y-3">
            <p className="text-sm text-muted">Conflicts keep local data safe. Choose per item: keep local (push on next sync) or keep server.</p>
            {auth.sync.conflicts.length === 0 && <div className="text-sm text-muted">No conflicts.</div>}
            {auth.sync.conflicts.map((c) => (
              <div key={`${c.kind}:${c.id}`} className="subcard space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="font-medium">{c.kind} conflict</div>
                  <div className="text-xs text-muted">{c.reason}</div>
                </div>
                <div className="text-xs text-muted break-all">id: {c.id}</div>
                {c.server != null && <pre className="text-xs text-muted whitespace-pre-wrap overflow-auto max-h-40 border border-border rounded-md bg-white p-2">{JSON.stringify(c.server, null, 2)}</pre>}
                <div className="flex gap-2 justify-end">
                  <button className="btn-secondary text-xs" onClick={() => { void auth.resolveConflict(c, true).then(() => props.onDataChanged?.()); }}>Keep local</button>
                  <button className="btn text-xs" onClick={() => { void auth.resolveConflict(c, false).then(() => props.onDataChanged?.()); }}>Keep server</button>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
