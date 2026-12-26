/**
 * Each team's colours, after its livery. Kept in the interface and matched by team id, so that
 * careers saved before them have them too.
 */
export interface TeamColours {
  /** The main colour. */
  readonly fill: string;
  /** The second colour, round the edge. */
  readonly edge: string;
  /** The colour of a number written on `fill`. */
  readonly number: string;
  /** Set for a livery split down the middle: the colour of the left half, `fill` the right. */
  readonly leftHalf?: string;
  /** For the one-colour bar, where `fill` is too dark or too like another team's on its own. */
  readonly bar?: string;
}

const TEAM_COLOURS: Readonly<Record<string, TeamColours>> = {
  mercedes: { fill: '#00a19c', edge: '#c6cbd0', number: '#ffffff' },
  ferrari: { fill: '#dc0000', edge: '#ffffff', number: '#ffffff' },
  'red-bull': { fill: '#14225a', edge: '#e10600', number: '#ffffff', bar: '#2d41a8' },
  mclaren: { fill: '#ff8000', edge: '#3a3a3c', number: '#111111' },
  'racing-bulls': { fill: '#f4f5f7', edge: '#1f4bd8', number: '#14225a', bar: '#6692ff' },
  alpine: { fill: '#0067b1', edge: '#ff87bc', number: '#ffffff' },
  audi: { fill: '#b4b7b9', edge: '#f2320c', number: '#111111' },
  haas: { fill: '#f2f2f2', edge: '#6b6e73', number: '#111111' },
  williams: { fill: '#1464f4', edge: '#ffffff', number: '#ffffff' },
  'aston-martin': { fill: '#00594f', edge: '#cedc00', number: '#ffffff' },
  cadillac: { fill: '#f2f2f2', edge: '#9a9da1', number: '#ffffff', leftHalf: '#111111' },
};

/* For a team with no colours of its own. */
const NEUTRAL_COLOURS: TeamColours = { fill: '#282828', edge: '#ededed', number: '#ededed' };

export function teamColoursOf(teamId: string): TeamColours {
  return TEAM_COLOURS[teamId] ?? NEUTRAL_COLOURS;
}
