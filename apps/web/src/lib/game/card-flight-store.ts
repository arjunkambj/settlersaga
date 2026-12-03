export interface CountChange {
  at: number;
  delta: number;
  target: string;
}

export interface HeldBurst {
  actionNumber: number;
  carried: Iterable<string>;
  changes: readonly CountChange[];
}

export interface CardFlightClock {
  now(): number;
  schedule(callback: () => void, delayMs: number): () => void;
}

export const MAX_COUNT_HOLD_MS = 8_000;

export interface CardFlightSnapshot {
  knows(owner: object): boolean;
  pending: ReadonlyMap<string, number>;
}

export interface CardFlightStore {
  getPending(target: string): number;
  getSnapshot(): CardFlightSnapshot;
  hold(owner: object, burst: HeldBurst): void;
  isCarried(actionNumber: number, target: string): boolean;
  knows(owner: object): boolean;
  miss(changes: readonly CountChange[]): void;
  onMissed(listener: (changes: readonly CountChange[]) => void): () => void;
  release(owner: object, missed?: boolean): void;
  releaseAll(): void;
  subscribe(listener: () => void): () => void;
}

interface Entry {
  actionNumber: number;
  carried: ReadonlySet<string>;
  changes: CountChange[];
  expiresAt: number;
}

const browserClock: CardFlightClock = {
  now: () => performance.now(),
  schedule(callback, delayMs) {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  },
};

export function createCardFlightStore(clock: CardFlightClock = browserClock): CardFlightStore {
  const entries = new Map<object, Entry>();
  const knownSince = new WeakMap<object, number>();
  const listeners = new Set<() => void>();
  const missedListeners = new Set<(changes: readonly CountChange[]) => void>();
  let cancelTimer: (() => void) | null = null;
  let generation = 0;
  let snapshot: CardFlightSnapshot | null = null;

  const notify = () => {
    generation += 1;
    snapshot = null;
    for (const listener of listeners) listener();
  };

  const getPending = (target: string) => {
    let pending = 0;
    for (const entry of entries.values()) {
      for (const change of entry.changes) {
        if (change.target === target) pending += change.delta;
      }
    }
    return pending;
  };

  const tellMissed = (changes: readonly CountChange[]) => {
    if (changes.length > 0) {
      for (const listener of missedListeners) listener(changes);
    }
  };

  const settle = (): boolean => {
    const now = clock.now();
    let changed = false;
    for (const [owner, entry] of entries) {
      if (entry.expiresAt <= now) {
        entries.delete(owner);
        changed ||= entry.changes.length > 0;
        continue;
      }
      const pending = entry.changes.filter((change) => change.at > now);
      if (pending.length !== entry.changes.length) {
        entry.changes = pending;
        changed = true;
      }
    }
    return changed;
  };

  const schedule = () => {
    cancelTimer?.();
    cancelTimer = null;
    let next = Number.POSITIVE_INFINITY;
    for (const entry of entries.values()) {
      next = Math.min(next, entry.expiresAt, ...entry.changes.map((change) => change.at));
    }
    if (next === Number.POSITIVE_INFINITY) {
      return;
    }
    cancelTimer = clock.schedule(
      () => {
        cancelTimer = null;
        if (settle()) {
          notify();
        }
        schedule();
      },
      Math.max(0, next - clock.now()),
    );
  };

  return {
    getPending,
    getSnapshot() {
      if (!snapshot) {
        const pending = new Map<string, number>();
        for (const entry of entries.values()) {
          for (const { delta, target } of entry.changes) {
            pending.set(target, (pending.get(target) ?? 0) + delta);
          }
        }
        const at = generation;
        snapshot = {
          knows: (owner) => (knownSince.get(owner) ?? Number.POSITIVE_INFINITY) <= at,
          pending,
        };
      }
      return snapshot;
    },
    hold(owner, { actionNumber, carried, changes }) {
      if (!knownSince.has(owner)) {
        knownSince.set(owner, generation + 1);
      }
      const now = clock.now();
      entries.set(owner, {
        actionNumber,
        carried: new Set(carried),
        changes: changes.filter((change) => change.delta !== 0 && change.at > now),
        expiresAt: now + MAX_COUNT_HOLD_MS,
      });
      notify();
      schedule();
    },
    isCarried(actionNumber, target) {
      for (const entry of entries.values()) {
        if (entry.actionNumber === actionNumber && entry.carried.has(target)) {
          return true;
        }
      }
      return false;
    },
    knows(owner) {
      return knownSince.has(owner);
    },
    miss: tellMissed,
    onMissed(listener) {
      missedListeners.add(listener);
      return () => {
        missedListeners.delete(listener);
      };
    },
    release(owner, missed = false) {
      const entry = entries.get(owner);
      if (!entry) {
        return;
      }
      entries.delete(owner);
      schedule();
      if (entry.changes.length > 0) {
        notify();
        if (missed) tellMissed(entry.changes);
      }
    },
    releaseAll() {
      const held = [...entries.values()].some((entry) => entry.changes.length > 0);
      entries.clear();
      cancelTimer?.();
      cancelTimer = null;
      if (held) {
        notify();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
