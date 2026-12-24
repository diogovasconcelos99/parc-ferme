import type { GameStore } from './gameStore';

/**
 * Runs a store action from a click. If the store accepts it, `onAccepted` runs at once, before the
 * save finishes, so the screen can move on with the new game. A refusal leaves the state as it
 * was: `onAccepted` does not run, the error goes to the console instead of escaping as an
 * unhandled rejection, and `onRefused` runs so the player can be told. Buttons are disabled
 * whenever an action would be refused, so a refusal is a bug.
 */
export function runAction(
  store: Pick<GameStore, 'getState'>,
  action: () => Promise<void>,
  onAccepted?: () => void,
  onRefused?: () => void,
): void {
  const before = store.getState();
  const done = action();
  if (store.getState() !== before) onAccepted?.();
  done.catch((error: unknown) => {
    console.error('The game refused an action', error);
    onRefused?.();
  });
}
