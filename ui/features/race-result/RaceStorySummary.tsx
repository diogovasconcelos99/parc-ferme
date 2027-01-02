import { Fragment, type ReactNode } from 'react';
import { CompoundBadge } from '../../shared/components/CompoundBadge';
import type { RaceStory } from './raceStory';
import styles from './RaceStorySummary.module.css';

/** The player's race above the full result: a headline and a figure for each part of it. */
export function RaceStorySummary({ story }: { readonly story: RaceStory }) {
  const { headline, result, points, teammate, stints } = story;
  /* A set fitted in a race suspension is no pit stop. */
  const stops = stints.slice(1).filter((stint) => !stint.fittedInSuspension).length;

  return (
    <section className={styles.story} aria-label="Your race">
      <h2 className={styles.headline}>{headline}</h2>
      <dl className={styles.facts}>
        <Fact label="Result" value={result.value}>
          {result.detail}
        </Fact>
        <Fact label="Points" value={points.value}>
          {points.detail}
        </Fact>
        {teammate && (
          <Fact label="Teammate" value={teammate.value}>
            {teammate.detail}
          </Fact>
        )}
        {stints.length > 0 && (
          <Fact
            label="Your stops"
            value={stops === 0 ? 'No stops' : `${stops} ${stops === 1 ? 'stop' : 'stops'}`}
          >
            {stints.map((stint, index) => (
              <Fragment key={index}>
                {index > 0 && ' '}
                {/* A stop wraps as a whole: its lap stays with the tyre it was for. */}
                <span className={styles.leg}>
                  {index > 0 &&
                    `→ ${stint.fittedInSuspension ? 'red flag' : 'box'} on lap ${lapsIn(stints.slice(0, index))} → `}
                  <CompoundBadge compound={stint.compound} />
                </span>
              </Fragment>
            ))}
          </Fact>
        )}
      </dl>
    </section>
  );
}

/* A stop's lap is its in-lap: the last of the laps run before it. */
function lapsIn(stints: RaceStory['stints']): number {
  return stints.reduce((total, { laps }) => total + laps, 0);
}

function Fact({
  label,
  value,
  children,
}: {
  readonly label: string;
  readonly value: string;
  readonly children: ReactNode;
}) {
  return (
    <div className={styles.fact}>
      <dt>{label}</dt>
      <dd className={styles.value}>{value}</dd>
      <dd className={styles.detail}>{children}</dd>
    </div>
  );
}
