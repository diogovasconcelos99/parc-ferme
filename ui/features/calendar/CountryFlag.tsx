import aeFlag from 'flag-icons/flags/4x3/ae.svg';
import atFlag from 'flag-icons/flags/4x3/at.svg';
import auFlag from 'flag-icons/flags/4x3/au.svg';
import azFlag from 'flag-icons/flags/4x3/az.svg';
import beFlag from 'flag-icons/flags/4x3/be.svg';
import brFlag from 'flag-icons/flags/4x3/br.svg';
import caFlag from 'flag-icons/flags/4x3/ca.svg';
import cnFlag from 'flag-icons/flags/4x3/cn.svg';
import esFlag from 'flag-icons/flags/4x3/es.svg';
import gbFlag from 'flag-icons/flags/4x3/gb.svg';
import huFlag from 'flag-icons/flags/4x3/hu.svg';
import itFlag from 'flag-icons/flags/4x3/it.svg';
import jpFlag from 'flag-icons/flags/4x3/jp.svg';
import mcFlag from 'flag-icons/flags/4x3/mc.svg';
import mxFlag from 'flag-icons/flags/4x3/mx.svg';
import myFlag from 'flag-icons/flags/4x3/my.svg';
import nlFlag from 'flag-icons/flags/4x3/nl.svg';
import qaFlag from 'flag-icons/flags/4x3/qa.svg';
import sgFlag from 'flag-icons/flags/4x3/sg.svg';
import usFlag from 'flag-icons/flags/4x3/us.svg';
import styles from './CountryFlag.module.css';

/* Flag images rather than flag emoji, which Windows shows as two letters. */
const FLAGS: Readonly<Record<string, string>> = {
  Australia: auFlag,
  Austria: atFlag,
  Azerbaijan: azFlag,
  Belgium: beFlag,
  Brazil: brFlag,
  Canada: caFlag,
  China: cnFlag,
  Hungary: huFlag,
  Italy: itFlag,
  Japan: jpFlag,
  Malaysia: myFlag,
  Mexico: mxFlag,
  Monaco: mcFlag,
  Netherlands: nlFlag,
  Qatar: qaFlag,
  Singapore: sgFlag,
  Spain: esFlag,
  'United Arab Emirates': aeFlag,
  'United Kingdom': gbFlag,
  'United States': usFlag,
};

/**
 * A country's flag, every one the same size. Decorative, since it goes beside the country's name.
 * Draws nothing for a country it has no flag for.
 */
export function CountryFlag({ country }: { readonly country: string }) {
  const flag = FLAGS[country];
  if (!flag) return null;
  return <img className={styles.flag} src={flag} alt="" />;
}
