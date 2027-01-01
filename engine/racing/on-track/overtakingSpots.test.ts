import { describe, expect, it } from 'vitest';
import { overtakingSpotsOf, overtakingSpotsSchema, pitEntryAtOf } from './overtakingSpots';

describe('overtakingSpotsOf', () => {
  it('has none for a circuit it does not know', () => {
    expect(overtakingSpotsOf('test-ring')).toEqual([]);
  });
});

describe('pitEntryAtOf', () => {
  it('is after the last spot, and at the line for a circuit it does not know', () => {
    expect(pitEntryAtOf('albert-park')).toBeGreaterThan(
      overtakingSpotsOf('albert-park').at(-1)?.at ?? 1,
    );
    expect(pitEntryAtOf('test-ring')).toBe(1);
  });
});

describe('overtakingSpotsSchema', () => {
  const circuit = (...at: number[]) => ({
    circuitId: 'test-ring',
    pitEntryAt: 0.9,
    spots: at.map((share) => ({ at: share, strength: 2 })),
  });

  it('accepts spots in lap order', () => {
    expect(overtakingSpotsSchema.safeParse([circuit(0.2, 0.6)]).success).toBe(true);
  });

  it('refuses spots out of lap order, and a circuit listed twice', () => {
    expect(overtakingSpotsSchema.safeParse([circuit(0.6, 0.2)]).success).toBe(false);
    expect(overtakingSpotsSchema.safeParse([circuit(0.2), circuit(0.3)]).success).toBe(false);
  });

  it('refuses a spot past the pit entry', () => {
    expect(overtakingSpotsSchema.safeParse([circuit(0.2, 0.95)]).success).toBe(false);
  });
});
