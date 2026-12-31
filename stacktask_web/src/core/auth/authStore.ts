import type { AuthUser, AuthTokensResponse } from '../models';

const REFRESH_KEY = 'stacktasks_refresh_token';
const USER_KEY = 'stacktasks_user';

type Listener = () => void;

function readJson<T>(key: string): T | null {
  if (typeof localStorage === 'undefined') return null;
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

class AuthStore {
  private accessToken: string | null = null;
  private refreshToken: string | null = typeof localStorage !== 'undefined' ? localStorage.getItem(REFRESH_KEY) : null;
  private user: AuthUser | null = readJson<AuthUser>(USER_KEY);
  private listeners = new Set<Listener>();

  getAccessToken() {
    return this.accessToken;
  }
  getRefreshToken() {
    return this.refreshToken;
  }
  getUser() {
    return this.user;
  }
  isSignedIn() {
    return !!this.refreshToken || !!this.accessToken;
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  private emit() {
    for (const l of this.listeners) l();
  }

  setSession(tokens: AuthTokensResponse) {
    this.accessToken = tokens.access_token;
    this.refreshToken = tokens.refresh_token;
    this.user = tokens.user ?? this.user;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(REFRESH_KEY, tokens.refresh_token);
      if (this.user) localStorage.setItem(USER_KEY, JSON.stringify(this.user));
    }
    this.emit();
  }

  setAccessToken(accessToken: string) {
    this.accessToken = accessToken;
    this.emit();
  }

  clearSession() {
    this.accessToken = null;
    this.refreshToken = null;
    this.user = null;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(REFRESH_KEY);
      localStorage.removeItem(USER_KEY);
    }
    this.emit();
  }
}

export const authStore = new AuthStore();
