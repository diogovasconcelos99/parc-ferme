import aeFlag from 'flag-icons/flags/4x3/ae.svg';
import arFlag from 'flag-icons/flags/4x3/ar.svg';
import atFlag from 'flag-icons/flags/4x3/at.svg';
import auFlag from 'flag-icons/flags/4x3/au.svg';
import azFlag from 'flag-icons/flags/4x3/az.svg';
import beFlag from 'flag-icons/flags/4x3/be.svg';
import brFlag from 'flag-icons/flags/4x3/br.svg';
import caFlag from 'flag-icons/flags/4x3/ca.svg';
import cnFlag from 'flag-icons/flags/4x3/cn.svg';
import deFlag from 'flag-icons/flags/4x3/de.svg';
import esFlag from 'flag-icons/flags/4x3/es.svg';
import fiFlag from 'flag-icons/flags/4x3/fi.svg';
import frFlag from 'flag-icons/flags/4x3/fr.svg';
import gbFlag from 'flag-icons/flags/4x3/gb.svg';
import huFlag from 'flag-icons/flags/4x3/hu.svg';
import itFlag from 'flag-icons/flags/4x3/it.svg';
import jpFlag from 'flag-icons/flags/4x3/jp.svg';
import mcFlag from 'flag-icons/flags/4x3/mc.svg';
import mxFlag from 'flag-icons/flags/4x3/mx.svg';
import myFlag from 'flag-icons/flags/4x3/my.svg';
import nlFlag from 'flag-icons/flags/4x3/nl.svg';
import nzFlag from 'flag-icons/flags/4x3/nz.svg';
import qaFlag from 'flag-icons/flags/4x3/qa.svg';
import sgFlag from 'flag-icons/flags/4x3/sg.svg';
import thFlag from 'flag-icons/flags/4x3/th.svg';
import usFlag from 'flag-icons/flags/4x3/us.svg';
import styles from './CountryFlag.module.css';

/* Flag images rather than flag emoji, which Windows shows as two letters. */
const FLAGS: Readonly<Record<string, string>> = {
  Argentina: arFlag,
  Australia: auFlag,
  Austria: atFlag,
  Azerbaijan: azFlag,
  Belgium: beFlag,
  Brazil: brFlag,
  Canada: caFlag,
  China: cnFlag,
  Finland: fiFlag,
  France: frFlag,
  Germany: deFlag,
  Hungary: huFlag,
  Italy: itFlag,
  Japan: jpFlag,
  Malaysia: myFlag,
  Mexico: mxFlag,
  Monaco: mcFlag,
  Netherlands: nlFlag,
  'New Zealand': nzFlag,
  Qatar: qaFlag,
  Singapore: sgFlag,
  Spain: esFlag,
  Thailand: thFlag,
  'United Arab Emirates': aeFlag,
  'United Kingdom': gbFlag,
  'United States': usFlag,
};

interface CountryFlagProps {
  readonly country: string;
  /** The flag stands alone, so it is named after the country. */
  readonly named?: boolean;
  /** Sized to sit beside a screen's title. */
  readonly large?: boolean;
}

/**
 * A country's flag, every one the same size. Decorative unless `named`, as it usually goes beside
 * the country's name. Draws nothing for a country it has no flag for.
 */
export function CountryFlag({ country, named = false, large = false }: CountryFlagProps) {
  const flag = FLAGS[country];
  if (!flag) return null;
  return (
    <img
      className={large ? `${styles.flag} ${styles.large}` : styles.flag}
      src={flag}
      alt={named ? country : ''}
      title={named ? country : undefined}
    />
  );
}
