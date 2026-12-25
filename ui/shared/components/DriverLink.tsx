import { Button } from './Button';
import { DriverBadges } from './DriverBadges';

interface DriverLinkProps {
  readonly driverId: string;
  readonly name: string;
  readonly onDriver: (driverId: string) => void;
}

/** A driver's name that opens their profile, followed by their badges. */
export function DriverLink({ driverId, name, onDriver }: DriverLinkProps) {
  return (
    <>
      <Button variant="link" onClick={() => onDriver(driverId)}>
        {name}
      </Button>
      <DriverBadges driverId={driverId} />
    </>
  );
}
