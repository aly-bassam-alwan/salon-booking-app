import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { fetchSalonSettings } from '@/features/settings/api';
import { ApiError } from '@/lib/api-error';
import { confirmAsync } from '@/lib/confirm';
import { renderWithProviders, testSettings } from '@/test-utils/render';
import type * as RouterMockModule from '@/test-utils/router-mock';

import { cancelAppointment, fetchAppointment, fetchMyAppointments, type Appointment } from '../api';
import { canCustomerCancel, splitAppointments, statusBadge } from '../logic';
import { AppointmentDetailScreen } from '../screens/appointment-detail-screen';
import { AppointmentsScreen } from '../screens/appointments-screen';

// ------------------------------------------------------------------ mocks
type RouterMock = typeof RouterMockModule;
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('../api');
jest.mock('@/features/settings/api');
jest.mock('@/lib/confirm');
jest.mock('@/features/auth/auth-provider', () => ({
  useAuth: () => ({ session: { user: { id: 'customer-1' } } }),
}));
// "Now" = 2030-01-07 08:00 UTC (10:00 in Beirut).
const NOW = new Date('2030-01-07T08:00:00Z');
jest.mock('@/hooks/use-now', () => ({ useNow: () => new Date('2030-01-07T08:00:00Z') }));
jest.mock('expo-router', () =>
  jest.requireActual<RouterMock>('@/test-utils/router-mock').routerMockModule({ id: 'appt-1' }),
);
const mockRouter = jest.requireMock<{ router: Record<string, jest.Mock> }>('expo-router').router;

// --------------------------------------------------------------- fixtures
function appt(overrides: Partial<Appointment>): Appointment {
  return {
    id: 'appt-1',
    barberId: 'barber-a',
    barberName: 'Karim',
    startsAt: '2030-01-08T08:00:00Z', // tomorrow 10:00 Beirut
    endsAt: '2030-01-08T09:00:00Z',
    status: 'booked',
    totalDurationMinutes: 60,
    totalPriceMinor: 2500,
    currency: 'USD',
    note: null,
    services: [
      { name: 'Haircut', durationMinutes: 30, priceMinor: 1500 },
      { name: 'Beard', durationMinutes: 30, priceMinor: 1000 },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(fetchSalonSettings).mockResolvedValue(testSettings);
});

// ------------------------------------------------------------------ logic
describe('splitAppointments', () => {
  it('upcoming = booked and not started, soonest first; past = the rest, newest first', () => {
    const list = [
      appt({ id: 'later', startsAt: '2030-01-10T08:00:00Z' }),
      appt({ id: 'soon', startsAt: '2030-01-07T09:00:00Z' }),
      appt({ id: 'cancelled-future', status: 'cancelled', startsAt: '2030-01-09T08:00:00Z' }),
      appt({ id: 'yesterday', startsAt: '2030-01-06T08:00:00Z' }),
      appt({ id: 'last-week', status: 'completed', startsAt: '2029-12-31T08:00:00Z' }),
    ];
    const { upcoming, past } = splitAppointments(list, NOW);
    expect(upcoming.map((a) => a.id)).toEqual(['soon', 'later']);
    expect(past.map((a) => a.id)).toEqual(['cancelled-future', 'yesterday', 'last-week']);
  });
});

describe('statusBadge', () => {
  it.each([
    ['booked', '2030-01-08T09:00:00Z', 'Booked'],
    ['booked', '2030-01-07T07:00:00Z', 'Completed'],
    ['completed', '2030-01-07T07:00:00Z', 'Completed'],
    ['cancelled', '2030-01-08T09:00:00Z', 'Cancelled'],
    ['no_show', '2030-01-07T07:00:00Z', 'No-show'],
  ] as const)('%s ending %s shows "%s"', (status, endsAt, label) => {
    expect(statusBadge({ status, endsAt }, NOW).label).toBe(label);
  });
});

describe('canCustomerCancel (cutoff from settings)', () => {
  const start = '2030-01-07T10:00:00Z'; // 2 h after NOW
  it('allows cancelling before the cutoff and hides it at/after', () => {
    expect(canCustomerCancel({ status: 'booked', startsAt: start }, NOW, 119)).toBe(true);
    expect(canCustomerCancel({ status: 'booked', startsAt: start }, NOW, 120)).toBe(false);
    expect(canCustomerCancel({ status: 'booked', startsAt: start }, NOW, 180)).toBe(false);
  });
  it('a zero cutoff allows cancelling until the start', () => {
    expect(canCustomerCancel({ status: 'booked', startsAt: start }, NOW, 0)).toBe(true);
  });
  it('only booked appointments can be cancelled', () => {
    expect(canCustomerCancel({ status: 'cancelled', startsAt: start }, NOW, 0)).toBe(false);
  });
});

// ------------------------------------------------------------- list screen
describe('AppointmentsScreen', () => {
  it('shows upcoming appointments in salon time, and past ones with a status', async () => {
    jest
      .mocked(fetchMyAppointments)
      .mockResolvedValue([
        appt({ id: 'a' }),
        appt({
          id: 'b',
          status: 'cancelled',
          startsAt: '2030-01-05T08:00:00Z',
          endsAt: '2030-01-05T08:30:00Z',
        }),
      ]);
    await renderWithProviders(<AppointmentsScreen />);

    expect(await screen.findByText('Tue, Jan 8, 10:00–11:00')).toBeTruthy();
    expect(screen.getByText('Haircut + Beard')).toBeTruthy();
    expect(screen.getByText('with Karim')).toBeTruthy();
    expect(screen.queryByText('Cancelled')).toBeNull();
    expect(fetchMyAppointments).toHaveBeenCalledWith('customer-1');

    await fireEvent.press(screen.getByRole('tab', { name: 'Past' }));
    expect(screen.getByText('Cancelled')).toBeTruthy();
    expect(screen.queryByText('Tue, Jan 8, 10:00–11:00')).toBeNull();
  });

  it('opens the detail screen', async () => {
    jest.mocked(fetchMyAppointments).mockResolvedValue([appt({ id: 'a' })]);
    await renderWithProviders(<AppointmentsScreen />);
    await fireEvent.press(await screen.findByText('Haircut + Beard'));
    expect(mockRouter.push).toHaveBeenCalledWith('/customer/appointments/a');
  });

  it('has an empty state that leads to booking', async () => {
    jest.mocked(fetchMyAppointments).mockResolvedValue([]);
    await renderWithProviders(<AppointmentsScreen />);
    expect(await screen.findByText('No upcoming appointments')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Book a visit' }));
    expect(mockRouter.navigate).toHaveBeenCalledWith('/customer');
  });
});

// ----------------------------------------------------------- detail screen
describe('AppointmentDetailScreen', () => {
  it('shows the full summary with snapshot prices in the booking currency', async () => {
    jest
      .mocked(fetchAppointment)
      .mockResolvedValue(appt({ note: 'Short please', currency: 'KWD', totalPriceMinor: 4500 }));
    await renderWithProviders(<AppointmentDetailScreen />);
    expect(await screen.findByText('Tue, Jan 8')).toBeTruthy();
    expect(screen.getByText('10:00–11:00')).toBeTruthy();
    expect(screen.getByText('Short please')).toBeTruthy();
    expect(screen.getByText(/KWD\s4\.500/)).toBeTruthy();
    expect(fetchAppointment).toHaveBeenCalledWith('appt-1');
  });

  it('cancels after confirmation, before the cutoff', async () => {
    jest.mocked(fetchAppointment).mockResolvedValue(appt({}));
    jest.mocked(confirmAsync).mockResolvedValue(true);
    jest.mocked(cancelAppointment).mockResolvedValue(undefined);
    await renderWithProviders(<AppointmentDetailScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel appointment' }));
    await waitFor(() => expect(cancelAppointment).toHaveBeenCalled());
    expect(jest.mocked(cancelAppointment).mock.calls[0][0]).toBe('appt-1');
    expect(await screen.findByText('Your appointment was cancelled.')).toBeTruthy();
  });

  it('does nothing if the customer keeps the appointment', async () => {
    jest.mocked(fetchAppointment).mockResolvedValue(appt({}));
    jest.mocked(confirmAsync).mockResolvedValue(false);
    await renderWithProviders(<AppointmentDetailScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel appointment' }));
    await waitFor(() => expect(confirmAsync).toHaveBeenCalled());
    expect(cancelAppointment).not.toHaveBeenCalled();
  });

  it('after the cutoff: no Cancel button, "Please call the salon" with a tap-to-call link', async () => {
    // Starts in 90 min; cutoff is 120 min.
    jest
      .mocked(fetchAppointment)
      .mockResolvedValue(
        appt({ startsAt: '2030-01-07T09:30:00Z', endsAt: '2030-01-07T10:00:00Z' }),
      );
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderWithProviders(<AppointmentDetailScreen />);

    expect(await screen.findByText(/Please call the salon to cancel\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel appointment' })).toBeNull();
    await fireEvent.press(screen.getByRole('link', { name: 'Call the salon, +961 1 234 567' }));
    expect(openURL).toHaveBeenCalledWith('tel:+9611234567');
  });

  it('uses the cutoff from settings, not a constant', async () => {
    jest
      .mocked(fetchSalonSettings)
      .mockResolvedValue({ ...testSettings, cancellationCutoffMinutes: 0 });
    jest
      .mocked(fetchAppointment)
      .mockResolvedValue(
        appt({ startsAt: '2030-01-07T09:30:00Z', endsAt: '2030-01-07T10:00:00Z' }),
      );
    await renderWithProviders(<AppointmentDetailScreen />);
    expect(await screen.findByRole('button', { name: 'Cancel appointment' })).toBeTruthy();
  });

  it('shows "Please call the salon" when the server says PAST_CUTOFF', async () => {
    jest.mocked(fetchAppointment).mockResolvedValue(appt({}));
    jest.mocked(confirmAsync).mockResolvedValue(true);
    jest.mocked(cancelAppointment).mockRejectedValue(new ApiError({ message: 'PAST_CUTOFF' }));
    await renderWithProviders(<AppointmentDetailScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel appointment' }));
    expect(await screen.findByText(/Please call the salon to cancel\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel appointment' })).toBeNull();
  });

  it('shows not found for an unknown id', async () => {
    jest.mocked(fetchAppointment).mockResolvedValue(null);
    await renderWithProviders(<AppointmentDetailScreen />);
    expect(await screen.findByText('That appointment could not be found.')).toBeTruthy();
  });
});
