import { Screen } from '../../shared/components/Screen';
import { Button } from '../../shared/components/Button';

interface ConfirmNewGameProps {
  /** The career that would be replaced, and where it stands. */
  readonly driverName: string;
  readonly year: number;
  readonly racesRun: number;
  readonly rounds: number;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function ConfirmNewGame({
  driverName,
  year,
  racesRun,
  rounds,
  onConfirm,
  onCancel,
}: ConfirmNewGameProps) {
  return (
    <Screen
      centred
      title="Start a new game?"
      actions={
        <>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="danger" onClick={onConfirm}>
            Start new game
          </Button>
        </>
      }
    >
      <p>
        Your career as {driverName} is in progress ({year} season, {racesRun} of {rounds} races
        run). Starting a new game replaces it once you choose a driver.
      </p>
    </Screen>
  );
}
