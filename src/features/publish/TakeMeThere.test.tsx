import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, test, vi } from 'vitest';
import { renderWithProviders } from '../../test/render';
import { TakeMeThere } from './TakeMeThere';

const target = { lng: -72.5, lat: 43.6, source: 'gps' as const };
const props = {
  target,
  name: 'William Root',
  hint: 'Row 1',
  gpsError: undefined,
  onClose: () => {},
};

afterEach(() => {
  vi.unstubAllGlobals();
});

test('distance, direction and arrival from the live fix', () => {
  // 100 m south of the stone.
  const fix = { lng: -72.5, lat: 43.6 - 100 / 111_100, accuracyM: 4 };
  const { rerender } = renderWithProviders(<TakeMeThere {...props} fix={fix} units="metric" />);
  expect(screen.getByText('100 m')).toBeInTheDocument();
  expect(screen.getByText(/Head north/)).toBeInTheDocument();
  rerender(<TakeMeThere {...props} fix={{ ...fix, lat: 43.6 - 3 / 111_100 }} units="metric" />);
  expect(screen.getByText("You're there. Look around for the stone.")).toBeInTheDocument();
  rerender(<TakeMeThere {...props} fix={undefined} units="imperial" />);
  expect(screen.getByText('Finding your position…')).toBeInTheDocument();
});

test('on iOS the compass waits for a tap, then the arrow follows the heading', async () => {
  const requestPermission = vi.fn(async () => 'granted' as const);
  class FakeOrientation extends Event {
    static requestPermission = requestPermission;
  }
  vi.stubGlobal('DeviceOrientationEvent', FakeOrientation);
  const fix = { lng: -72.5, lat: 43.6 - 100 / 111_100, accuracyM: 4 };
  renderWithProviders(<TakeMeThere {...props} fix={fix} units="metric" />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Use the compass' }));
  expect(requestPermission).toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Use the compass' })).not.toBeInTheDocument();
  // Facing east: the stone (north) is a quarter turn to the left.
  act(() => {
    window.dispatchEvent(
      Object.assign(new Event('deviceorientation'), { alpha: 0, webkitCompassHeading: 90 }),
    );
  });
  const arrow = screen.getByRole('img', { name: 'Arrow towards the stone' });
  expect(arrow.style.transform).toMatch(/rotate\(-90(\.\d+)?deg\)|rotate\(-89\.\d+deg\)/);
  expect(screen.getByText('Head north')).toBeInTheDocument();
});
