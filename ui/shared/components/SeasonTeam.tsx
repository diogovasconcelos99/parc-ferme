import { TeamLink } from './TeamLink';

interface SeasonTeamProps {
  readonly year: number;
  readonly teamId: string;
  readonly teamName: string;
  readonly onTeam: (teamId: string) => void;
}

/** A season and the team raced for in it, such as "2027, McLaren". */
export function SeasonTeam({ year, teamId, teamName, onTeam }: SeasonTeamProps) {
  return (
    <>
      {year}, <TeamLink teamId={teamId} name={teamName} onTeam={onTeam} />
    </>
  );
}
