import { describe, expect, it } from 'vitest';
import type { RaceState } from '../engine/racing';
import { contactsOf, retakesOf, type RacePass } from '../scripts/retakes';

/* A pass on `lap`, of a car `defenderAdvantageInSeconds` a lap quicker than the one passing it. */
const pass = (
  lap: number,
  attackerDriverId: string,
  defenderDriverId: string,
  defenderAdvantageInSeconds: number,
): RacePass => ({ lap, attackerDriverId, defenderDriverId, defenderAdvantageInSeconds });

describe('retakesOf', () => {
  it('counts a place the quicker car takes back in time, by how much quicker it is', () => {
    const retakes = retakesOf([pass(2, 'bob', 'ann', 0.2), pass(5, 'ann', 'bob', -0.2)], []);

    expect(retakes).toMatchObject({ chances: 1, retaken: 1, unwantedSwaps: 0 });
    expect(retakes.byPaceBand[1]).toEqual({ chances: 1, retaken: 1 });
  });

  it('counts a retake that comes too late as not taken', () => {
    expect(retakesOf([pass(2, 'bob', 'ann', 0.2), pass(6, 'ann', 'bob', -0.2)], [])).toMatchObject({
      chances: 1,
      retaken: 0,
    });
  });

  it('finds nothing to retake when the quicker car passes', () => {
    expect(retakesOf([pass(2, 'ann', 'bob', -0.2)], []).chances).toBe(0);
  });

  it('counts a slower car taking a place back, and every third pass, as unwanted', () => {
    const slowerTakesBack = [pass(2, 'ann', 'bob', -0.2), pass(3, 'bob', 'ann', 0.2)];

    expect(retakesOf(slowerTakesBack, []).unwantedSwaps).toBe(1);
    expect(retakesOf([...slowerTakesBack, pass(4, 'ann', 'bob', -0.2)], []).unwantedSwaps).toBe(2);
  });

  it('leaves out a place not taken back when contact harmed either car in time', () => {
    const passes = [pass(2, 'bob', 'ann', 0.2)];

    for (const harmed of ['ann', 'bob']) {
      expect(retakesOf(passes, [{ lap: 5, harmedDriverIds: [harmed] }]).chances).toBe(0);
    }
  });

  it('keeps a place not taken back when the contact was late or harmed neither car', () => {
    const passes = [pass(2, 'bob', 'ann', 0.2)];
    const contacts = [
      { lap: 6, harmedDriverIds: ['ann'] },
      { lap: 3, harmedDriverIds: ['cal'] },
    ];

    expect(retakesOf(passes, contacts)).toMatchObject({ chances: 1, retaken: 0 });
  });

  it('keeps a place taken back before contact', () => {
    const passes = [pass(2, 'bob', 'ann', 0.2), pass(3, 'ann', 'bob', -0.2)];

    expect(retakesOf(passes, [{ lap: 4, harmedDriverIds: ['ann'] }])).toMatchObject({
      chances: 1,
      retaken: 1,
    });
  });
});

describe('contactsOf', () => {
  it('lists the cars each contact retired, cost time or damaged, with its lap', () => {
    const lap = {
      lapsCompleted: 3,
      lastLapIncidents: [
        {
          at: 0.5,
          cars: [
            { driverId: 'ann', retired: true, lostTimeInSeconds: 0 },
            { driverId: 'bob', retired: false, lostTimeInSeconds: 0 },
          ],
        },
        {
          at: 0.8,
          cars: [
            { driverId: 'cal', retired: false, lostTimeInSeconds: 6 },
            { driverId: 'dee', retired: false, lostTimeInSeconds: 9 },
          ],
        },
        {
          at: 0.9,
          cars: [
            { driverId: 'eve', retired: true, lostTimeInSeconds: 0 },
            { driverId: 'fay', retired: false, lostTimeInSeconds: 0, damage: {} },
          ],
        },
      ],
    } as unknown as RaceState;

    expect(contactsOf([lap])).toEqual([
      { lap: 3, harmedDriverIds: ['ann'] },
      { lap: 3, harmedDriverIds: ['cal', 'dee'] },
      { lap: 3, harmedDriverIds: ['eve', 'fay'] },
    ]);
  });
});
