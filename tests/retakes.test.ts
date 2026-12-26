import { describe, expect, it } from 'vitest';
import { retakesOf, type RacePass } from '../scripts/retakes';

/* A pass on `lap`, of a car `defenderAdvantageInSeconds` a lap quicker than the one passing it. */
const pass = (
  lap: number,
  attackerDriverId: string,
  defenderDriverId: string,
  defenderAdvantageInSeconds: number,
): RacePass => ({ lap, attackerDriverId, defenderDriverId, defenderAdvantageInSeconds });

describe('retakesOf', () => {
  it('counts a place the quicker car takes back in time, by how much quicker it is', () => {
    const retakes = retakesOf([pass(2, 'bob', 'ann', 0.2), pass(5, 'ann', 'bob', -0.2)]);

    expect(retakes).toMatchObject({ chances: 1, retaken: 1, unwantedSwaps: 0 });
    expect(retakes.byPaceBand[1]).toEqual({ chances: 1, retaken: 1 });
  });

  it('counts a retake that comes too late as not taken', () => {
    expect(retakesOf([pass(2, 'bob', 'ann', 0.2), pass(6, 'ann', 'bob', -0.2)])).toMatchObject({
      chances: 1,
      retaken: 0,
    });
  });

  it('finds nothing to retake when the quicker car passes', () => {
    expect(retakesOf([pass(2, 'ann', 'bob', -0.2)]).chances).toBe(0);
  });

  it('counts a slower car taking a place back, and every third pass, as unwanted', () => {
    const slowerTakesBack = [pass(2, 'ann', 'bob', -0.2), pass(3, 'bob', 'ann', 0.2)];

    expect(retakesOf(slowerTakesBack).unwantedSwaps).toBe(1);
    expect(retakesOf([...slowerTakesBack, pass(4, 'ann', 'bob', -0.2)]).unwantedSwaps).toBe(2);
  });
});
