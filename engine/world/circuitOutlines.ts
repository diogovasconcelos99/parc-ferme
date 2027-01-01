/**
 * Circuit outlines: a simplified top-down drawing of each circuit, for the live race view. They are
 * for the screen only: no race depends on them, and they are kept out of the world, so they never
 * become part of a save.
 */
import { z } from 'zod';
import { idSchema, issueReporter } from '../shared';
import outlines from '../data/circuitOutlines.json';

/**
 * The size of the square grid outlines are drawn on: coordinates run from 0 to it, x to the right
 * and y down, as on screen. Each outline fills the grid along its longer side.
 */
export const OUTLINE_GRID_SIZE = 1000;

const coordinate = z.number().int().min(0).max(OUTLINE_GRID_SIZE);

/** A point on the grid, as [x, y]. */
const outlinePointSchema = z.tuple([coordinate, coordinate]).readonly();

export const circuitOutlineSchema = z
  .strictObject({
    circuitId: idSchema,
    /**
     * The track in racing order, from the start/finish line: a closed loop, whose last point joins
     * back to the first.
     */
    track: z.array(outlinePointSchema).min(3).readonly(),
    /** The pit lane, alongside the track, from where it leaves the track to where it rejoins. */
    pitLane: z.array(outlinePointSchema).min(2).readonly(),
    /** When sector 1 and sector 2 end, as shares of a clean lap's time from 0 to 1. */
    sectorEnds: z
      .tuple([z.number().gt(0).lt(1), z.number().gt(0).lt(1)])
      .refine(([first, second]) => first < second, 'Sector 1 must end before sector 2')
      .readonly(),
  })
  .readonly();

/** Every circuit's outline, one per circuit. */
export const circuitOutlinesSchema = z
  .array(circuitOutlineSchema)
  .readonly()
  .superRefine((list, ctx) => {
    const report = issueReporter(ctx);
    const seen = new Set<string>();
    list.forEach(({ circuitId }, index) => {
      if (seen.has(circuitId)) report(`${circuitId} has more than one outline`, [index]);
      seen.add(circuitId);
    });
  });

export type OutlinePoint = z.infer<typeof outlinePointSchema>;
export type CircuitOutline = z.infer<typeof circuitOutlineSchema>;

/* The outlines by circuit id, checked and indexed on first use. */
let outlinesById: ReadonlyMap<string, CircuitOutline> | undefined;

/**
 * The outline of a circuit, by its id. Throws when the circuit has none, or when the outline data
 * is invalid.
 */
export function circuitOutlineOf(circuitId: string): CircuitOutline {
  outlinesById ??= new Map(
    circuitOutlinesSchema.parse(outlines).map((outline) => [outline.circuitId, outline]),
  );
  const outline = outlinesById.get(circuitId);
  if (!outline) throw new RangeError(`${circuitId} has no outline`);
  return outline;
}
