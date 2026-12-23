import { useId, useRef } from 'react';
import { Button } from './Button';
import styles from './RetireButton.module.css';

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
  /* A native modal dialog: it traps focus, closes on Escape and gives focus back to Retire. */
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = () => dialog.current?.close();

  return (
    <>
      <Button variant="danger-outline" onClick={() => dialog.current?.showModal()} disabled={busy}>
        Retire
      </Button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId}>
        <h2 id={titleId} className={styles.title}>
          Retire {driverName} for good?
        </h2>
        <p className={styles.body}>The career goes on without you. This can&apos;t be undone.</p>
        <div className={styles.actions}>
          {/* First, so that the dialog opens with focus on the safe choice. */}
          <Button className={styles.cancel} onClick={close}>
            Cancel
          </Button>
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
        </div>
      </dialog>
    </>
  );
}
