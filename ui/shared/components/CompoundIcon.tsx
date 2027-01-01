import type { ReactNode } from 'react';
import type { TyreCompound } from '../../../engine';
import styles from './CompoundIcon.module.css';

/*
 * Drawn here, not typed: a browser places text on its font's lines, which leaves a letter off the
 * middle of its ring. Each shape is centred on (0, 0).
 */
const LETTER_SHAPES: Readonly<Record<TyreCompound, ReactNode>> = {
  soft: (
    <path
      className={styles.line}
      strokeWidth="1.8"
      d="M2.5-2.2C2.3-3.3 1.2-3.85 0-3.85C-1.6-3.85-2.6-3.1-2.6-2C-2.6-.9-1.6-.45 0 0C1.6.45 2.6.9 2.6 2C2.6 3.1 1.6 3.85 0 3.85C-1.2 3.85-2.3 3.3-2.5 2.2"
    />
  ),
  medium: (
    <polygon points="0,1 2.3,-4.75 4.6,-4.75 4.6,4.75 2.8,4.75 2.8,-1.5 0.75,3.6 -0.75,3.6 -2.8,-1.5 -2.8,4.75 -4.6,4.75 -4.6,-4.75 -2.3,-4.75" />
  ),
  hard: (
    <path className={styles.line} strokeWidth="1.9" d="M-2.9-4.75V4.75M2.9-4.75V4.75M-2.9 0H2.9" />
  ),
  intermediate: <path className={styles.line} strokeWidth="1.9" d="M0-4.75V4.75" />,
  wet: (
    <polygon points="-5.4,-4.75 -3.5,-4.75 -2.25,1.7 -0.8,-3.9 0.8,-3.9 2.25,1.7 3.5,-4.75 5.4,-4.75 3.2,4.75 1.4,4.75 0,-0.9 -1.4,4.75 -3.2,4.75" />
  ),
};

interface CompoundIconProps {
  readonly compound: TyreCompound;
  /** For the picked tyre: fills the circle with the compound's colour, with a white ring around it. */
  readonly filled?: boolean;
}

/**
 * A compound's letter ringed in its colour, as large as what holds it. Hidden from screen readers:
 * what holds it names the compound.
 */
export function CompoundIcon({ compound, filled = false }: CompoundIconProps) {
  return (
    <svg
      className={`${styles.icon} ${styles[compound]} ${filled ? styles.filled : ''}`}
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      {filled ? (
        <circle cx="12" cy="12" r="12" />
      ) : (
        <circle className={styles.line} cx="12" cy="12" r="11" strokeWidth="2" />
      )}
      <g className={styles.letter} transform="translate(12 12)">
        {LETTER_SHAPES[compound]}
      </g>
    </svg>
  );
}
