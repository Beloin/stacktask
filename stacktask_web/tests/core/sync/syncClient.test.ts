import { describe, expect, it, vi } from 'vitest';
import { SyncClient } from '../../../src/core/sync/syncClient';

describe('SyncClient', () => {
  it('maps 401/409/404 and error body', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'conflict' }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } }));
    const client = new SyncClient('https://api.test', fetchMock as any);

    const a = await client.listGroups('t');
    const b = await client.createGroup('x', 't');
    const c = await client.deleteGroup('g', 't');

    expect(a.ok).toBe(false);
    expect(!a.ok && a.error.code).toBe('auth_error');
    expect(b.ok).toBe(false);
    expect(!b.ok && b.error.code).toBe('conflict');
    expect(c.ok).toBe(false);
    expect(!c.ok && c.error.code).toBe('not_found');
  });

  it('refreshes once on 401 then retries request', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ version: 2, tasks: { added: [] } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const client = new SyncClient('https://api.test', fetchMock as any);
    const onUnauthorized = vi.fn().mockResolvedValue('new-access');

    const res = await client.syncGroup('g1', { request_id: 'r1', version: 1 }, 'old-access', { retryOn401: true, onUnauthorized });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const firstHeaders = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    const secondHeaders = (fetchMock.mock.calls[1][1] as RequestInit).headers as Record<string, string>;
    expect(firstHeaders.Authorization).toBe('Bearer old-access');
    expect(secondHeaders.Authorization).toBe('Bearer new-access');
    expect(res.ok && res.value.version).toBe(2);
  });

  it('omits auth header when absent and sends JSON body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: 'a', refresh_token: 'r' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    const client = new SyncClient('https://api.test/', fetchMock as any);
    const res = await client.loginWithGoogle('idtok');
    expect(res.ok).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/auth/google');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(init.body).toBe(JSON.stringify({ id_token: 'idtok' }));
  });
});
