import { Button } from './Button';
import { DriverBadges } from './DriverBadges';

interface DriverLinkProps {
  readonly driverId: string;
  readonly name: string;
  readonly onDriver: (driverId: string) => void;
  /** False where the badges would only compete with the data, such as in the calendar. */
  readonly showBadges?: boolean;
}

/** A driver's name that opens their profile, followed by their badges. */
export function DriverLink({ driverId, name, onDriver, showBadges = true }: DriverLinkProps) {
  return (
    <>
      <Button variant="link" onClick={() => onDriver(driverId)}>
        {name}
      </Button>
      {showBadges && <DriverBadges driverId={driverId} />}
    </>
  );
}
