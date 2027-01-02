import {
  circuitOutlineOf,
  isSeasonComplete,
  nextCircuitIdOf,
  type RaceCall,
  type RestartChoice,
  type Season,
} from '../../engine';
import { Calendar, calendarView, seasonSummaryView } from '../features/calendar';
import { FreeAgents, freeAgentsView } from '../features/free-agent';
import {
  LiveRace,
  liveRaceOf,
  liveRaceView,
  pitCallView,
  planAfterCall,
  pitPlansView,
  restartMenuView,
  restartPlanOf,
  withTimingPoints,
} from '../features/live-race';
import { History, historyView, Records, recordsView } from '../features/history';
import type { TeamOption } from '../features/new-career';
import { ChooseDriver, ConfirmNewGame, MainMenu } from '../features/new-career';
import { RaceResult, raceResultView } from '../features/race-result';
import {
  checkPlan,
  RaceStrategy,
  raceStrategyView,
  upcomingRaceWeekendOf,
} from '../features/race-strategy';
import { RetiredDrivers, retiredDriversView } from '../features/retired-drivers';
import { Rookies, rookiesView } from '../features/rookies';
import { Standings, standingsView } from '../features/standings';
import { Transfers, transfersView } from '../features/transfers';
import type { GameActions } from './gameActions';
import type { Navigation } from './navigation';
import { playerSeat } from './playerSeat';
import type { ViewContext } from './viewContext';

/* The track of the season's next race, or null once every round is run. */
function nextTrackOf(season: Season) {
  const circuitId = nextCircuitIdOf(season);
  return circuitId === undefined ? null : circuitOutlineOf(circuitId).track;
}

interface ScreenContext extends ViewContext {
  readonly navigation: Navigation;
  readonly actions: GameActions;
  /** The grid a new career starts from, offered on Choose driver. */
  readonly teams: readonly TeamOption[];
  readonly onRace: (round: number) => void;
  readonly onPitCall: (call: RaceCall) => void;
  readonly onRestartRace: (stoppedAfterLap: number, choice: RestartChoice | null) => void;
}

/** The open screen, or null when the game has nothing for it to show. */
export function renderScreen({
  navigation: { screen, raceRound, livePlan, liveCalls, liveRestartChoices },
  actions,
  teams,
  onRace,
  onPitCall,
  onRestartRace,
  game,
  career,
  saving,
  viewedSeason,
  isCurrent,
  years,
  toOffers,
  show,
  pickYear,
  openYearStandings,
  openDriver,
  openTeam,
}: ScreenContext) {
  switch (screen) {
    case 'menu':
      return (
        <MainMenu
          onNewGame={show(career ? 'confirm-new-game' : 'choose-driver')}
          onContinue={career ? actions.continueCareer : undefined}
        />
      );
    case 'confirm-new-game':
      if (!career) return null;
      return (
        <ConfirmNewGame
          driverName={playerSeat(career).driverName}
          year={career.season.year}
          racesRun={career.season.results.length}
          rounds={career.season.calendar.length}
          onConfirm={show('choose-driver')}
          onCancel={show('menu')}
        />
      );
    case 'choose-driver':
      return <ChooseDriver teams={teams} onChoose={actions.choose} onBack={show('menu')} />;
    case 'calendar': {
      // Only reachable once a driver is chosen; this also narrows the type.
      if (!career || !viewedSeason) return null;
      const { canRetire, ...seat } = playerSeat(career, viewedSeason);
      return (
        <Calendar
          year={viewedSeason.year}
          years={years}
          currentYear={isCurrent}
          onYear={pickYear}
          {...seat}
          rounds={calendarView(career, viewedSeason)}
          nextRaceTrack={nextTrackOf(viewedSeason)}
          summary={isSeasonComplete(viewedSeason) ? seasonSummaryView(career, viewedSeason) : null}
          onStandings={show('standings')}
          onTeam={openTeam}
          busy={saving}
          crashesEnabled={career.crashesEnabled}
          onCrashesEnabled={actions.setCrashesEnabled}
          raceActions={{
            onNextRace: actions.nextRace,
            onSimRace: actions.simRace,
            onSimToSeasonEnd: actions.simToSeasonEnd,
          }}
          onRace={onRace}
          onDriver={openDriver}
          seasonEnd={{
            canRetire,
            onRetire: actions.retire,
            onNextSeason: actions.nextSeason,
            toOffers: isCurrent && toOffers(),
          }}
        />
      );
    }
    case 'race-strategy': {
      const upcoming = game && upcomingRaceWeekendOf(game);
      if (!career || !upcoming) return null;
      return (
        <RaceStrategy
          key={`${career.season.year}-${upcoming.round}`}
          view={raceStrategyView(career, upcoming)}
          checkPlan={(plan) => checkPlan(career, upcoming, plan)}
          busy={saving}
          onStart={actions.startRace}
          onBack={show('calendar')}
        />
      );
    }
    case 'live-race': {
      /* No race to play once the career has moved on, such as in the render the result takes over. */
      if (!game || !career || !livePlan || !upcomingRaceWeekendOf(game)) return null;
      const round = career.season.results.length + 1;
      const circuitId = nextCircuitIdOf(career.season) ?? '';
      const outline = circuitOutlineOf(circuitId);
      const timeline = withTimingPoints(
        liveRaceOf(game, livePlan, liveCalls, liveRestartChoices),
        outline.sectorEnds,
        career.world.balance,
      );
      return (
        <LiveRace
          key={`${career.season.year}-${round}`}
          timeline={timeline}
          outline={outline}
          playerDriverId={career.playerDriverId}
          wetTrack={career.world.balance.tyres.wetTrack}
          viewAt={(raceTimeInSeconds, started) =>
            liveRaceView(career, timeline, raceTimeInSeconds, started)
          }
          pitCallAt={(raceTimeInSeconds, started, callLap) =>
            pitCallView(career, timeline, { raceTimeInSeconds, started }, callLap, liveCalls)
          }
          pitPlansFor={(callSlot, situation) =>
            pitPlansView(career, timeline, callSlot, situation, (boxFor, options) =>
              planAfterCall(
                game,
                livePlan,
                liveCalls,
                liveRestartChoices,
                { ...callSlot, boxFor },
                options,
              ),
            )
          }
          onCall={onPitCall}
          restartMenuFor={(redFlag) =>
            restartMenuView(
              career,
              timeline,
              redFlag,
              restartPlanOf(game, livePlan, liveCalls, liveRestartChoices, redFlag.stoppedAfterLap),
            )
          }
          onRestart={onRestartRace}
          busy={saving}
          onFinish={() => actions.finishRace(livePlan, liveCalls, liveRestartChoices)}
        />
      );
    }
    case 'race-result': {
      const race =
        career &&
        viewedSeason &&
        raceResultView(career, raceRound ?? viewedSeason.results.length, viewedSeason);
      if (!race) return null;
      return (
        <RaceResult
          race={race}
          onCalendar={show('calendar')}
          onStandings={show('standings')}
          onDriver={openDriver}
          onTeam={openTeam}
        />
      );
    }
    case 'standings': {
      if (!career) return null;
      const { driverName, canRetire } = playerSeat(career);
      return (
        <Standings
          standings={standingsView(career, viewedSeason)}
          years={years}
          currentYear={isCurrent}
          onYear={pickYear}
          busy={saving}
          toOffers={isCurrent && toOffers()}
          onDriver={openDriver}
          onTeam={openTeam}
          onNextSeason={actions.nextSeason}
          driverName={driverName}
          canRetire={isCurrent && canRetire}
          onRetire={actions.retire}
        />
      );
    }
    case 'history':
      if (!career) return null;
      return (
        <History
          rows={historyView(career)}
          onDriver={openDriver}
          onTeam={openTeam}
          onYear={openYearStandings}
        />
      );
    case 'records':
      if (!career) return null;
      return <Records tables={recordsView(career)} onDriver={openDriver} onTeam={openTeam} />;
    case 'free-agents':
      if (!career) return null;
      return <FreeAgents view={freeAgentsView(career)} onDriver={openDriver} onTeam={openTeam} />;
    case 'retired-drivers':
      if (!career) return null;
      return (
        <RetiredDrivers rows={retiredDriversView(career)} onDriver={openDriver} onTeam={openTeam} />
      );
    case 'rookies':
      if (!career) return null;
      return <Rookies rows={rookiesView(career)} onDriver={openDriver} onTeam={openTeam} />;
    case 'transfers':
      if (!career) return null;
      return <Transfers rows={transfersView(career)} onDriver={openDriver} onTeam={openTeam} />;
  }
}
