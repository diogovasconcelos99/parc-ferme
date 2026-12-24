import { WarningBanner } from '../shared/components/WarningBanner';

export function SaveWarning() {
  return (
    <WarningBanner>
      Your progress is not being saved: the browser refused to store it. You can keep playing.
    </WarningBanner>
  );
}
