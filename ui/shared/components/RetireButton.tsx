import { useState } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

interface RetireButtonProps {
  readonly driverName: string;
  /** Called only once the player confirms, since retiring cannot be undone. */
  readonly onRetire: () => void;
  readonly busy?: boolean;
}

/**
 * Retire, with a confirmation dialog: the first click asks, and only "Yes, retire" retires.
 * Shared by the screens that offer retiring at the end of a season.
 */
export function RetireButton({ driverName, onRetire, busy = false }: RetireButtonProps) {
  const [confirming, setConfirming] = useState(false);
  const close = () => setConfirming(false);

  return (
    <>
      <Button variant="danger-outline" onClick={() => setConfirming(true)} disabled={busy}>
        Retire
      </Button>
      <Dialog
        open={confirming}
        title={`Retire ${driverName} for good?`}
        onClose={close}
        actions={
          <>
            {/* First, so that the dialog opens with focus on the safe choice. */}
            <Button onClick={close}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                close();
                onRetire();
              }}
              disabled={busy}
            >
              Yes, retire
            </Button>
          </>
        }
      >
        <p>The career goes on without you. This can&apos;t be undone.</p>
      </Dialog>
    </>
  );
}
