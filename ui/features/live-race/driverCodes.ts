/**
 * The three letters each driver goes by in the timing tower, worked out from their names so that
 * careers saved before them have them too.
 */

interface NamedDriver {
  readonly driverId: string;
  readonly name: string;
}

/**
 * A code for each driver, by id: the first three letters of the surname, "LEC". Drivers who would
 * share one take their initial and two letters of the surname instead, and a number after that if
 * they still match. The order given does not change the codes.
 */
export function driverCodesOf(drivers: readonly NamedDriver[]): ReadonlyMap<string, string> {
  const named = [...drivers]
    .sort((a, b) => (a.driverId < b.driverId ? -1 : 1))
    .map(({ driverId, name }) => ({ driverId, ...nameParts(name) }));
  const sharing = new Map<string, number>();
  for (const { surname } of named) {
    const code = surname.slice(0, 3);
    sharing.set(code, (sharing.get(code) ?? 0) + 1);
  }

  const codes = new Map<string, string>();
  const taken = new Set<string>();
  for (const { driverId, initial, surname } of named) {
    const short = surname.slice(0, 3);
    const base = sharing.get(short) === 1 ? short : initial + surname.slice(0, 2);
    let code = base;
    for (let number = 2; taken.has(code); number++) code = `${base}${number}`;
    taken.add(code);
    codes.set(driverId, code);
  }
  return codes;
}

/* The surname is every word after the first, so "de Vries" is DEV. Capitals without accents. */
function nameParts(name: string): { readonly initial: string; readonly surname: string } {
  const [first = '', ...rest] = name
    .normalize('NFD')
    .replace(/\p{Mark}/gu, '')
    .toUpperCase()
    .split(/\s+/);
  return { initial: first.slice(0, 1), surname: rest.join('') || first };
}
