import { Screen } from '../../shared/components/Screen';
import { rating } from '../../shared/format';
import styles from './ChooseDriver.module.css';
import type { TeamOption } from './driverOptions';
import { Button } from '../../shared/components/Button';

interface ChooseDriverProps {
  readonly teams: readonly TeamOption[];
  readonly onChoose: (driverId: string) => void;
  readonly onBack: () => void;
}

export function ChooseDriver({ teams, onChoose, onBack }: ChooseDriverProps) {
  return (
    <Screen title="Choose driver" actions={<Button onClick={onBack}>Back</Button>}>
      {teams.map((team) => (
        <section key={team.teamId} className={styles.team}>
          <h2>{team.teamName}</h2>
          <p>Car rating {rating(team.carRating)}</p>
          <ul className={styles.drivers}>
            {team.drivers.map((driver) => (
              <li key={driver.driverId}>
                <Button onClick={() => onChoose(driver.driverId)}>{driver.driverName}</Button>
                <span>Age {driver.age}</span>
                <span>Quali {rating(driver.qualifyingPace)}</span>
                <span>Race {rating(driver.racePace)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Screen>
  );
}
