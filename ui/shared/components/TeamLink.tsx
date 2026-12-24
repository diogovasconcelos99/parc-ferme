import { Button } from './Button';

interface TeamLinkProps {
  readonly teamId: string;
  readonly name: string;
  readonly onTeam: (teamId: string) => void;
}

/** A team's name that opens its profile. */
export function TeamLink({ teamId, name, onTeam }: TeamLinkProps) {
  return (
    <Button variant="link" onClick={() => onTeam(teamId)}>
      {name}
    </Button>
  );
}
