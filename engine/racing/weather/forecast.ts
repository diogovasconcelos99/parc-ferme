/**
 * The forecast: what every team, the player's included, knows of the weather once the race is on.
 * It is exact for now. It is kept apart from the weather itself (weather.ts), so that one that can
 * be wrong only has to change here.
 */
import type { RaceWeather } from '../schema';
import { wetnessOnLap } from './weather';

/** The showers a team expects, and how wet they leave the track on each lap. */
export type Forecast = Pick<RaceWeather, 'showers' | 'wetnessByLap'>;

/** The forecast for a race. The same one every time for the same weather, so plans can be kept by it. */
export function forecastOf(weather: RaceWeather): Forecast {
  return weather;
}

/** Whether the track is to be wet at all, however little, on `fromLap` or any lap after it. */
export function isWetAhead(forecast: Forecast, fromLap: number): boolean {
  for (let lap = fromLap; lap <= forecast.wetnessByLap.length; lap++) {
    if (wetnessOnLap(forecast, lap) > 0) return true;
  }
  return false;
}
