import { describe, expect, it } from 'vitest';
import type { Penalty, RaceResult } from '../engine/racing';
import { penaltyOutcomesOf } from '../scripts/penaltyOutcomes';

const balance = { retiringContactPenaltyInSeconds: 10 };

const penaltyFor = (driverId: string, changes: Partial<Penalty> = {}): Penalty => ({
  driverId,
  givenOnLap: 3,
  sizeInSeconds: 5,
  servedOnLap: null,
  ...changes,
});

/* A result with only what the penalty outcomes read, its classified cars given with their gaps. */
const resultWith = (
  penalties: readonly Penalty[],
  gapsInSeconds: Readonly<Record<string, number>> = { ann: 0, bob: 20, cal: 40, dee: 60 },
  safetyCars: readonly { readonly calledOnLap: number; readonly lastLap: number }[] = [],
): RaceResult =>
  ({
    classified: Object.keys(gapsInSeconds).map((driverId) => ({ driverId, teamId: driverId })),
    details: { gapsToLeaderInSeconds: Object.values(gapsInSeconds), penalties, safetyCars },
  }) as unknown as RaceResult;

describe('penaltyOutcomesOf', () => {
  it('counts nothing in a race without penalties, or without details', () => {
    const none = {
      given: 0,
      forRetiringContact: 0,
      servedRacing: 0,
      servedWithSafetyCar: 0,
      addedAtFlag: 0,
      neverCounted: 0,
      changesOrder: false,
      changesPodium: false,
      changesWinner: false,
    };

    expect(penaltyOutcomesOf(resultWith([]), balance)).toEqual(none);
    expect(penaltyOutcomesOf({ classified: [] } as unknown as RaceResult, balance)).toEqual(none);
  });

  it('puts each penalty where it ended up, and counts the bigger ones', () => {
    const penalties = [
      penaltyFor('ann', { servedOnLap: 8 }),
      penaltyFor('bob', { servedOnLap: 12, sizeInSeconds: 10 }),
      penaltyFor('cal'),
      penaltyFor('cal'),
      penaltyFor('eve', { sizeInSeconds: 10 }),
      penaltyFor('eve', { servedOnLap: 20 }),
    ];
    const safetyCars = [{ calledOnLap: 10, lastLap: 13 }];

    expect(penaltyOutcomesOf(resultWith(penalties, undefined, safetyCars), balance)).toMatchObject({
      given: 6,
      forRetiringContact: 2,
      servedRacing: 2,
      servedWithSafetyCar: 1,
      addedAtFlag: 2,
      neverCounted: 1,
    });
  });

  it('counts the lap a safety car is called on and its last one as laps with it out', () => {
    const servedOn = (servedOnLap: number) =>
      penaltyOutcomesOf(
        resultWith([penaltyFor('ann', { servedOnLap })], undefined, [
          { calledOnLap: 10, lastLap: 13 },
        ]),
        balance,
      ).servedWithSafetyCar;

    expect([9, 10, 13, 14].map(servedOn)).toEqual([0, 1, 1, 0]);
  });

  it('says how far up the result the penalties added at the flag change it', () => {
    const changesWith = (penalised: string, gapsInSeconds: Record<string, number>) => {
      const outcomes = penaltyOutcomesOf(
        resultWith([penaltyFor(penalised)], gapsInSeconds),
        balance,
      );
      return [outcomes.changesOrder, outcomes.changesPodium, outcomes.changesWinner];
    };

    /* Each penalised car crossed the line 5 s sooner than its gap says. */
    expect(changesWith('dee', { ann: 0, bob: 20, cal: 40, dee: 46 })).toEqual([
      false,
      false,
      false,
    ]);
    expect(changesWith('eve', { ann: 0, bob: 20, cal: 40, dee: 60, eve: 62 })).toEqual([
      true,
      false,
      false,
    ]);
    expect(changesWith('cal', { ann: 0, bob: 20, cal: 22, dee: 60 })).toEqual([true, true, false]);
    expect(changesWith('bob', { ann: 0, bob: 2, cal: 40, dee: 60 })).toEqual([true, true, true]);
  });

  it('adds up what one driver has not served', () => {
    const gapsInSeconds = { ann: 0, bob: 8, cal: 40 };

    expect(
      penaltyOutcomesOf(resultWith([penaltyFor('bob')], gapsInSeconds), balance).changesWinner,
    ).toBe(false);
    expect(
      penaltyOutcomesOf(resultWith([penaltyFor('bob'), penaltyFor('bob')], gapsInSeconds), balance)
        .changesWinner,
    ).toBe(true);
  });

  it('does not take a served penalty, or one of a car not classified, for a change', () => {
    const penalties = [penaltyFor('bob', { servedOnLap: 8 }), penaltyFor('eve')];

    expect(penaltyOutcomesOf(resultWith(penalties, { ann: 0, bob: 2 }), balance)).toMatchObject({
      changesOrder: false,
      neverCounted: 1,
    });
  });
});

describe('penaltyOutcomesOf with lapped cars', () => {
  it('keeps cars in order of laps, as no penalty moves a car down a lap', () => {
    const result = resultWith([penaltyFor('bob')], { ann: 0, bob: 20, cal: 0, dee: 3 });
    const details = { ...result.details, lapsDown: [0, 0, 1, 1] };

    expect(
      penaltyOutcomesOf({ ...result, details } as unknown as RaceResult, balance).changesOrder,
    ).toBe(false);
  });
});
