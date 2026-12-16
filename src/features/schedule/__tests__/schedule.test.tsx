import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { cancelAppointment } from '@/features/appointments/api';
import { fetchSalonSettings } from '@/features/settings/api';
import { ApiError } from '@/lib/api-error';
import { confirmAsync } from '@/lib/confirm';
import { renderWithProviders, testSettings } from '@/test-utils/render';
import type * as RouterMockModule from '@/test-utils/router-mock';

import { buildAgenda } from '../agenda';
import { fetchSchedule, fetchStaffAppointment, toScheduleItem, type ScheduleItem } from '../api';
import { ScheduleScreen } from '../screens/schedule-screen';
import { StaffAppointmentScreen } from '../screens/staff-appointment-screen';

// ------------------------------------------------------------------ mocks
type RouterMock = typeof RouterMockModule;
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('../api', () => ({
  ...jest.requireActual('../api'),
  fetchSchedule: jest.fn(),
  fetchStaffAppointment: jest.fn(),
}));
jest.mock('@/features/appointments/api');
jest.mock('@/features/settings/api');
jest.mock('@/lib/confirm');
// "Now" = Monday 2030-01-07 06:00 UTC = 08:00 in Beirut.
jest.mock('@/hooks/use-now', () => ({ useNow: () => new Date('2030-01-07T06:00:00Z') }));
jest.mock('expo-router', () =>
  jest.requireActual<RouterMock>('@/test-utils/router-mock').routerMockModule({ id: 'appt-1' }),
);
const mockRouter = jest.requireMock<{ router: Record<string, jest.Mock> }>('expo-router').router;

// --------------------------------------------------------------- fixtures
// Beirut is UTC+2 in January: 09:00 local = 07:00Z.
const hours: ScheduleItem = {
  kind: 'hours',
  id: 'h1',
  barberId: 'karim',
  barberName: 'Karim',
  startsAt: '2030-01-07T07:00:00Z', // 09:00
  endsAt: '2030-01-07T11:00:00Z', // 13:00
};
const booked: ScheduleItem = toScheduleItem({
  kind: 'appointment',
  id: 'appt-1',
  barber_id: 'karim',
  barber_name: 'Karim',
  starts_at: '2030-01-07T08:00:00Z', // 10:00-11:00
  ends_at: '2030-01-07T09:00:00Z',
  status: 'booked',
  customer_name: 'Ali Hassan',
  customer_phone: '+961 70 000 000',
  services: [
    { name: 'Haircut', duration_minutes: 30, price_minor: 1500 },
    { name: 'Beard', duration_minutes: 30, price_minor: 1000 },
  ],
  customer_note: 'Short please',
  total_duration_minutes: 60,
  total_price_minor: 2500,
  currency: 'USD',
  reason: null,
});
const cancelled: ScheduleItem = {
  ...(booked as Extract<ScheduleItem, { kind: 'appointment' }>),
  id: 'appt-2',
  status: 'cancelled',
  customerName: 'Sami',
  startsAt: '2030-01-07T07:00:00Z', // 09:00-09:30, cancelled: still free
  endsAt: '2030-01-07T07:30:00Z',
};
const lunch: ScheduleItem = {
  kind: 'time_off',
  id: 't1',
  barberId: 'karim',
  barberName: 'Karim',
  startsAt: '2030-01-07T10:00:00Z', // 12:00-12:30
  endsAt: '2030-01-07T10:30:00Z',
  reason: 'Lunch',
};
const closure: ScheduleItem = {
  kind: 'time_off',
  id: 't2',
  barberId: null,
  barberName: null,
  startsAt: '2030-01-07T10:30:00Z', // 12:30-24:00
  endsAt: '2030-01-07T22:00:00Z',
  reason: 'Holiday',
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(fetchSalonSettings).mockResolvedValue(testSettings);
});

// ----------------------------------------------------------------- agenda
describe('buildAgenda', () => {
  it('lists appointments and time off in order, with free gaps inside working hours', () => {
    const [day] = buildAgenda([hours, booked, cancelled, lunch]);
    expect(day.hours).toEqual({ startsAt: hours.startsAt, endsAt: hours.endsAt });
    expect(day.bookedCount).toBe(1);
    expect(day.rows.map((r) => `${r.kind}@${r.startsAt.slice(11, 16)}`)).toEqual([
      'free@07:00', // 09:00-10:00
      'appointment@07:00', // cancelled: takes no time, listed after what is still live
      'appointment@08:00',
      'free@09:00', // 11:00-12:00
      'time_off@10:00',
      'free@10:30', // 12:30-13:00
    ]);
  });

  it('applies salon-wide closures to every barber', () => {
    const omarHours: ScheduleItem = { ...hours, id: 'h2', barberId: 'omar', barberName: 'Omar' };
    const days = buildAgenda([hours, omarHours, closure]);
    expect(days.map((d) => d.barberName)).toEqual(['Karim', 'Omar']);
    for (const d of days) {
      expect(d.rows.map((r) => r.kind)).toEqual(['free', 'time_off']);
      expect(d.rows[0].endsAt).toBe('2030-01-07T10:30:00.000Z');
    }
  });

  it('a barber with bookings but no hours that day has no free time', () => {
    const [day] = buildAgenda([booked]);
    expect(day.hours).toBeNull();
    expect(day.rows.map((r) => r.kind)).toEqual(['appointment']);
  });
});

// ------------------------------------------------------------- day screen
describe('ScheduleScreen (barber)', () => {
  it('shows today in salon time with appointments, time off and free gaps', async () => {
    jest.mocked(fetchSchedule).mockResolvedValue([hours, booked, lunch]);
    await renderWithProviders(
      <ScheduleScreen title="My schedule" appointmentHref={(id) => `/barber/appointment/${id}`} />,
    );
    expect(await screen.findByText('Ali Hassan')).toBeTruthy();
    expect(fetchSchedule).toHaveBeenCalledWith('2030-01-07', null);
    expect(screen.getByText('Monday, January 7')).toBeTruthy();
    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.getByText('Working 09:00–13:00')).toBeTruthy();
    expect(screen.getByText('Haircut + Beard')).toBeTruthy();
    expect(screen.getByLabelText('12:00–12:30, Lunch')).toBeTruthy();
    expect(screen.getByLabelText('09:00–10:00, free')).toBeTruthy();

    await fireEvent.press(
      screen.getByRole('button', { name: '10:00–11:00, Ali Hassan, Haircut + Beard' }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith('/barber/appointment/appt-1');
  });

  it('moves between days and back to today', async () => {
    jest.mocked(fetchSchedule).mockResolvedValue([]);
    await renderWithProviders(
      <ScheduleScreen title="My schedule" appointmentHref={(id) => `/barber/appointment/${id}`} />,
    );
    await screen.findByText('Nothing scheduled');
    await fireEvent.press(screen.getByRole('button', { name: 'Next day' }));
    expect(await screen.findByText('Tuesday, January 8')).toBeTruthy();
    await waitFor(() => expect(fetchSchedule).toHaveBeenLastCalledWith('2030-01-08', null));

    await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Previous day' }));
    expect(await screen.findByText('Sunday, January 6')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Today' }));
    expect(await screen.findByText('Monday, January 7')).toBeTruthy();
  });

  it('explains when the login is not linked to a barber', async () => {
    jest.mocked(fetchSchedule).mockRejectedValue(new ApiError({ message: 'NOT_ALLOWED' }));
    await renderWithProviders(
      <ScheduleScreen title="My schedule" appointmentHref={(id) => `/barber/appointment/${id}`} />,
    );
    expect(await screen.findByText('No schedule linked to this account')).toBeTruthy();
  });
});

describe('ScheduleScreen (admin, all barbers)', () => {
  it('groups by barber and can filter to one', async () => {
    const omarHours: ScheduleItem = { ...hours, id: 'h2', barberId: 'omar', barberName: 'Omar' };
    jest.mocked(fetchSchedule).mockResolvedValue([hours, omarHours, booked]);
    await renderWithProviders(
      <ScheduleScreen
        title="Today"
        appointmentHref={(id) => `/admin/appointment/${id}`}
        barbers={[
          { id: 'karim', name: 'Karim' },
          { id: 'omar', name: 'Omar' },
        ]}
      />,
    );
    expect(await screen.findByText('Karim · 1 booking')).toBeTruthy();
    expect(screen.getByText('Omar · 0 bookings')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Omar' }));
    await waitFor(() => expect(fetchSchedule).toHaveBeenLastCalledWith('2030-01-07', 'omar'));
  });
});

// --------------------------------------------------------- staff detail
describe('StaffAppointmentScreen', () => {
  const detail = booked as Extract<ScheduleItem, { kind: 'appointment' }>;

  it('shows the customer, phone, services and note', async () => {
    jest.mocked(fetchStaffAppointment).mockResolvedValue(detail);
    await renderWithProviders(<StaffAppointmentScreen />);
    expect(await screen.findByText('Ali Hassan')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Call Ali Hassan, +961 70 000 000' })).toBeTruthy();
    expect(screen.getByText('Haircut · 30 min')).toBeTruthy();
    expect(screen.getByText('Short please')).toBeTruthy();
    expect(screen.getByText('$25.00')).toBeTruthy();
  });

  it('lets staff cancel any time (no customer cutoff)', async () => {
    // Starts in 2 h at "now"; the customer cutoff (120 min) would block a customer.
    jest.mocked(fetchStaffAppointment).mockResolvedValue(detail);
    jest.mocked(confirmAsync).mockResolvedValue(true);
    jest.mocked(cancelAppointment).mockResolvedValue(undefined);
    await renderWithProviders(<StaffAppointmentScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancel appointment' }));
    expect(
      await screen.findByText('The appointment was cancelled. The time is free again.'),
    ).toBeTruthy();
    expect(jest.mocked(cancelAppointment).mock.calls[0][0]).toBe('appt-1');
  });

  it('does not offer cancelling a cancelled appointment', async () => {
    jest.mocked(fetchStaffAppointment).mockResolvedValue({ ...detail, status: 'cancelled' });
    await renderWithProviders(<StaffAppointmentScreen />);
    expect(await screen.findByText('Cancelled')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel appointment' })).toBeNull();
  });
});
