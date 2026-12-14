import { create } from 'zustand';
import { authStore } from '../../core/auth/authStore';
import { syncService, type SyncState } from '../../core/sync/syncService';
import type { SyncConflict } from '../../core/models';
import type { Result, ErrorCode } from '../../core/result';

interface AuthUiState {
  signedIn: boolean;
  hasRefreshToken: boolean;
  userLabel: string | null;
  sync: SyncState;
  googleReady: boolean;
  googleClientId: string | null;
  init: () => () => void;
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
  init: () => {
    const unsubAuth = authStore.subscribe(() => {
      set({ signedIn: authStore.isSignedIn(), hasRefreshToken: !!authStore.getRefreshToken(), userLabel: computeUserLabel() });
    });
    const unsubSync = syncService.subscribe(() => {
      set({ sync: syncService.getState() });
    });
    set({ signedIn: authStore.isSignedIn(), hasRefreshToken: !!authStore.getRefreshToken(), userLabel: computeUserLabel(), sync: syncService.getState() });
    return () => { unsubAuth(); unsubSync(); };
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
    const res = await syncService.syncAll();
    set({ sync: syncService.getState() });
    return res;
  },
  resolveConflict: async (conflict, keepLocal) => {
    const res = await syncService.resolveConflict(conflict, keepLocal);
    set({ sync: syncService.getState() });
    return res;
  },
}));
