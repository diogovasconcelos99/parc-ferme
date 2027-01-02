import type { TyreCompound } from '../../../engine';
import { Button } from '../../shared/components/Button';
import { CompoundBadge } from '../../shared/components/CompoundBadge';
import { CompoundIcon } from '../../shared/components/CompoundIcon';
import panels from '../../shared/components/PlanPanels.module.css';
import { COMPOUND_NAMES } from '../../shared/compounds';
import type { WetStartView } from './raceStrategyView';
import styles from './WetStart.module.css';

/* From here on the scale's mark has its label on its other side. */
const NEAR_END_PERCENT = 85;

interface StartingTyreProps {
  readonly tyres: WetStartView['tyres'];
  readonly value: TyreCompound;
  readonly onPick: (compound: TyreCompound) => void;
  readonly onReset: () => void;
}

/** The tyre to start on when the track is wet or damp, picked from what each does on it. */
export function StartingTyre({ tyres, value, onPick, onReset }: StartingTyreProps) {
  return (
    <section className={panels.panel} aria-labelledby="starting-tyre">
      <div className={panels.panelHeader}>
        <h2 id="starting-tyre">Starting tyre</h2>
        <Button variant="action-link" onClick={onReset}>
          Reset to team plan
        </Button>
      </div>
      <p className={panels.quiet}>
        New tyre lap on the track as it is now, and its loss on every lap after
      </p>
      <div className={styles.tyres} role="group" aria-labelledby="starting-tyre">
        {tyres.map(({ compound, newTyreLap, lossPerLap, behindQuickest, isTeamsChoice }) => (
          <button
            key={compound}
            type="button"
            className={styles.tyre}
            aria-pressed={compound === value}
            onClick={() => onPick(compound)}
          >
            <span className={styles.icon} aria-hidden="true">
              <CompoundIcon compound={compound} filled={compound === value} />
            </span>
            <span>
              {COMPOUND_NAMES[compound]}
              {isTeamsChoice && <span className={styles.detail}> Team’s choice</span>}
            </span>
            <span className={styles.times}>
              <strong>{newTyreLap}</strong>
              <span className={styles.detail}> {lossPerLap}</span>
            </span>
            {behindQuickest === null ? (
              <span className={styles.quickest}>Quickest</span>
            ) : (
              <span className={styles.behind}>{behindQuickest}</span>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}

/** How wet the track is, on a scale of which tyre is the quickest for it. */
export function TrackScale({
  trackNow,
  nowPercent,
  ranges,
}: Pick<WetStartView, 'nowPercent' | 'ranges'> & { readonly trackNow: string }) {
  return (
    <section className={panels.panel} aria-labelledby="track">
      <div className={panels.panelHeader}>
        <h2 id="track">Track</h2>
        <span className={panels.quiet}>{trackNow} now</span>
      </div>
      <div className={styles.scale}>
        {ranges.map(({ label, compounds, widthPercent }) => (
          <span
            key={label}
            className={`${styles.range} ${styles[compounds[0] ?? 'soft']}`}
            style={{ width: `${widthPercent}%` }}
          >
            <span>
              {compounds.map((compound) => (
                <CompoundBadge key={compound} compound={compound} />
              ))}
            </span>
            {label}
          </span>
        ))}
        <span
          className={`${styles.now} ${nowPercent > NEAR_END_PERCENT ? styles.nearEnd : ''}`}
          style={{ left: `${nowPercent}%` }}
          aria-hidden="true"
        />
      </div>
      <p className={panels.quiet}>The quickest tyre for each track</p>
    </section>
  );
}

/** Why there are no stops to plan: the forecast is not out yet. */
export function StopsToCome() {
  return (
    <section className={panels.panel} aria-labelledby="stops">
      <div className={panels.panelHeader}>
        <h2 id="stops">Stops</h2>
      </div>
      <p className={styles.stops}>
        Your team plans the stops on lap 1, when the forecast comes in. When it wants to box for the
        weather, the race drops to 1x and you choose.
      </p>
    </section>
  );
}
