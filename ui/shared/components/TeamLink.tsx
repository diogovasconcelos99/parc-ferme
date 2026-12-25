import { TEAM_COUNTRIES } from '../countries';
import { Button } from './Button';
import { CountryFlag } from './CountryFlag';

interface TeamLinkProps {
  readonly teamId: string;
  readonly name: string;
  readonly onTeam: (teamId: string) => void;
  /** True where the team is what is listed, not a detail of a driver. */
  readonly showFlag?: boolean;
}

/** A team's name that opens its profile, led by its flag if asked for. */
export function TeamLink({ teamId, name, onTeam, showFlag = false }: TeamLinkProps) {
  return (
    <>
      {showFlag && <CountryFlag country={TEAM_COUNTRIES[teamId] ?? ''} named />}
      <Button variant="link" onClick={() => onTeam(teamId)}>
        {name}
      </Button>
    </>
  );
}
