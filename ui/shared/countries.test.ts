import { describe, expect, it, vi } from 'vitest';
import { fakeCareer } from '../testing/fakeCareer';
import { driverCountriesOf } from './countries';

vi.mock('../../engine');

describe('driverCountriesOf', () => {
  it("gives a driver's nationality, and nothing for a driver it does not know", () => {
    const career = fakeCareer();
    const [driver] = career.world.drivers;
    const countryOf = driverCountriesOf(career);
    expect(driver).toBeDefined();

    expect(countryOf(driver?.id ?? '')).toBe(driver?.nationality);
    expect(countryOf('nobody')).toBeUndefined();
  });
});
