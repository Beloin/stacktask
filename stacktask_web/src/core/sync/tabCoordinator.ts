export type TabSyncMessage =
  | { type: 'data-changed'; source: string; at: string }
  | { type: 'sync-request'; source: string; at: string }
  | { type: 'leader-changed'; source: string; leader: boolean; at: string };

export interface TabCoordinatorOptions {
  channelName?: string;
  lockName?: string;
  now?: () => number;
  id?: string;
  locks?: LockManagerLike | null;
  createChannel?: (name: string) => BroadcastChannelLike | null;
  onMessage?: (message: TabSyncMessage) => void;
  onLeaderChange?: (leader: boolean) => void;
}

export interface LockManagerLike {
  request<T>(name: string, options: LockOptions | ((lock: unknown) => Promise<T> | T), callback?: (lock: unknown) => Promise<T> | T): Promise<T>;
}

export interface BroadcastChannelLike {
  name: string;
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  removeEventListener(type: 'message', listener: (event: { data: unknown }) => void): void;
  close(): void;
}

interface ChannelListener {
  (event: { data: unknown }): void;
}

function randomId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `tab-${Math.random().toString(36).slice(2)}`;
}

export class TabCoordinator {
  private readonly channelName: string;
  private readonly lockName: string;
  private readonly now: () => number;
  private readonly id: string;
  private readonly locks: LockManagerLike | null;
  private readonly createChannel: (name: string) => BroadcastChannelLike | null;
  private readonly onMessage?: (message: TabSyncMessage) => void;
  private readonly onLeaderChange?: (leader: boolean) => void;

  private channel: BroadcastChannelLike | null = null;
  private channelListener: ChannelListener | null = null;
  private leader = false;
  private started = false;
  private stopped = false;
  private releaseLock: (() => void) | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private leaderSeenAt = 0;
  private electionTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: TabCoordinatorOptions = {}) {
    this.channelName = options.channelName ?? 'stacktasks-sync';
    this.lockName = options.lockName ?? 'stacktasks-sync-leader';
    this.now = options.now ?? (() => Date.now());
    this.id = options.id ?? randomId();
    this.locks = options.locks ?? ((typeof navigator !== 'undefined' ? (navigator as any).locks : null) as LockManagerLike | null);
    this.createChannel = options.createChannel ?? ((name) => {
      if (typeof BroadcastChannel === 'undefined') return null;
      return new BroadcastChannel(name) as unknown as BroadcastChannelLike;
    });
    this.onMessage = options.onMessage;
    this.onLeaderChange = options.onLeaderChange;
  }

  isLeader() {
    return this.leader;
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.stopped = false;
    this.channel = this.createChannel(this.channelName);
    if (this.channel) {
      this.channelListener = (event) => this.handleMessage(event.data);
      this.channel.addEventListener('message', this.channelListener);
    }

    if (this.locks && typeof this.locks.request === 'function') {
      this.startWebLockElection();
      return;
    }

    this.startBroadcastElection();
  }

  stop() {
    this.stopped = true;
    this.started = false;
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
    if (this.electionTimer) { clearTimeout(this.electionTimer); this.electionTimer = null; }
    if (this.channel && this.channelListener) {
      this.channel.removeEventListener('message', this.channelListener);
    }
    this.channel?.close();
    this.channel = null;
    this.channelListener = null;
    this.releaseLock?.();
    this.releaseLock = null;
    this.setLeader(false);
  }

  notifyDataChanged() {
    this.post({ type: 'data-changed', source: this.id, at: new Date(this.now()).toISOString() });
  }

  requestSync() {
    this.post({ type: 'sync-request', source: this.id, at: new Date(this.now()).toISOString() });
  }

  private post(message: TabSyncMessage) {
    if (!this.channel) return;
    try {
      this.channel.postMessage(message);
    } catch {
      // no-op: broadcast is best-effort
    }
  }

  private handleMessage(raw: unknown) {
    if (!raw || typeof raw !== 'object') return;
    const message = raw as Partial<TabSyncMessage>;
    if (message.source === this.id) return;
    if (message.type === 'leader-changed') {
      if (message.leader) {
        this.leaderSeenAt = this.now();
        if (!this.locks && this.leader && this.id < (message.source ?? '')) {
          this.setLeader(false);
        }
      } else if (!this.locks && this.leader) {
        this.post({ type: 'leader-changed', source: this.id, leader: true, at: new Date(this.now()).toISOString() });
      }
    }
    if (message.type === 'data-changed' || message.type === 'sync-request' || message.type === 'leader-changed') {
      this.onMessage?.(message as TabSyncMessage);
    }
  }

  private setLeader(next: boolean) {
    if (this.leader === next) return;
    this.leader = next;
    this.onLeaderChange?.(next);
    this.post({ type: 'leader-changed', source: this.id, leader: next, at: new Date(this.now()).toISOString() });
  }

  private startWebLockElection() {
    const tryAcquire = () => {
      if (this.stopped || !this.locks) return;
      void this.locks.request(this.lockName, async () => {
        if (this.stopped) return;
        this.setLeader(true);
        await new Promise<void>((resolve) => {
          this.releaseLock = resolve;
        });
        this.setLeader(false);
      }).catch(() => {
        if (this.stopped) return;
        this.setLeader(false);
        this.electionTimer = setTimeout(tryAcquire, 250);
      });
    };
    tryAcquire();
  }

  private startBroadcastElection() {
    // Fallback: optimistic claim; deterministic tie-break keeps lexicographically highest id as leader.
    this.leaderSeenAt = -Infinity;
    this.setLeader(true);
    this.post({ type: 'leader-changed', source: this.id, leader: true, at: new Date(this.now()).toISOString() });
    this.heartbeatTimer = setInterval(() => {
      if (this.stopped) return;
      if (this.leader) {
        this.post({ type: 'leader-changed', source: this.id, leader: true, at: new Date(this.now()).toISOString() });
      } else {
        const age = this.now() - this.leaderSeenAt;
        if (age > 4000) this.setLeader(true);
      }
    }, 1500);
  }
}

export function createTabCoordinator(options?: TabCoordinatorOptions) {
  return new TabCoordinator(options);
}

let singleton: TabCoordinator | null = null;
export function getTabCoordinator() {
  if (!singleton) singleton = createTabCoordinator();
  return singleton;
}

export function setTabCoordinator(next: TabCoordinator | null) {
  singleton = next;
}

export function notifyDataChanged() {
  getTabCoordinator().notifyDataChanged();
}

export function requestLeaderSync() {
  getTabCoordinator().requestSync();
}
