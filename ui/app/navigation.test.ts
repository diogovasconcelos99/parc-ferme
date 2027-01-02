import { describe, expect, it } from 'vitest';
import type { Strategy } from '../../engine';
import { navigate, START, type Navigation, type NavigationAction, hasSidebar } from './navigation';
import type { Profile } from './profileStack';

const ana: Profile = { kind: 'driver', id: 'ana' };
const alpha: Profile = { kind: 'team', id: 'alpha' };

/** The navigation after these actions, from the start or from `state`. */
const after = (actions: readonly NavigationAction[], state: Navigation = START) =>
  actions.reduce(navigate, state);

describe('navigate', () => {
  it('starts on the main menu, showing the current season and the latest race', () => {
    expect(START).toEqual({
      screen: 'menu',
      profiles: [],
      viewedYear: null,
      offersOpen: false,
      raceRound: null,
      livePlan: null,
      liveCalls: [],
      liveRestartChoices: [],
    });
  });

  describe('screens', () => {
    it('opens a screen, closing every profile but keeping the season on view', () => {
      const state = after([
        { kind: 'pick-year', year: 2026, currentYear: 2028 },
        { kind: 'open-profile', profile: ana },
        { kind: 'show', screen: 'history' },
      ]);

      expect(state).toMatchObject({ screen: 'history', profiles: [], viewedYear: 2026 });
    });

    it('returns to the current season after playing, closing every profile', () => {
      const state = after([
        { kind: 'pick-year', year: 2026, currentYear: 2028 },
        { kind: 'open-profile', profile: ana },
        { kind: 'play', screen: 'standings' },
      ]);

      expect(state).toMatchObject({ screen: 'standings', profiles: [], viewedYear: null });
    });
  });

  describe('races', () => {
    it('shows the race just run in the current season, not a round picked before', () => {
      const state = after([
        { kind: 'pick-year', year: 2026, currentYear: 2028 },
        { kind: 'open-race', round: 2 },
        { kind: 'race-run' },
      ]);

      expect(state).toMatchObject({ screen: 'race-result', viewedYear: null, raceRound: null });
    });

    it('plays the race on Live race with the plan from Start race, closing every profile', () => {
      const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 20, compound: 'hard' }] };
      const state = after([
        { kind: 'show', screen: 'race-strategy' },
        { kind: 'open-profile', profile: ana },
        { kind: 'start-race', plan },
      ]);

      expect(state).toMatchObject({ screen: 'live-race', profiles: [], livePlan: plan });
    });

    it('lets go of the plan and the calls once the race is run', () => {
      const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 20, compound: 'hard' }] };
      const state = after([
        { kind: 'start-race', plan },
        { kind: 'pit-call', call: { lap: 16, boxFor: 'hard', safetyCarCalledOnLap: null } },
        { kind: 'race-run' },
      ]);

      expect(state).toMatchObject({ screen: 'race-result', livePlan: null, liveCalls: [] });
    });

    it('keeps one pit call per lap in lap order, the latest for a lap in place of the one before', () => {
      const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 20, compound: 'hard' }] };
      const playing = after([
        { kind: 'start-race', plan },
        { kind: 'pit-call', call: { lap: 20, boxFor: null, safetyCarCalledOnLap: null } },
        { kind: 'pit-call', call: { lap: 16, boxFor: 'medium', safetyCarCalledOnLap: null } },
        { kind: 'pit-call', call: { lap: 20, boxFor: 'hard', safetyCarCalledOnLap: null } },
      ]);

      expect(playing.liveCalls).toEqual([
        { lap: 16, boxFor: 'medium', safetyCarCalledOnLap: null },
        { lap: 20, boxFor: 'hard', safetyCarCalledOnLap: null },
      ]);
      expect(after([{ kind: 'start-race', plan }], playing).liveCalls).toEqual([]);
    });

    it('keeps a call about the safety car beside the usual one made for the lap before it', () => {
      const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 20, compound: 'hard' }] };
      const usual = { lap: 16, boxFor: 'medium', safetyCarCalledOnLap: null } as const;
      const aboutSafetyCar = { lap: 16, boxFor: null, safetyCarCalledOnLap: 16 } as const;

      expect(
        after([
          { kind: 'start-race', plan },
          { kind: 'pit-call', call: usual },
          { kind: 'pit-call', call: aboutSafetyCar },
        ]).liveCalls,
      ).toEqual([usual, aboutSafetyCar]);
    });

    it('starts the race again on a restart choice, without the calls for laps after the red flag', () => {
      const plan: Strategy = { startingCompound: 'soft', stops: [{ lap: 20, compound: 'hard' }] };
      const callOn = (lap: number) => ({ lap, boxFor: null, safetyCarCalledOnLap: null });
      const choice = { calledOnLap: 16, stoppedAfterLap: 17, plan: { ...plan, stops: [] } };
      const restarted = after([
        { kind: 'start-race', plan },
        { kind: 'pit-call', call: callOn(16) },
        { kind: 'pit-call', call: callOn(18) },
        { kind: 'restart-race', stoppedAfterLap: 17, choice },
      ]);

      expect(restarted).toMatchObject({
        screen: 'live-race',
        liveCalls: [callOn(16)],
        liveRestartChoices: [choice],
      });
      /* With no choice, the team's plan: what was chosen before stays. */
      const again = after([{ kind: 'restart-race', stoppedAfterLap: 30, choice: null }], restarted);
      expect(again.liveRestartChoices).toEqual([choice]);
      expect(after([{ kind: 'race-run' }], again).liveRestartChoices).toEqual([]);
    });

    it('opens a round of the season on view', () => {
      const state = after([
        { kind: 'pick-year', year: 2026, currentYear: 2028 },
        { kind: 'open-race', round: 3 },
      ]);

      expect(state).toMatchObject({ screen: 'race-result', viewedYear: 2026, raceRound: 3 });
    });
  });

  describe('seasons', () => {
    it('views a past season, and the current one as null so it follows the career', () => {
      expect(after([{ kind: 'pick-year', year: 2026, currentYear: 2028 }]).viewedYear).toBe(2026);
      expect(after([{ kind: 'pick-year', year: 2028, currentYear: 2028 }]).viewedYear).toBeNull();
    });

    it('treats any year as past without a career', () => {
      expect(after([{ kind: 'pick-year', year: 2026, currentYear: undefined }]).viewedYear).toBe(
        2026,
      );
    });

    it("opens a season's standings from inside a profile, closing the profiles", () => {
      const state = after([
        { kind: 'show', screen: 'history' },
        { kind: 'open-profile', profile: ana },
        { kind: 'open-year-standings', year: 2027, currentYear: 2028 },
      ]);

      expect(state).toMatchObject({ screen: 'standings', profiles: [], viewedYear: 2027 });
    });
  });

  describe('profiles', () => {
    it('stacks profiles over the screen, as openProfile does', () => {
      const state = after([
        { kind: 'show', screen: 'calendar' },
        { kind: 'open-profile', profile: ana },
        { kind: 'open-profile', profile: alpha },
        { kind: 'open-profile', profile: ana },
      ]);

      expect(state).toMatchObject({ screen: 'calendar', profiles: [ana] });
    });

    it('closes the top profile on back, and all of them on close', () => {
      const opened = after([
        { kind: 'open-profile', profile: ana },
        { kind: 'open-profile', profile: alpha },
      ]);

      expect(navigate(opened, { kind: 'back' }).profiles).toEqual([ana]);
      expect(navigate(opened, { kind: 'close-profiles' }).profiles).toEqual([]);
      expect(navigate(START, { kind: 'back' }).profiles).toEqual([]);
    });
  });

  describe('offers', () => {
    const fromStandings: NavigationAction[] = [
      { kind: 'show', screen: 'standings' },
      { kind: 'open-offers' },
    ];

    it('opens and closes the offers without leaving the screen', () => {
      const open = after(fromStandings);

      expect(open).toMatchObject({ screen: 'standings', offersOpen: true });
      expect(navigate(open, { kind: 'close-offers' })).toMatchObject({
        screen: 'standings',
        offersOpen: false,
      });
    });

    it('keeps the offers open while a profile from them is shown', () => {
      const back = after([
        ...fromStandings,
        { kind: 'open-profile', profile: alpha },
        { kind: 'back' },
      ]);

      expect(back).toMatchObject({ offersOpen: true, profiles: [] });
    });

    it('closes the offers on going to another screen or playing the game', () => {
      expect(after([...fromStandings, { kind: 'show', screen: 'records' }]).offersOpen).toBe(false);
      expect(after([...fromStandings, { kind: 'play', screen: 'calendar' }]).offersOpen).toBe(
        false,
      );
    });
  });

  it('never changes the state it is given', () => {
    const state = after([{ kind: 'open-profile', profile: ana }]);
    const copy = structuredClone(state);

    navigate(state, { kind: 'show', screen: 'records' });
    navigate(state, { kind: 'back' });

    expect(state).toEqual(copy);
  });
});

describe('hasSidebar', () => {
  it('shows the sidebar between races', () => {
    for (const screen of [
      'calendar',
      'race-result',
      'standings',
      'history',
      'records',
      'free-agents',
      'retired-drivers',
      'rookies',
      'transfers',
    ] as const) {
      expect(hasSidebar(screen)).toBe(true);
    }
  });

  it('hides it on the steps the player finishes or cancels first', () => {
    for (const screen of [
      'menu',
      'confirm-new-game',
      'choose-driver',
      'race-strategy',
      'live-race',
    ] as const) {
      expect(hasSidebar(screen)).toBe(false);
    }
  });
});
