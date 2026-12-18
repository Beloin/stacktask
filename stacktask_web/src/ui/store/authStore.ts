import { create } from 'zustand';
import { authStore } from '../../core/auth/authStore';
import { syncService, type SyncState, createTabCoordinator, setTabCoordinator, type TabCoordinator } from '../../core/sync';
import type { SyncConflict } from '../../core/models';
import type { Result, ErrorCode } from '../../core/result';

interface AuthUiState {
  signedIn: boolean;
  hasRefreshToken: boolean;
  userLabel: string | null;
  sync: SyncState;
  googleReady: boolean;
  googleClientId: string | null;
  init: (hooks?: { onDataChanged?: () => void }) => () => void;
  loginWithGoogleIdToken: (idToken: string) => Promise<Result<void, ErrorCode>>;
  logout: () => Promise<void>;
  syncNow: () => Promise<Result<void, ErrorCode>>;
  resolveConflict: (conflict: SyncConflict, keepLocal: boolean) => Promise<Result<void, ErrorCode>>;
}

function computeUserLabel() {
  const user = authStore.getUser();
  return user?.name || user?.email || null;
}

export const useAuthUiStore = create<AuthUiState>((set) => ({
  signedIn: authStore.isSignedIn(),
  hasRefreshToken: !!authStore.getRefreshToken(),
  userLabel: computeUserLabel(),
  sync: syncService.getState(),
  googleReady: false,
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? null,
  init: (hooks) => {
    const coordinator: TabCoordinator = createTabCoordinator({
      onLeaderChange: (leader) => {
        syncService.setLeader(leader);
        if (leader && authStore.isSignedIn()) void syncService.syncAll();
      },
      onMessage: (message) => {
        if (message.type === 'data-changed') {
          hooks?.onDataChanged?.();
        }
        if (message.type === 'sync-request' && syncService.getState().isLeader) {
          void syncService.syncAll();
        }
      },
    });

    const unsubAuth = authStore.subscribe(() => {
      set({ signedIn: authStore.isSignedIn(), hasRefreshToken: !!authStore.getRefreshToken(), userLabel: computeUserLabel() });
    });
    const unsubSync = syncService.subscribe(() => {
      set({ sync: syncService.getState() });
    });

    const onOnline = () => syncService.handleOnline();
    const onOffline = () => syncService.handleOffline();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
    }

    setTabCoordinator(coordinator);
    coordinator.start();
    syncService.setLeader(coordinator.isLeader());
    if (!syncService.getState().online) syncService.handleOffline();

    set({ signedIn: authStore.isSignedIn(), hasRefreshToken: !!authStore.getRefreshToken(), userLabel: computeUserLabel(), sync: syncService.getState() });
    if (coordinator.isLeader() && authStore.isSignedIn() && syncService.getState().online) {
      void syncService.syncAll();
    }

    return () => {
      unsubAuth();
      unsubSync();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      }
      coordinator.stop();
      setTabCoordinator(null);
    };
  },
  loginWithGoogleIdToken: async (idToken) => {
    const res = await syncService.loginWithGoogleIdToken(idToken);
    set({ signedIn: authStore.isSignedIn(), hasRefreshToken: !!authStore.getRefreshToken(), userLabel: computeUserLabel(), sync: syncService.getState() });
    return res;
  },
  logout: async () => {
    await syncService.logout();
    set({ signedIn: false, hasRefreshToken: false, userLabel: null, sync: syncService.getState() });
  },
  syncNow: async () => {
    const state = syncService.getState();
    if (!state.isLeader) {
      if (typeof BroadcastChannel !== 'undefined') {
        try { new BroadcastChannel('stacktasks-sync').postMessage({ type: 'sync-request', source: 'ui', at: new Date().toISOString() }); } catch {}
      }
    }
    const res = await syncService.requestSyncFromUi();
    set({ sync: syncService.getState() });
    return res;
  },
  resolveConflict: async (conflict, keepLocal) => {
    const res = await syncService.resolveConflict(conflict, keepLocal);
    set({ sync: syncService.getState() });
    return res;
  },
}));
