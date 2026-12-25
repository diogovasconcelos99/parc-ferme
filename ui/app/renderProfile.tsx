import type { Career } from '../../engine';
import { DriverProfile, driverProfileView } from '../features/driver-profile';
import { TeamProfile, teamProfileView } from '../features/team-profile';
import { profileKey, type Profile } from './profileStack';
import type { ViewContext } from './viewContext';

interface ProfileContext extends Pick<
  ViewContext,
  'openDriver' | 'openTeam' | 'openYearStandings'
> {
  readonly career: Career;
  /** Absent with one profile open: there is nothing to go back to. */
  readonly back?: (() => void) | undefined;
  readonly close: () => void;
}

/** The profile on top of the stack, or null for a driver or team the career does not know. */
export function renderProfile(
  top: Profile,
  { career, openDriver, openTeam, openYearStandings, back, close }: ProfileContext,
) {
  if (top.kind === 'driver') {
    const profile = driverProfileView(career, top.id);
    if (profile)
      return (
        <DriverProfile
          key={profileKey(top)}
          profile={profile}
          onTeam={openTeam}
          onDriver={openDriver}
          onYear={openYearStandings}
          onBack={back}
          onClose={close}
        />
      );
  }
  if (top.kind === 'team') {
    const profile = teamProfileView(career, top.id);
    if (profile)
      return (
        <TeamProfile
          key={profileKey(top)}
          profile={profile}
          onDriver={openDriver}
          onBack={back}
          onClose={close}
        />
      );
  }
  return null;
}
