import { useEffect, useId, useRef, type ReactNode } from 'react';
import styles from './Dialog.module.css';

interface DialogProps {
  readonly open: boolean;
  readonly title: string;
  /** Room for rows of facts side by side. */
  readonly wide?: boolean;
  /** Called when the player dismisses the dialog with Escape. The caller then sets `open` false. */
  readonly onClose: () => void;
  readonly children?: ReactNode;
  /** The buttons at the bottom. The first one has focus when the dialog opens. */
  readonly actions: ReactNode;
}

/**
 * A modal dialog over the screen. It is the browser's own, which keeps focus inside it, closes on
 * Escape and gives focus back to where it was.
 */
export function Dialog({ open, title, wide = false, onClose, children, actions }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open === open) return;
    if (open) element.showModal();
    else element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className={wide ? `${styles.dialog} ${styles.wide}` : styles.dialog}
      aria-labelledby={titleId}
      /* Also fires once `open` is set false, which the caller already knows about. */
      onClose={() => {
        if (open) onClose();
      }}
    >
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>
      {children}
      <div className={styles.actions}>{actions}</div>
    </dialog>
  );
}
