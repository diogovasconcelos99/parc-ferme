// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { shownText } from '../../../testing/shownText';
import { WeatherStrip } from './WeatherStrip';
import type { WeatherStripView } from './weatherStripView';

afterEach(cleanup);

const weather: WeatherStripView = {
  trackNow: 'dry',
  nowShare: 0.1,
  stretches: [
    { condition: 'dry', laps: 4 },
    { condition: 'wet', laps: 3 },
    { condition: 'very-wet', laps: 3 },
  ],
  rain: [{ fromShare: 0.35, toShare: 0.9, label: 'Rain, laps 4 to 9', labelGoes: 'inside' }],
  note: null,
  description: 'Forecast: rain, laps 4 to 9.',
};

it('shows the track now, the rain and the race with the tyre for each wet part', () => {
  render(<WeatherStrip weather={weather} />);

  expect(screen.getByText('Track').parentElement?.textContent).toBe('TrackDry');
  const race = screen.getByRole('img', { name: 'Forecast: rain, laps 4 to 9.' });
  expect(shownText(race)).toBe('Rain, laps 4 to 9DryIWetWVery wet');
});

it('shows the note in place of the rain', () => {
  const { container } = render(
    <WeatherStrip weather={{ ...weather, rain: [], note: 'No rain forecast' }} />,
  );

  expect(shownText(container)).toContain('No rain forecast');
});
