import { Screen } from '../shared/components/Screen';
import { Button } from '../shared/components/Button';

interface BrokenSaveProps {
  /** Why the save cannot be used, for the player. */
  readonly reason: string;
  readonly onDelete: () => void;
}

export function BrokenSave({ reason, onDelete }: BrokenSaveProps) {
  return (
    <Screen
      title="Saved game unavailable"
      actions={<Button onClick={onDelete}>Delete and start over</Button>}
    >
      <p>{reason}</p>
      <p>Deleting it cannot be undone. The technical details are in the browser console.</p>
    </Screen>
  );
}
