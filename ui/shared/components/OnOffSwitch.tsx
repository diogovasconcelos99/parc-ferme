import { Button } from './Button';
import styles from './OnOffSwitch.module.css';

interface OnOffSwitchProps {
  /** What is turned on or off, shown beside the two buttons. */
  readonly label: string;
  readonly on: boolean;
  readonly onChange: (on: boolean) => void;
  readonly disabled?: boolean;
  readonly className?: string | undefined;
}

/** A setting that is on or off, as a button for each with the one in force pressed. */
export function OnOffSwitch({
  label,
  on,
  onChange,
  disabled = false,
  className,
}: OnOffSwitchProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={[styles.switch, className].filter(Boolean).join(' ')}
    >
      <span aria-hidden="true" className={styles.label}>
        {label}
      </span>
      <div className={styles.options}>
        {[true, false].map((option) => (
          <Button
            key={String(option)}
            aria-pressed={on === option}
            disabled={disabled}
            onClick={() => onChange(option)}
          >
            {option ? 'On' : 'Off'}
          </Button>
        ))}
      </div>
    </div>
  );
}
