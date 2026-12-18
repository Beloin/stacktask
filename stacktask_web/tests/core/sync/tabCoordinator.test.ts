import { describe, expect, it, vi } from 'vitest';
import { TabCoordinator, type BroadcastChannelLike, type LockManagerLike, type TabSyncMessage } from '../../../src/core/sync/tabCoordinator';

class FakeBroadcastChannel implements BroadcastChannelLike {
  static channels = new Map<string, Set<FakeBroadcastChannel>>();
  name: string;
  private listeners = new Set<(event: { data: unknown }) => void>();
  closed = false;
  constructor(name: string) {
    this.name = name;
    const set = FakeBroadcastChannel.channels.get(name) ?? new Set();
    set.add(this);
    FakeBroadcastChannel.channels.set(name, set);
  }
  postMessage(message: unknown) {
    const set = FakeBroadcastChannel.channels.get(this.name);
    if (!set) return;
    for (const ch of set) {
      if (ch === this || ch.closed) continue;
      for (const l of ch.listeners) l({ data: message });
    }
  }
  addEventListener(_type: 'message', listener: (event: { data: unknown }) => void) {
    this.listeners.add(listener);
  }
  removeEventListener(_type: 'message', listener: (event: { data: unknown }) => void) {
    this.listeners.delete(listener);
  }
  close() {
    this.closed = true;
    FakeBroadcastChannel.channels.get(this.name)?.delete(this);
  }
  static reset() { FakeBroadcastChannel.channels.clear(); }
}

class FakeLocks implements LockManagerLike {
  private held = new Map<string, { queue: Array<() => void> }>();
  async request<T>(name: string, _options: any, callback?: any): Promise<T> {
    const cb = typeof _options === 'function' ? _options : callback;
    const entry = this.held.get(name);
    if (!entry) {
      this.held.set(name, { queue: [] });
      try {
        return await cb({});
      } finally {
        const current = this.held.get(name);
        const next = current?.queue.shift();
        if (next) next();
        else this.held.delete(name);
      }
    }
    return await new Promise<T>((resolve, reject) => {
      entry.queue.push(async () => {
        try {
          const v = await cb({});
          resolve(v);
        } catch (e) {
          reject(e);
        } finally {
          const current = this.held.get(name);
          const next = current?.queue.shift();
          if (next) next();
          else this.held.delete(name);
        }
      });
    });
  }
}

describe('TabCoordinator', () => {
  it('elects one leader with Web Locks and hands over on stop', async () => {
    FakeBroadcastChannel.reset();
    const locks = new FakeLocks();
    const aEvents: boolean[] = [];
    const bEvents: boolean[] = [];
    const a = new TabCoordinator({ locks, createChannel: (n) => new FakeBroadcastChannel(n), onLeaderChange: (v) => aEvents.push(v), id: 'a' });
    const b = new TabCoordinator({ locks, createChannel: (n) => new FakeBroadcastChannel(n), onLeaderChange: (v) => bEvents.push(v), id: 'b' });

    a.start();
    b.start();
    await Promise.resolve();
    await Promise.resolve();

    expect(a.isLeader()).toBe(true);
    expect(b.isLeader()).toBe(false);

    a.stop();
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));

    expect(a.isLeader()).toBe(false);
    expect(b.isLeader()).toBe(true);
    expect(aEvents).toContain(true);
    expect(bEvents).toContain(true);

    b.stop();
  });

  it('uses BroadcastChannel fallback when locks unavailable (deterministic single leader)', async () => {
    FakeBroadcastChannel.reset();
    vi.useFakeTimers();
    let now = 1000;
    const a = new TabCoordinator({ locks: null, createChannel: (n) => new FakeBroadcastChannel(n), id: 'a', now: () => now });
    const b = new TabCoordinator({ locks: null, createChannel: (n) => new FakeBroadcastChannel(n), id: 'b', now: () => now });

    a.start();
    b.start();
    await vi.advanceTimersByTimeAsync(10);
    const leaders = [a.isLeader(), b.isLeader()].filter(Boolean).length;
    expect(leaders).toBe(1);
    expect(b.isLeader()).toBe(true); // tie-break: higher id wins

    b.stop();
    now = 7000;
    await vi.advanceTimersByTimeAsync(1600);
    expect(a.isLeader()).toBe(true);

    a.stop();
    vi.useRealTimers();
  });

  it('broadcasts data-changed to followers', async () => {
    FakeBroadcastChannel.reset();
    const locks = new FakeLocks();
    const received: TabSyncMessage[] = [];
    const a = new TabCoordinator({ locks, createChannel: (n) => new FakeBroadcastChannel(n), id: 'a' });
    const b = new TabCoordinator({ locks, createChannel: (n) => new FakeBroadcastChannel(n), id: 'b', onMessage: (m) => received.push(m) });
    a.start(); b.start();
    await Promise.resolve(); await Promise.resolve();

    a.notifyDataChanged();
    expect(received.some((m) => m.type === 'data-changed' && m.source === 'a')).toBe(true);

    a.stop(); b.stop();
  });
});
