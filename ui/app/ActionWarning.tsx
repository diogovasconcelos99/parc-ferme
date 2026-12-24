import { Button } from '../shared/components/Button';
import { WarningBanner } from '../shared/components/WarningBanner';

/** Shown when the game refused what the player asked for, which only a bug can cause. */
export function ActionWarning({ onDismiss }: { readonly onDismiss: () => void }) {
  return (
    <WarningBanner>
      That did not work, so nothing changed. Try again, or reload the page.
      <Button onClick={onDismiss}>Dismiss</Button>
    </WarningBanner>
  );
}
