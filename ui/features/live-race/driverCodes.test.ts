import { describe, expect, it } from 'vitest';
import { driverCodesOf } from './driverCodes';

const codes = (...names: string[]) => [
  ...driverCodesOf(names.map((name, index) => ({ driverId: `driver-${index}`, name }))).values(),
];

describe('driverCodesOf', () => {
  it('takes three letters of the surname, without accents', () => {
    expect(codes('Charles Leclerc', 'Sergio Pérez', 'Nyck de Vries', 'Zhou')).toEqual([
      'LEC',
      'PER',
      'DEV',
      'ZHO',
    ]);
  });

  it('tells drivers sharing a code apart by their initial, then by a number', () => {
    expect(codes('Michael Schumacher', 'Ralf Schumacher')).toEqual(['MSC', 'RSC']);
    expect(codes('Max Verstappen', 'Mia Verne')).toEqual(['MVE', 'MVE2']);
  });

  it('gives each driver the same code whatever the order given', () => {
    const drivers = [
      { driverId: 'b', name: 'Mia Verne' },
      { driverId: 'a', name: 'Max Verstappen' },
    ];

    expect(driverCodesOf(drivers)).toEqual(driverCodesOf([...drivers].reverse()));
  });
});
