import type { AuthTokensResponse, GroupWire, SyncRequest, SyncResponse, DiarySyncRequest, DiarySyncResponse } from '../models';
import { err, ok, authError, networkError, type Result, type ErrorCode } from '../result';

export interface SyncApiError {
  code: ErrorCode['code'];
  message: string;
  status?: number;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  accessToken?: string | null;
  retryOn401?: boolean;
  onUnauthorized?: () => Promise<string | null>;
}

export class SyncClient {
  constructor(private readonly baseUrl: string, private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init)) {}

  private url(path: string) {
    const base = this.baseUrl.replace(/\/+$/, '');
    const p = path.startsWith('/') ? path : `/${path}`;
    return `${base}${p}`;
  }

  async loginWithGoogle(idToken: string): Promise<Result<AuthTokensResponse, ErrorCode>> {
    const res = await this.request<any>('/auth/google', { method: 'POST', body: { id_token: idToken } });
    if (!res.ok) return res as Result<AuthTokensResponse, ErrorCode>;
    const payload = res.value?.tokens ?? res.value;
    if (!payload?.access_token || !payload?.refresh_token) {
      return err(networkError('Invalid login response'));
    }
    const user = res.value?.user ?? payload.user;
    return ok({ access_token: payload.access_token, refresh_token: payload.refresh_token, user });
  }

  async refresh(refreshToken: string): Promise<Result<AuthTokensResponse, ErrorCode>> {
    const res = await this.request<any>('/auth/refresh', { method: 'POST', body: { refresh_token: refreshToken } });
    if (!res.ok) return res as Result<AuthTokensResponse, ErrorCode>;
    const payload = res.value?.tokens ?? res.value;
    if (!payload?.access_token || !payload?.refresh_token) {
      return err(networkError('Invalid refresh response'));
    }
    return ok({ access_token: payload.access_token, refresh_token: payload.refresh_token, user: res.value?.user });
  }

  async logout(refreshToken: string): Promise<Result<void, ErrorCode>> {
    return this.request<void>('/auth/logout', { method: 'POST', body: { refresh_token: refreshToken } });
  }

  async listGroups(accessToken: string | null, opts?: Pick<RequestOptions, 'retryOn401' | 'onUnauthorized'>): Promise<Result<GroupWire[], ErrorCode>> {
    return this.request<GroupWire[]>('/groups', { method: 'GET', accessToken, ...opts });
  }

  async createGroup(name: string, accessToken: string | null, opts?: Pick<RequestOptions, 'retryOn401' | 'onUnauthorized'>): Promise<Result<GroupWire, ErrorCode>> {
    return this.request<GroupWire>('/groups', { method: 'POST', body: { name }, accessToken, ...opts });
  }

  async renameGroup(id: string, name: string, accessToken: string | null, opts?: Pick<RequestOptions, 'retryOn401' | 'onUnauthorized'>): Promise<Result<GroupWire, ErrorCode>> {
    return this.request<GroupWire>(`/groups/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name }, accessToken, ...opts });
  }

  async deleteGroup(id: string, accessToken: string | null, opts?: Pick<RequestOptions, 'retryOn401' | 'onUnauthorized'>): Promise<Result<void, ErrorCode>> {
    return this.request<void>(`/groups/${encodeURIComponent(id)}`, { method: 'DELETE', accessToken, ...opts });
  }

  async syncGroup(groupId: string, request: SyncRequest, accessToken: string | null, opts?: Pick<RequestOptions, 'retryOn401' | 'onUnauthorized'>): Promise<Result<SyncResponse, ErrorCode>> {
    return this.request<SyncResponse>(`/groups/${encodeURIComponent(groupId)}/sync`, { method: 'POST', body: request, accessToken, ...opts });
  }

  async syncDiaryDay(day: string, request: DiarySyncRequest, accessToken: string | null, opts?: Pick<RequestOptions, 'retryOn401' | 'onUnauthorized'>): Promise<Result<DiarySyncResponse, ErrorCode>> {
    return this.request<DiarySyncResponse>(`/diary/${encodeURIComponent(day)}/sync`, { method: 'POST', body: request, accessToken, ...opts });
  }

  private async request<T>(path: string, options: RequestOptions): Promise<Result<T, ErrorCode>> {
    const doFetch = async (token: string | null | undefined) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      return this.fetchImpl(this.url(path), {
        method: options.method ?? 'GET',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    };

    let response: Response;
    try {
      response = await doFetch(options.accessToken);
    } catch (e) {
      return err(networkError(`Network error: ${String(e)}`));
    }

    if (response.status === 401 && options.retryOn401 && options.onUnauthorized) {
      const nextToken = await options.onUnauthorized();
      if (nextToken) {
        try {
          response = await doFetch(nextToken);
        } catch (e) {
          return err(networkError(`Network error: ${String(e)}`));
        }
      }
    }

    if (response.status === 204) return ok(undefined as T);

    const text = await response.text();
    let payload: any = null;
    if (text) {
      try { payload = JSON.parse(text); } catch { payload = text; }
    }

    if (!response.ok) {
      const message = typeof payload?.error === 'string' ? payload.error : typeof payload === 'string' ? payload : `HTTP ${response.status}`;
      if (response.status === 401) return err(authError(message, 401));
      if (response.status === 409) return err({ code: 'conflict', message });
      if (response.status === 404) return err({ code: 'not_found', message });
      return err(networkError(message, response.status));
    }

    return ok((payload ?? undefined) as T);
  }
}

export function createSyncClient(baseUrl = import.meta.env.VITE_STACKTASK_API_URL ?? '') {
  return new SyncClient(baseUrl.replace(/\/$/, ''));
}
