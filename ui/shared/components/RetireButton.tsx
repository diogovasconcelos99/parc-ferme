import { useState } from 'react';
import { Button } from './Button';

interface RetireButtonProps {
  readonly driverName: string;
  /** Called only once the player confirms, since retiring cannot be undone. */
  readonly onRetire: () => void;
  readonly busy?: boolean;
}

/**
 * Retire, with an inline confirmation: the first click asks, and only "Yes, retire" retires.
 * Shared by the screens that offer retiring at the end of a season.
 */
export function RetireButton({ driverName, onRetire, busy = false }: RetireButtonProps) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button onClick={() => setConfirming(true)} disabled={busy}>
        Retire
      </Button>
    );
  }
  return (
    <>
      <span>Retire {driverName} for good? The career goes on without you.</span>
      <Button onClick={() => setConfirming(false)}>Cancel</Button>
      <Button
        onClick={() => {
          setConfirming(false);
          onRetire();
        }}
        disabled={busy}
      >
        Yes, retire
      </Button>
    </>
  );
}
