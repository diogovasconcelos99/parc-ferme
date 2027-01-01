import type { TyreCompound } from '../../../../engine';
import { CompoundBadge } from '../../../shared/components/CompoundBadge';
import { RainIcon } from '../../../shared/components/RainIcon';
import { TRACK_CONDITION_NAMES, type TrackCondition } from '../../../shared/trackCondition';
import styles from './WeatherStrip.module.css';
import type { WeatherStripView } from './weatherStripView';

/** The tyre that is the quickest on a wet track. On any other it depends on more than the track. */
const TYRE_FOR: Readonly<Partial<Record<TrackCondition, TyreCompound>>> = {
  wet: 'intermediate',
  'very-wet': 'wet',
};

const percentOf = (share: number) => `${share * 100}%`;

/**
 * How wet the track is now, then the whole race from left to right: when it rains, over how wet
 * that leaves the track, each wet part with the tyre for it, and a mark where the leader is. It
 * keeps one height whatever it shows.
 */
export function WeatherStrip({ weather }: { readonly weather: WeatherStripView }) {
  const { trackNow, nowShare, stretches, rain, note, description } = weather;
  const laps = stretches.reduce((total, stretch) => total + stretch.laps, 0);
  return (
    <div className={styles.strip}>
      <dl className={styles.track}>
        <dt>Track</dt>
        <dd>{TRACK_CONDITION_NAMES[trackNow]}</dd>
      </dl>
      <div className={styles.race} role="img" aria-label={description}>
        <div className={styles.rain}>
          {note !== null && <span className={styles.note}>{note}</span>}
          {rain.map(({ fromShare, toShare, label, labelGoes }) => (
            <span
              key={fromShare}
              className={`${styles.band} ${styles[labelGoes]}`}
              style={{ left: percentOf(fromShare), width: percentOf(toShare - fromShare) }}
              title={label}
            >
              <span className={styles.label}>
                <RainIcon />
                {label}
              </span>
            </span>
          ))}
        </div>
        <div className={styles.stretches}>
          {stretches.map(({ condition, laps: stretchLaps }, index) => {
            const tyre = TYRE_FOR[condition];
            return (
              <span
                key={index}
                className={styles.stretch}
                style={{ width: percentOf(stretchLaps / laps) }}
                title={TRACK_CONDITION_NAMES[condition]}
              >
                <span className={`${styles.condition} ${styles[condition]}`}>
                  <span className={styles.name}>
                    {tyre && <CompoundBadge compound={tyre} />}
                    <span className={styles.word}>{TRACK_CONDITION_NAMES[condition]}</span>
                  </span>
                </span>
              </span>
            );
          })}
        </div>
        {nowShare !== null && <span className={styles.now} style={{ left: percentOf(nowShare) }} />}
      </div>
    </div>
  );
}
