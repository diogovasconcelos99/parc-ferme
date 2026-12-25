import { createContext } from 'react';
import type { DriverBadgesLookup } from '../driverBadges';

/** Where driver names get their badges from. With none provided, names are drawn alone. */
export const DriverBadgesContext = createContext<DriverBadgesLookup | null>(null);
