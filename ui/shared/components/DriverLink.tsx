import { useContext } from 'react';
import { Button } from './Button';
import { CountryFlag } from './CountryFlag';
import { DriverCountryContext } from './DriverCountryContext';
import { DriverBadges } from './DriverBadges';

interface DriverLinkProps {
  readonly driverId: string;
  readonly name: string;
  readonly onDriver: (driverId: string) => void;
  /** False where the badges would only compete with the data, such as in the calendar. */
  readonly showBadges?: boolean;
  readonly showFlag?: boolean;
}

/** A driver's name that opens their profile, between their flag and badges. */
export function DriverLink({
  driverId,
  name,
  onDriver,
  showBadges = true,
  showFlag = true,
}: DriverLinkProps) {
  const country = useContext(DriverCountryContext)?.(driverId);
  return (
    <>
      {showFlag && country && <CountryFlag country={country} named />}
      <Button variant="link" onClick={() => onDriver(driverId)}>
        {name}
      </Button>
      {showBadges && <DriverBadges driverId={driverId} />}
    </>
  );
}
