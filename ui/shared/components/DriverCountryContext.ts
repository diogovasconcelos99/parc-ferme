import { createContext } from 'react';
import type { DriverCountryLookup } from '../countries';

/** Where driver names get their flags from. With none provided, names are drawn without. */
export const DriverCountryContext = createContext<DriverCountryLookup | null>(null);
