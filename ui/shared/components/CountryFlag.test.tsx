// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { loadSeedWorld } from '../../../engine';
import { CountryFlag } from './CountryFlag';

afterEach(cleanup);

describe('CountryFlag', () => {
  it('has a flag for the country of every circuit in the game', () => {
    const countries = loadSeedWorld().circuits.map(({ country }) => country);
    const withoutFlag = countries.filter(
      (country) => !render(<CountryFlag country={country} />).container.querySelector('img'),
    );

    expect(countries.length).toBeGreaterThan(0);
    expect(withoutFlag).toEqual([]);
  });

  it('has a flag for every nationality a driver can have', () => {
    const { drivers, nationalities } = loadSeedWorld();
    const countries = [...drivers, ...nationalities].map(({ nationality }) => nationality);
    const withoutFlag = countries.filter(
      (country) => !render(<CountryFlag country={country} />).container.querySelector('img'),
    );

    expect(withoutFlag).toEqual([]);
  });

  it('draws nothing for a country it does not know', () => {
    const { container } = render(<CountryFlag country="Atlantis" />);

    expect(container.querySelector('img')).toBeNull();
  });
});
