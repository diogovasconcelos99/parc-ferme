import { openDB } from 'idb';

/**
 * Where the single saved game lives, as serialized JSON. Validation is the
 * engine's job (`deserializeGameState`), so a slot only stores and returns text.
 */
export interface SaveSlot {
  /**
   * Makes this tab the only one using the slot, until it closes, so two tabs cannot overwrite each
   * other's progress. While another tab has it, calls `onWaiting` once and resolves when that tab
   * lets go. Await it before anything else. Never rejects.
   */
  claim(onWaiting: () => void): Promise<void>;
  /** Null when nothing is saved. */
  load(): Promise<string | null>;
  save(json: string): Promise<void>;
  clear(): Promise<void>;
}

const STORE = 'saves';
const KEY = 'current';

/*
 * Resolves once this tab holds the lock. The lock is held for as long as its callback's promise is
 * pending, so that promise never settles: the browser releases the lock when the tab goes away.
 */
function holdLock(locks: LockManager, name: string, onWaiting: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const holdUntilTabCloses = () => {
      resolve();
      return new Promise<never>(() => {});
    };
    locks
      .request(name, { ifAvailable: true }, (lock) => {
        if (lock) return holdUntilTabCloses();
        onWaiting();
        locks.request(name, holdUntilTabCloses).catch(reject);
        return undefined;
      })
      .catch(reject);
  });
}

export function indexedDbSaveSlot(
  databaseName = 'parc-ferme',
  /* Missing on insecure origins and old browsers, where tabs cannot be told apart. */
  locks: LockManager | undefined = globalThis.navigator?.locks,
): SaveSlot {
  // Opened on first use, not at import time, so a browser without IndexedDB fails in load().
  let connection: ReturnType<typeof open> | undefined;
  const open = () =>
    openDB(databaseName, 1, {
      upgrade(database) {
        database.createObjectStore(STORE);
      },
    });

  /* Drops the connection, so the next use opens a new one. */
  const disconnect = () => {
    connection?.then((database) => database.close()).catch(() => {});
    connection = undefined;
  };

  /*
   * A failed open would otherwise stay cached, and the browser can close a connection at any time,
   * so a failure is retried once on a new one. Every operation here is safe to repeat.
   */
  async function withDatabase<T>(
    operation: (database: Awaited<ReturnType<typeof open>>) => Promise<T>,
  ): Promise<T> {
    try {
      return await operation(await (connection ??= open()));
    } catch {
      disconnect();
      return await operation(await (connection ??= open()));
    }
  }

  return {
    async claim(onWaiting) {
      if (!locks) return;
      try {
        await holdLock(locks, databaseName, onWaiting);
      } catch (error) {
        /* Some browser settings refuse locks. Play on, unprotected, rather than not at all. */
        console.warn('Could not lock the saved game to this tab', error);
      }
    },
    async load() {
      const value: unknown = await withDatabase((database) => database.get(STORE, KEY));
      if (value === undefined) return null;
      if (typeof value !== 'string') throw new TypeError('The saved game is not text');
      return value;
    },
    async save(json) {
      await withDatabase((database) => database.put(STORE, json, KEY));
    },
    async clear() {
      await withDatabase((database) => database.delete(STORE, KEY));
    },
  };
}
