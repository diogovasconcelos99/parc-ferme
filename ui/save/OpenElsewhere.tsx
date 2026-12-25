import { Screen } from '../shared/components/Screen';

/** Shown while another tab has the game. There is nothing to click: closing that tab is enough. */
export function OpenElsewhere() {
  return (
    <Screen centred title="Already open in another tab">
      <p>Only one tab can play at a time, so that one cannot overwrite the other's progress.</p>
      <p>Close the other tab and your game continues here.</p>
    </Screen>
  );
}
