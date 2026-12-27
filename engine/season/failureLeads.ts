import type { Season } from './schema';

/**
 * By driver id, how many more mechanical failures each of the season's drivers has had than their
 * teammate, over the last `seasonCount` seasons, this one included. Only seasons the two spent
 * together at the team they are at now count, so a new pairing starts level. Crashes, driver errors
 * and failures to set a qualifying time are not mechanical failures in a race.
 */
export function failureLeadsOf(
  pastSeasons: readonly Season[],
  season: Season,
  seasonCount: number,
): Record<string, number> {
  const countedSeasons = [...pastSeasons, season].slice(-seasonCount).map((counted) => ({
    teamByDriver: new Map(counted.entries.map((entry) => [entry.driverId, entry.teamId])),
    failuresByDriver: mechanicalFailuresOf(counted),
  }));
  const leads: Record<string, number> = {};
  for (const { driverId, teamId } of season.entries) {
    const teammate = season.entries.find(
      (entry) => entry.teamId === teamId && entry.driverId !== driverId,
    );
    if (!teammate) continue;
    let lead = 0;
    for (const { teamByDriver, failuresByDriver } of countedSeasons) {
      const wereTeammates =
        teamByDriver.get(driverId) === teamId && teamByDriver.get(teammate.driverId) === teamId;
      if (!wereTeammates) continue;
      lead +=
        (failuresByDriver.get(driverId) ?? 0) - (failuresByDriver.get(teammate.driverId) ?? 0);
    }
    leads[driverId] = lead;
  }
  return leads;
}

/* How many races each driver broke down in during a season. */
function mechanicalFailuresOf({ results }: Season): Map<string, number> {
  const failures = new Map<string, number>();
  for (const { retired, details } of results) {
    retired.forEach(({ driverId }, index) => {
      /* A result with no causes recorded had mechanical failures only. */
      if ((details?.retirementCauses?.[index] ?? 'mechanical') !== 'mechanical') return;
      failures.set(driverId, (failures.get(driverId) ?? 0) + 1);
    });
  }
  return failures;
}
