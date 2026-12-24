import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { indexedDbSaveSlot } from './saveSlot';

let databases = 0;
const freshSlot = () => indexedDbSaveSlot(`test-${++databases}`);

/* Node has no Web Locks everywhere the tests run: one lock, granted in the order asked for. */
function fakeLocks() {
  const queue: (() => void)[] = [];
  let held = false;
  const grantNext = () => {
    held = false;
    queue.shift()?.();
  };
  const request = (name: string, ...rest: unknown[]) => {
    const callback = rest.at(-1) as LockGrantedCallback<unknown>;
    const ifAvailable = rest.length === 2 && (rest[0] as LockOptions).ifAvailable;
    if (held && ifAvailable) return Promise.resolve(callback(null));
    return new Promise((resolve) => {
      const grant = () => {
        held = true;
        resolve(callback({ name, mode: 'exclusive' }));
      };
      if (held) queue.push(grant);
      else grant();
    });
  };
  return {
    locks: { request } as unknown as LockManager,
    /** As the browser does when the tab holding the lock goes away. */
    closeHoldingTab: grantNext,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('indexedDbSaveSlot', () => {
  it('is empty at first', async () => {
    expect(await freshSlot().load()).toBeNull();
  });

  it('returns what was saved last, also to a new connection', async () => {
    const name = `test-${++databases}`;
    await indexedDbSaveSlot(name).save('{"a":1}');
    await indexedDbSaveSlot(name).save('{"a":2}');

    expect(await indexedDbSaveSlot(name).load()).toBe('{"a":2}');
  });

  it('is empty again after clearing', async () => {
    const slot = freshSlot();
    await slot.save('{}');

    await slot.clear();

    expect(await slot.load()).toBeNull();
  });
});

describe('indexedDbSaveSlot connection', () => {
  it('opens again after an open fails, instead of failing for good', async () => {
    const open = vi.spyOn(indexedDB, 'open');
    const fail = () => {
      throw new Error('Storage busy');
    };
    open.mockImplementationOnce(fail).mockImplementationOnce(fail);
    const slot = freshSlot();

    await expect(slot.load()).rejects.toThrow('Storage busy');

    await slot.save('{}');
    expect(await slot.load()).toBe('{}');
  });

  it('reconnects when the browser has closed the connection', async () => {
    const open = vi.spyOn(indexedDB, 'open');
    const slot = freshSlot();
    await slot.save('{"a":1}');
    (open.mock.results[0]?.value as IDBOpenDBRequest).result.close();

    await slot.save('{"a":2}');

    expect(await slot.load()).toBe('{"a":2}');
  });
});

describe('indexedDbSaveSlot claim', () => {
  it('claims at once when no other tab has the game', async () => {
    const onWaiting = vi.fn();

    await indexedDbSaveSlot('claim', fakeLocks().locks).claim(onWaiting);

    expect(onWaiting).not.toHaveBeenCalled();
  });

  it('waits for the other tab to close', async () => {
    const { locks, closeHoldingTab } = fakeLocks();
    await indexedDbSaveSlot('claim', locks).claim(vi.fn());
    const onWaiting = vi.fn();
    let claimed = false;

    const claim = indexedDbSaveSlot('claim', locks)
      .claim(onWaiting)
      .then(() => (claimed = true));
    await Promise.resolve();
    expect(onWaiting).toHaveBeenCalledOnce();
    expect(claimed).toBe(false);

    closeHoldingTab();
    await claim;
    expect(claimed).toBe(true);
  });

  it('carries on where the browser has no locks', async () => {
    const onWaiting = vi.fn();

    await indexedDbSaveSlot('claim', undefined).claim(onWaiting);

    expect(onWaiting).not.toHaveBeenCalled();
  });

  it('carries on where the browser refuses the lock', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const locks = {
      request: () => Promise.reject(new Error('SecurityError')),
    } as unknown as LockManager;

    await expect(indexedDbSaveSlot('claim', locks).claim(vi.fn())).resolves.toBeUndefined();
  });
});
