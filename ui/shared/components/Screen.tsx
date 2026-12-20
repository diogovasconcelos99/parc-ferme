import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Screen.module.css';

interface ScreenProps {
  readonly title: string;
  readonly children?: ReactNode;
  /** Buttons that leave the screen. */
  readonly actions: ReactNode;
  /** Room for a table and a drawing side by side, such as the live race's table and map. */
  readonly wide?: boolean;
}

export function Screen({ title, children, actions, wide = false }: ScreenProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  /*
   * A new screen starts at the top, with focus on its heading for keyboard and screen-reader
   * users. Runs when the screen appears, not on every update.
   */
  useEffect(() => {
    document.documentElement.scrollTop = 0;
    heading.current?.focus();
  }, []);

  return (
    <section className={wide ? `${styles.screen} ${styles.wide}` : styles.screen}>
      <h1 ref={heading} tabIndex={-1} className={styles.title}>
        {title}
      </h1>
      {children}
      <nav className={styles.actions}>{actions}</nav>
    </section>
  );
}
