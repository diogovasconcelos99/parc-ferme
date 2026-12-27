import { Button } from '../../shared/components/Button';
import { OnOffSwitch } from '../../shared/components/OnOffSwitch';
import { rating } from '../../shared/format';
import styles from './DriverCard.module.css';
import type { DriverOption, TeamOption } from './driverOptions';

export interface SelectedDriver {
  readonly driver: DriverOption;
  readonly team: TeamOption;
}

interface DriverCardProps {
  /** Null until the player picks a row. */
  readonly selected: SelectedDriver | null;
  /** Whether the career would start with crashes on. */
  readonly crashesEnabled: boolean;
  readonly onCrashesEnabled: (crashesEnabled: boolean) => void;
  readonly onStart: (driverId: string) => void;
}

/** What the player is about to choose, with the button that starts the career. */
export function DriverCard({ selected, ...choice }: DriverCardProps) {
  return (
    <aside className={styles.card} aria-label="Selected driver" aria-live="polite">
      {selected ? (
        <Details {...selected} {...choice} />
      ) : (
        <p className={styles.quiet}>Pick a driver to see their details.</p>
      )}
    </aside>
  );
}

function Details({
  driver,
  team,
  crashesEnabled,
  onCrashesEnabled,
  onStart,
}: SelectedDriver & Omit<DriverCardProps, 'selected'>) {
  const teammates = team.drivers
    .filter((other) => other.driverId !== driver.driverId)
    .map((other) => other.driverName);
  const facts = [
    ['Age', String(driver.age)],
    ['Qualifying pace', rating(driver.qualifyingPace)],
    ['Race pace', rating(driver.racePace)],
    ['Car rating', rating(team.carRating)],
    ['Teammate', teammates.join(', ') || 'None'],
    ['Contract until', String(driver.contractUntil)],
  ] as const;

  return (
    <>
      <div>
        <p className={styles.quiet}>{team.teamName}</p>
        <h2 className={styles.name}>{driver.driverName}</h2>
      </div>
      <dl className={styles.facts}>
        {facts.map(([label, value]) => (
          <div key={label} className={styles.fact}>
            <dt className={styles.quiet}>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.setting}>
        <OnOffSwitch
          label="Crashes"
          on={crashesEnabled}
          onChange={onCrashesEnabled}
          className={styles.switch}
        />
        <p className={styles.help}>
          Cars can make contact when overtaking. Mechanical failures happen either way.
        </p>
      </div>
      <Button variant="primary" onClick={() => onStart(driver.driverId)}>
        Start career as {driver.driverName}
      </Button>
    </>
  );
}
