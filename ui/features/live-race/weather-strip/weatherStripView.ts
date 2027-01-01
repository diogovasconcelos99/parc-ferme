/** The track and the forecast, as the strip over the pit wall shows them. */
import { wetnessOnLap } from '../../../../engine';
import { percent } from '../../../shared/format';
import {
  TRACK_CONDITION_NAMES,
  trackConditionOf,
  type TrackCondition,
  type WetTrack,
} from '../../../shared/trackCondition';
import { raceForecastOf, rainSpellsOf, rainyLapsOf, type RainSpell } from '../timeline/rain';
import type { RaceTimeline } from '../timeline/raceTimeline';

/** Laps in a row with the track in one condition. */
interface TrackStretch {
  readonly condition: TrackCondition;
  readonly laps: number;
}

/** Rain on the strip, from one share of the race to another. */
interface RainBand {
  readonly fromShare: number;
  readonly toShare: number;
  /** "Rain, laps 18 to 30, 85% strength". */
  readonly label: string;
  /** Where the label has room: nowhere for a short shower close to others. */
  readonly labelGoes: 'inside' | 'after' | 'before' | 'nowhere';
}

export interface WeatherStripView {
  /** The track on the lap the leader is on. */
  readonly trackNow: TrackCondition;
  /** How far through the race the leader is, from 0 to 1, in the middle of their lap. Null on the grid. */
  readonly nowShare: number | null;
  /** The whole race, in order. Empty on the grid, as the forecast only comes on lap 1. */
  readonly stretches: readonly TrackStretch[];
  readonly rain: readonly RainBand[];
  /** What there is to say where no rain is shown. */
  readonly note: string | null;
  /** All of it in words: "Forecast: rain, laps 18 to 30, 85% strength. Track: dry to lap 18." */
  readonly description: string;
}

/** The least of the strip a label needs. */
const LABEL_SHARE = 0.2;

/**
 * The strip with the leader on `lap`, 0 on the grid, and the race `finished` or not. The forecast
 * is out from lap 1: until then it only has how wet the track is.
 */
export function weatherStripView(
  timeline: RaceTimeline,
  { lap, finished }: { readonly lap: number; readonly finished: boolean },
  wetTrack: WetTrack,
): WeatherStripView {
  const { laps } = timeline;
  const forecast = raceForecastOf(timeline);
  const conditionOn = (onLap: number) => trackConditionOf(wetnessOnLap(forecast, onLap), wetTrack);
  if (lap === 0) {
    const note = 'The forecast comes on lap 1';
    return {
      trackNow: conditionOn(1),
      nowShare: null,
      stretches: [],
      rain: [],
      note,
      description: `${note}.`,
    };
  }

  const stretches: TrackStretch[] = [];
  for (let onLap = 1; onLap <= laps; onLap++) {
    const condition = conditionOn(onLap);
    const last = stretches.at(-1);
    if (last?.condition === condition) {
      stretches[stretches.length - 1] = { condition, laps: last.laps + 1 };
    } else {
      stretches.push({ condition, laps: 1 });
    }
  }
  const spells = rainSpellsOf(forecast, laps);
  /* How much of the strip, from the start, rain and its labels have taken. */
  let takenShare = 0;
  const rain = spells.map((spell, index): RainBand => {
    const fromShare = spell.startsAtLap / laps;
    const toShare = spell.endsAtLap / laps;
    const nextShare = (spells[index + 1]?.startsAtLap ?? laps) / laps;
    const labelGoes =
      toShare - fromShare >= LABEL_SHARE
        ? 'inside'
        : nextShare - toShare >= LABEL_SHARE
          ? 'after'
          : fromShare - takenShare >= LABEL_SHARE
            ? 'before'
            : 'nowhere';
    takenShare = labelGoes === 'after' ? toShare + LABEL_SHARE : toShare;
    return { fromShare, toShare, label: rainLabelOf(spell, laps), labelGoes };
  });
  const isDryThroughout = stretches.every(({ condition }) => condition === 'dry');
  const note =
    rain.length > 0 ? null : isDryThroughout ? 'No rain forecast' : 'No more rain forecast';
  return {
    trackNow: conditionOn(lap),
    nowShare: finished ? 1 : (lap - 0.5) / laps,
    stretches,
    rain,
    note,
    description: `${note ?? `Forecast: ${rain.map(({ label }) => lowerFirst(label)).join('; ')}`}. Track: ${trackInWords(stretches)}.`,
  };
}

function rainLabelOf(spell: RainSpell, laps: number): string {
  return `${rainyLapsInWords(spell, laps)}, ${percent(spell.strength)} strength`;
}

function rainyLapsInWords(spell: RainSpell, laps: number): string {
  const { first, last } = rainyLapsOf(spell);
  const isFromStart = spell.startsAtLap === 0;
  const isToFlag = spell.endsAtLap === laps;
  if (isFromStart && isToFlag) return 'Rain all race';
  if (isFromStart) return `Rain until lap ${last}`;
  if (isToFlag) return `Rain from lap ${first}`;
  return first === last ? `Rain, lap ${first}` : `Rain, laps ${first} to ${last}`;
}

/* "dry to lap 18, wet to lap 58". */
function trackInWords(stretches: readonly TrackStretch[]): string {
  let lastLap = 0;
  return stretches
    .map(({ condition, laps }) => {
      lastLap += laps;
      return `${TRACK_CONDITION_NAMES[condition].toLowerCase()} to lap ${lastLap}`;
    })
    .join(', ');
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
