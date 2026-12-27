import { useId, useState, type ReactNode } from 'react';
import { isSeedDriver } from '../../../engine';
import { CountryFlag } from '../../shared/components/CountryFlag';
import { BadgeIcons } from '../../shared/components/DriverBadges';
import { Screen } from '../../shared/components/Screen';
import { TEAM_COUNTRIES } from '../../shared/countries';
import { rating } from '../../shared/format';
import styles from './ChooseDriver.module.css';
import { DriverCard } from './DriverCard';
import type { DriverOption, TeamOption } from './driverOptions';
import { Button } from '../../shared/components/Button';

interface ChooseDriverProps {
  readonly teams: readonly TeamOption[];
  /** Starts a career as this driver, with crashes on or off. */
  readonly onChoose: (driverId: string, crashesEnabled: boolean) => void;
  readonly onBack: () => void;
}

export function ChooseDriver({ teams, onChoose, onBack }: ChooseDriverProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [crashesEnabled, setCrashesEnabled] = useState(true);
  const selected =
    teams
      .flatMap((team) => team.drivers.map((driver) => ({ driver, team })))
      .find(({ driver }) => driver.driverId === selectedId) ?? null;

  return (
    <Screen title="Choose driver" wide headerActions={<Button onClick={onBack}>Back</Button>}>
      <div className={styles.layout}>
        <div className={styles.teams}>
          {teams.map((team) => (
            <section key={team.teamId} aria-label={team.teamName} className={styles.team}>
              <div className={styles.teamHeader}>
                <h2>
                  <CountryFlag country={TEAM_COUNTRIES[team.teamId] ?? ''} named />
                  {team.teamName}
                </h2>
                <p className={styles.quiet}>Car {rating(team.carRating)}</p>
              </div>
              {/* Each figure says its own name to screen readers, so these headings are not read. */}
              <div aria-hidden="true" className={`${styles.columns} ${styles.quiet}`}>
                <span>Driver</span>
                <span>Age</span>
                <span>Quali</span>
                <span>Race</span>
              </div>
              <ul className={styles.drivers}>
                {team.drivers.map((driver) => (
                  <li key={driver.driverId}>
                    <DriverRow
                      driver={driver}
                      selected={driver.driverId === selectedId}
                      onSelect={setSelectedId}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <DriverCard
          selected={selected}
          crashesEnabled={crashesEnabled}
          onCrashesEnabled={setCrashesEnabled}
          onStart={(driverId) => onChoose(driverId, crashesEnabled)}
        />
      </div>
    </Screen>
  );
}

/* The whole row selects the driver. It is named after them, and described by their figures. */
function DriverRow({
  driver,
  selected,
  onSelect,
}: {
  readonly driver: DriverOption;
  readonly selected: boolean;
  readonly onSelect: (driverId: string) => void;
}) {
  const figuresId = useId();
  const badgesId = useId();
  return (
    <button
      type="button"
      className={`${styles.columns} ${styles.driver}`}
      aria-label={driver.driverName}
      aria-describedby={`${badgesId} ${figuresId}`}
      aria-pressed={selected}
      onClick={() => onSelect(driver.driverId)}
    >
      <span id={badgesId}>
        <CountryFlag country={driver.nationality} named />
        {driver.driverName}
        <BadgeIcons
          real={isSeedDriver(driver.driverId)}
          rookie={driver.rookie}
          titles={0}
          defendingChampion={false}
        />
      </span>
      <span id={figuresId} className={styles.figures}>
        <Figure label="Age">{driver.age}</Figure>
        <Figure label="Quali">{rating(driver.qualifyingPace)}</Figure>
        <Figure label="Race">{rating(driver.racePace)}</Figure>
      </span>
    </button>
  );
}

function Figure({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <span>
      <span className={styles.spoken}>{label} </span>
      {children}
    </span>
  );
}
