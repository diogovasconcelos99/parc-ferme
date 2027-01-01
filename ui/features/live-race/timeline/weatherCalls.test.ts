import { describe, expect, it } from 'vitest';
import type { CarState, PlayerRace, RaceCall, RaceState, TyreCompound } from '../../../../engine';
import { car, raceRoundEast } from '../../../testing/fakeRaceState';
import { rainyRaceLaps, wetTrack } from '../../../testing/fakeWeather';
import {
  LAP_1_NEWS_IN_SECONDS,
  stopBeforeForecast,
  teamMessagesOf,
  trackReasonOf,
  weatherCallAt,
  weatherCallsOf,
  type ForecastPlan,
  type WeatherCall,
} from './weatherCalls';

const weatherCall = (changes: Partial<WeatherCall> = {}): WeatherCall => ({
  lap: 3,
  from: 'soft',
  compound: 'intermediate',
  timeInSeconds: 200,
  isAsked: true,
  ...changes,
});

describe('weatherCallsOf', () => {
  /* Ana after `lapsCompleted` laps of 100 s, her team planning to box next lap or later. */
  const raceAfter = (
    lapsCompleted: number,
    compound: TyreCompound,
    {
      stopLap = lapsCompleted + 1,
      anas = {},
      race = {},
    }: { stopLap?: number; anas?: Partial<CarState>; race?: Partial<RaceState> } = {},
  ): PlayerRace => ({
    playerDriverId: 'ana',
    playerStops: [{ lap: stopLap, compound }],
    race: {
      ...raceRoundEast(10)(lapsCompleted, [
        car('ana', 0, { raceTimeInSeconds: lapsCompleted * 100, ...anas }),
      ]),
      ...race,
    },
  });

  it('has each lap the team would box on to or from wet tyres, as the car starts it', () => {
    const onIntermediate = { stopsMade: [{ lap: 3, compound: 'intermediate' as const }] };

    expect(
      weatherCallsOf(
        [
          raceAfter(1, 'intermediate', { stopLap: 3 }),
          raceAfter(2, 'intermediate'),
          raceAfter(4, 'wet', { anas: onIntermediate }),
          raceAfter(6, 'medium', { anas: onIntermediate }),
        ],
        [],
      ),
    ).toEqual([
      weatherCall(),
      weatherCall({ lap: 5, from: 'intermediate', compound: 'wet', timeInSeconds: 400 }),
      weatherCall({ lap: 7, from: 'intermediate', compound: 'medium', timeInSeconds: 600 }),
    ]);
  });

  it('has none for a stop between dry tyres, or for a car that is out', () => {
    const races = [
      raceAfter(2, 'hard'),
      raceAfter(2, 'intermediate', { anas: { retiredOnLap: 2 } }),
    ];

    expect(weatherCallsOf(races, [])).toEqual([]);
  });

  it('has the one on lap 1 a moment into the race', () => {
    expect(weatherCallsOf([raceAfter(0, 'wet')], [])).toMatchObject([
      { lap: 1, timeInSeconds: LAP_1_NEWS_IN_SECONDS },
    ]);
  });

  it('has none for a lap a lapped car does not run', () => {
    const atFlag = raceAfter(4, 'wet');
    const finished = atFlag.race.cars.map((raceCar) => ({ ...raceCar, lapsCompleted: 2 }));
    const races = [
      raceAfter(1, 'wet'),
      raceAfter(2, 'wet'),
      { ...atFlag, playerStops: [], race: { ...atFlag.race, cars: finished } },
    ];

    expect(weatherCallsOf(races, []).map(({ lap }) => lap)).toEqual([2]);
  });

  it('does not ask about a lap the player has made the call for', () => {
    const calls: RaceCall[] = [{ lap: 3, boxFor: null, safetyCarCalledOnLap: null }];

    expect(weatherCallsOf([raceAfter(2, 'wet')], calls)).toMatchObject([{ isAsked: false }]);
    expect(weatherCallsOf([raceAfter(3, 'wet')], calls)).toMatchObject([{ isAsked: true }]);
  });

  it('does not ask again on the lap the safety car already has the player choosing for', () => {
    const safetyCar = {
      calledOnLap: 2,
      calledAtInSeconds: 190,
      lastLap: 5,
      firstPitEntryLaps: { ana: 3 },
      joinsOnLap: 4,
    };
    const askedWith = (firstPitEntryLap: number) =>
      weatherCallsOf(
        [
          raceAfter(2, 'wet', {
            race: { safetyCar: { ...safetyCar, firstPitEntryLaps: { ana: firstPitEntryLap } } },
          }),
        ],
        [],
      )[0]?.isAsked;

    expect([askedWith(3), askedWith(2)]).toEqual([false, true]);
  });
});

describe('weatherCallAt', () => {
  it('is the one for the lap, once the car has started it', () => {
    const timeline = { weatherCalls: [weatherCall()] };

    expect(weatherCallAt(timeline, 3, 200)).toEqual(weatherCall());
    expect(weatherCallAt(timeline, 3, 199.9)).toBeUndefined();
    expect(weatherCallAt(timeline, 4, 300)).toBeUndefined();
  });
});

describe('trackReasonOf', () => {
  /* Dry, then wet from lap 3, very wet on laps 5 and 6, wet again, damp from lap 9 and dry on lap 10. */
  const forecast = {
    showers: [],
    wetnessByLap: [0, 0.1, 0.3, 0.5, 0.7, 0.8, 0.6, 0.4, 0.2, 0],
  };
  const reason = (lap: number, from: TyreCompound, compound: TyreCompound) =>
    trackReasonOf(forecast, { lap, from, compound }, wetTrack);

  it('is from when the track is wet enough for the new tyres', () => {
    expect(reason(2, 'soft', 'intermediate')).toBe('Track wet from lap 3');
    expect(reason(3, 'soft', 'intermediate')).toBe('Track wet now');
    expect(reason(4, 'intermediate', 'wet')).toBe('Track very wet from lap 5');
  });

  it('says how wet it is for a tyre it is already too wet for', () => {
    expect(reason(5, 'soft', 'intermediate')).toBe('Track very wet now');
  });

  it('is from when the track is dry enough for the new tyres as it dries', () => {
    expect(reason(6, 'wet', 'intermediate')).toBe('Track only wet from lap 7');
    expect(reason(7, 'intermediate', 'medium')).toBe('Track only damp from lap 9');
    expect(reason(10, 'intermediate', 'soft')).toBe('Track dry now');
  });

  it('is null when the track never is', () => {
    expect(reason(7, 'intermediate', 'wet')).toBeNull();
  });
});

describe('teamMessagesOf', () => {
  const dryStart = [0, 0, 0.3, 0.5, 0.1];
  const messagesOf = (
    weatherCalls: readonly WeatherCall[],
    forecastPlan: ForecastPlan | null = null,
    wetnessByLap: readonly number[] = dryStart,
  ) =>
    teamMessagesOf(
      { weatherCalls, forecastPlan, raceStates: rainyRaceLaps([], wetnessByLap) },
      wetTrack,
    );
  const before = [{ lap: 4, compound: 'medium' }] as const;
  const planOf = (
    after: ForecastPlan['after'],
    planned: ForecastPlan['before'] = before,
  ): ForecastPlan => ({ onGrid: planned, before: planned, after });

  it('asks about each stop for the weather the race asks the player about', () => {
    expect(
      messagesOf([
        weatherCall(),
        weatherCall({ lap: 4, isAsked: false }),
        weatherCall({ lap: 5, from: 'intermediate', compound: 'hard', timeInSeconds: 400 }),
      ]),
    ).toEqual([
      {
        id: 'weather-call-3',
        title: 'Box for the rain?',
        message: 'Your team wants Intermediate. Track wet now.',
        lap: 3,
        timeInSeconds: 200,
      },
      {
        id: 'weather-call-5',
        title: 'Box for the dry?',
        message: 'Your team wants Hard. Track only damp now.',
        lap: 5,
        timeInSeconds: 400,
      },
    ]);
  });

  it('does not call a track still wet enough for intermediates dry', () => {
    const fromFullWets = weatherCall({ lap: 1, from: 'wet', compound: 'intermediate' });

    expect(messagesOf([fromFullWets], null, [0.8, 0.7, 0.6])).toMatchObject([
      {
        title: 'Box as it dries?',
        message: 'Your team wants Intermediate. Track only wet from lap 3.',
      },
    ]);
  });

  it('tells the plan the forecast changes on lap 1, and what it was', () => {
    const messageFor = (...plan: Parameters<typeof planOf>) =>
      messagesOf([], planOf(...plan)).map(({ title, message }) => [title, message]);

    expect(messageFor([{ lap: 3, compound: 'intermediate' }])).toEqual([
      ['New plan', 'Rain is forecast. Box on lap 3 for Intermediate, not lap 4 for Medium.'],
    ]);
    expect(messageFor([])).toEqual([
      ['New plan', 'Rain is forecast. No stops to make, not lap 4 for Medium.'],
    ]);
    expect(messageFor([...before, { lap: 5, compound: 'wet' }])).toEqual([
      [
        'New plan',
        'Rain is forecast. Box on lap 4 for Medium as planned, with new stops after it.',
      ],
    ]);
    expect(messageFor(before)).toEqual([]);
  });

  it('tells the stops planned on lap 1 of a wet start, which had none before', () => {
    const wetStart = [0.5, 0.4, 0.2, 0, 0];

    expect(messagesOf([], planOf([{ lap: 3, compound: 'soft' }], []), wetStart)).toMatchObject([
      {
        title: 'Stops planned',
        message: 'The forecast is in. Box on lap 3 for Soft.',
        lap: 1,
        timeInSeconds: LAP_1_NEWS_IN_SECONDS,
      },
    ]);
    expect(messagesOf([], planOf([], []), wetStart)).toMatchObject([
      { message: 'The forecast is in. No stops to make.' },
    ]);
  });

  it('leaves the plan out when the team already asks to box on lap 1', () => {
    const onLap1 = weatherCall({ lap: 1, compound: 'wet', timeInSeconds: LAP_1_NEWS_IN_SECONDS });

    expect(
      messagesOf([onLap1], planOf([{ lap: 1, compound: 'wet' }], []), [0.8, 0.8, 0.8]).map(
        ({ title }) => title,
      ),
    ).toEqual(['Box for the rain?']);
  });
});

describe('stopBeforeForecast', () => {
  const before = [{ lap: 25, compound: 'medium' }] as const;
  const next = { lap: 13, compound: 'intermediate' } as const;

  it('is the stop the next one takes the place of', () => {
    expect(stopBeforeForecast({ onGrid: before, before, after: [next] }, next)).toBe(
      'lap 25 for Medium',
    );
  });

  it('is null once the plan has moved on, or when the forecast changed nothing about it', () => {
    const plan = { onGrid: before, before, after: [next] };

    expect(stopBeforeForecast(plan, { lap: 15, compound: 'intermediate' })).toBeNull();
    expect(stopBeforeForecast({ ...plan, after: before }, before[0])).toBeNull();
    expect(stopBeforeForecast({ ...plan, before: [] }, next)).toBeNull();
    expect(stopBeforeForecast(null, next)).toBeNull();
  });
});
