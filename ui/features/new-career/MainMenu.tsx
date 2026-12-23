import { Screen } from '../../shared/components/Screen';
import { Button } from '../../shared/components/Button';

interface MainMenuProps {
  readonly onNewGame: () => void;
  /** Omit when there is no saved game: the Continue button is then not offered. */
  readonly onContinue?: (() => void) | undefined;
}

export function MainMenu({ onNewGame, onContinue }: MainMenuProps) {
  return (
    <Screen
      centred
      title="Parc Fermé"
      actions={
        <>
          {onContinue && (
            <Button variant="primary" onClick={onContinue}>
              Continue
            </Button>
          )}
          <Button variant={onContinue ? 'secondary' : 'primary'} onClick={onNewGame}>
            New game
          </Button>
        </>
      }
    />
  );
}
