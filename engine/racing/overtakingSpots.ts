/**
 * Overtaking spots: where round each circuit a car can try to pass, and how good each place is for
 * it. They ship with the code and are not part of the world, so they never become part of a save,
 * and every career races the same ones.
 */
import { z } from 'zod';
import { idSchema, issueReporter } from '../shared';
import spotsData from './data/overtakingSpots.json';

/** The most spots a circuit may have: each car's draws on a lap leave room for this many. */
export const MOST_SPOTS_PER_CIRCUIT = 8;

/** The strength of the best kind of spot. */
export const STRONGEST_SPOT = 3;

const overtakingSpotSchema = z
  .strictObject({
    /** How far round the lap the spot is, from 0 at the line to 1. */
    at: z.number().gt(0).lt(1),
    /**
     * How good a place to pass it is, from 1 to `STRONGEST_SPOT`. It sets the spot's share of the
     * lap's pass chance, and how much the tow helps there.
     */
    strength: z.number().int().min(1).max(STRONGEST_SPOT),
  })
  .readonly();

export const overtakingSpotsSchema = z
  .array(
    z
      .strictObject({
        circuitId: idSchema,
        /** In the order a car reaches them. */
        spots: z.array(overtakingSpotSchema).min(1).max(MOST_SPOTS_PER_CIRCUIT).readonly(),
      })
      .readonly(),
  )
  .readonly()
  .superRefine((list, ctx) => {
    const report = issueReporter(ctx);
    const seen = new Set<string>();
    list.forEach(({ circuitId, spots }, index) => {
      if (seen.has(circuitId)) report(`${circuitId} is listed more than once`, [index]);
      seen.add(circuitId);
      if (spots.some((spot, i) => spot.at <= (spots[i - 1]?.at ?? 0))) {
        report(`${circuitId}'s spots are not in lap order`, [index]);
      }
    });
  });

export type OvertakingSpot = z.infer<typeof overtakingSpotSchema>;

/* The spots by circuit id, checked and indexed on first use. */
let spotsById: ReadonlyMap<string, readonly OvertakingSpot[]> | undefined;

/** A circuit's overtaking spots, in lap order: none for a circuit without any. */
export function overtakingSpotsOf(circuitId: string): readonly OvertakingSpot[] {
  spotsById ??= new Map(
    overtakingSpotsSchema.parse(spotsData).map((circuit) => [circuit.circuitId, circuit.spots]),
  );
  return spotsById.get(circuitId) ?? [];
}
