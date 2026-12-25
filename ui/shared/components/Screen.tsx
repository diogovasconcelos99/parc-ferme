import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Screen.module.css';

interface ScreenProps {
  readonly title: string;
  /** A control before the title, such as the way back. */
  readonly titleLeading?: ReactNode;
  /** A quieter line under the title. */
  readonly subtitle?: string;
  /** A control beside the title, such as the season shown. */
  readonly titleAside?: ReactNode;
  /** For an aside that is part of the title, such as a driver's flag, not a control. */
  readonly tightTitle?: boolean;
  readonly children?: ReactNode;
  /** Buttons below the content, such as the answers to a question. */
  readonly actions?: ReactNode;
  /** Buttons at the top right: the ones that play the game, and the way back. */
  readonly headerActions?: ReactNode;
  /** Room for a table and a drawing side by side, such as the live race's table and map. */
  readonly wide?: boolean;
  /**
   * The screen is exactly as tall as the window, so the page never scrolls: the child given the
   * `fill` class from Screen.module.css takes the height left, and scrolls inside itself.
   */
  readonly fillsWindow?: boolean;
  /** Everything in the middle of the window, such as the main menu. */
  readonly centred?: boolean;
}

export function Screen({
  title,
  titleLeading,
  subtitle,
  titleAside,
  tightTitle = false,
  children,
  actions,
  headerActions,
  wide = false,
  fillsWindow = false,
  centred = false,
}: ScreenProps) {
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
    <section
      className={[
        styles.screen,
        wide && styles.wide,
        fillsWindow && styles.fillsWindow,
        centred && styles.centred,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className={styles.header}>
        <div>
          <div className={tightTitle ? `${styles.titleRow} ${styles.tight}` : styles.titleRow}>
            {titleLeading}
            <h1 ref={heading} tabIndex={-1} className={styles.title}>
              {title}
            </h1>
            {titleAside}
          </div>
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        </div>
        {headerActions && <div className={styles.headerActions}>{headerActions}</div>}
      </div>
      {children}
      {actions && <nav className={styles.actions}>{actions}</nav>}
    </section>
  );
}
