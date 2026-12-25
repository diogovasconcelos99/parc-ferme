interface SeasonPickerProps {
  /** The season shown. */
  readonly year: number;
  /** Every season of the career, oldest first. */
  readonly years: readonly number[];
  readonly onYear: (year: number) => void;
}

/** Chooses which season of the career a screen shows, listing the newest first. */
export function SeasonPicker({ year, years, onYear }: SeasonPickerProps) {
  return (
    <select
      aria-label="Season"
      value={year}
      onChange={(event) => onYear(Number(event.target.value))}
    >
      {[...years].reverse().map((seasonYear) => (
        <option key={seasonYear} value={seasonYear}>
          {seasonYear}
        </option>
      ))}
    </select>
  );
}
