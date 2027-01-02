/**
 * Strategy codes: a strategy written short, as race results keep it (see `strategyCodeSchema`). The
 * starting compound's letter, then each stop as its in-lap and the new compound's letter: "M27H" is
 * medium, then hard from lap 28. In "M27RH" the car changed tyres with the race suspended.
 */
import { type MadeStop, strategyCodeSchema, type Strategy, type TyreCompound } from '../schema';

/** A strategy as it was raced: a stop may be a change of tyres while the race was suspended. */
export interface RacedStrategy extends Strategy {
  readonly stops: readonly MadeStop[];
}

const COMPOUND_LETTERS: Readonly<Record<TyreCompound, string>> = {
  soft: 'S',
  medium: 'M',
  hard: 'H',
  intermediate: 'I',
  wet: 'W',
};

const COMPOUNDS_BY_LETTER: Readonly<Record<string, TyreCompound>> = {
  S: 'soft',
  M: 'medium',
  H: 'hard',
  I: 'intermediate',
  W: 'wet',
};

/* One stop in a code: its in-lap, the mark of a suspension, if any, then its compound's letter. */
const STOP_IN_CODE = /(\d+)(R?)([SMHIW])/g;

/** A strategy as its code: "M27H" for a medium start and a stop for hards at the end of lap 27. */
export function strategyCode({ startingCompound, stops }: RacedStrategy): string {
  return (
    COMPOUND_LETTERS[startingCompound] +
    stops
      .map(
        ({ lap, compound, duringSuspension }) =>
          `${lap}${duringSuspension ? 'R' : ''}${COMPOUND_LETTERS[compound]}`,
      )
      .join('')
  );
}

/** The strategy a code was written from. Throws for a string that is not a strategy code. */
export function strategyOfCode(code: string): RacedStrategy {
  if (!strategyCodeSchema.safeParse(code).success) {
    throw new RangeError(`"${code}" is not a strategy code`);
  }
  return {
    startingCompound: compoundOfLetter(code.charAt(0)),
    stops: [...code.matchAll(STOP_IN_CODE)].map(([, lap, suspension, letter]) => ({
      lap: Number(lap),
      compound: compoundOfLetter(letter ?? ''),
      ...(suspension ? { duringSuspension: true as const } : {}),
    })),
  };
}

function compoundOfLetter(letter: string): TyreCompound {
  const compound = COMPOUNDS_BY_LETTER[letter];
  if (!compound) throw new RangeError(`"${letter}" is not a compound's letter`);
  return compound;
}
