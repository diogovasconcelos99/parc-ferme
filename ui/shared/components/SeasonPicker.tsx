interface SeasonPickerProps {
  /** The season shown. */
  readonly year: number;
  /** Every season of the career, oldest first. */
  readonly years: readonly number[];
  readonly onYear: (year: number) => void;
  /** Drops the word beside it, where the screen's title already says what a year means. */
  readonly hideLabel?: boolean;
}

/** Chooses which season of the career a screen shows. */
export function SeasonPicker({ year, years, onYear, hideLabel = false }: SeasonPickerProps) {
  return (
    <label>
      {!hideLabel && 'Season '}
      <select
        aria-label={hideLabel ? 'Season' : undefined}
        value={year}
        onChange={(event) => onYear(Number(event.target.value))}
      >
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </label>
  );
}
