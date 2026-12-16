import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { fetchSalonSettings } from '@/features/settings/api';
import { ApiError } from '@/lib/api-error';
import { renderWithProviders, testSettings } from '@/test-utils/render';
import type * as RouterMockModule from '@/test-utils/router-mock';

import {
  bookAppointment,
  fetchAvailabilityData,
  fetchBarbers,
  fetchBookingWindow,
  fetchServices,
  type Service,
} from '../api';
import { draftReducer, emptyDraft, selectedServices, type BookingDraft } from '../draft';
import { BarberScreen } from '../screens/barber-screen';
import { ConfirmScreen } from '../screens/confirm-screen';
import { ServicesScreen } from '../screens/services-screen';
import { SuccessScreen } from '../screens/success-screen';
import { TimeScreen } from '../screens/time-screen';
import { slotsByDate } from '../slots';

// ------------------------------------------------------------------ mocks
type RouterMock = typeof RouterMockModule;
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('../api');
jest.mock('@/features/settings/api');
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(async () => {}),
  NotificationFeedbackType: { Success: 'success' },
}));
// Fixed "now": Sunday 2030-01-06 12:00 UTC, the day before the test dates.
jest.mock('@/hooks/use-now', () => ({ useNow: () => new Date('2030-01-06T12:00:00Z') }));

jest.mock('expo-router', () =>
  jest.requireActual<RouterMock>('@/test-utils/router-mock').routerMockModule(),
);
const mockRouter = jest.requireMock<{ router: Record<string, jest.Mock> }>('expo-router').router;

// --------------------------------------------------------------- fixtures
const HAIRCUT: Service = {
  id: 'svc-hair',
  name: 'Haircut',
  description: null,
  durationMinutes: 30,
  priceMinor: 1500,
};
const BEARD: Service = {
  id: 'svc-beard',
  name: 'Beard',
  description: 'Trim and shape',
  durationMinutes: 30,
  priceMinor: 1000,
};
const COLOR: Service = {
  id: 'svc-color',
  name: 'Hair coloring',
  description: null,
  durationMinutes: 60,
  priceMinor: 3500,
};

const MONDAY = '2030-01-07';
const TUESDAY = '2030-01-08';

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(fetchSalonSettings).mockResolvedValue(testSettings);
  jest.mocked(fetchServices).mockResolvedValue([HAIRCUT, BEARD, COLOR]);
  jest.mocked(fetchBarbers).mockResolvedValue([
    { id: 'barber-a', displayName: 'Karim', bio: 'Classic cuts', photoUrl: null },
    { id: 'barber-b', displayName: 'Omar', bio: null, photoUrl: null },
  ]);
  jest.mocked(fetchBookingWindow).mockResolvedValue([MONDAY, TUESDAY]);
  // Monday 09:00-10:30 Beirut (UTC+2) for Karim only; Tuesday nobody works.
  // Karim is busy 09:30-10:00.
  jest.mocked(fetchAvailabilityData).mockResolvedValue({
    workingHours: [
      { barberId: 'barber-a', weekday: 1, startTime: '09:00:00', endTime: '10:30:00' },
    ],
    busy: [
      { barberId: 'barber-a', startsAt: '2030-01-07T07:30:00Z', endsAt: '2030-01-07T08:00:00Z' },
    ],
  });
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

// ------------------------------------------------------------- draft state
describe('booking draft', () => {
  it('toggles services and clears the chosen slot when they change', () => {
    let draft: BookingDraft = { ...emptyDraft, startsAt: '2030-01-07T07:00:00Z' };
    draft = draftReducer(draft, { type: 'toggleService', id: 'a' });
    draft = draftReducer(draft, { type: 'toggleService', id: 'b' });
    expect(draft.serviceIds).toEqual(['a', 'b']);
    expect(draft.startsAt).toBeNull();
    draft = draftReducer(draft, { type: 'toggleService', id: 'a' });
    expect(draft.serviceIds).toEqual(['b']);
  });

  it('clears the slot when the barber or date changes', () => {
    const withSlot = { ...emptyDraft, date: MONDAY, startsAt: 'x' };
    expect(draftReducer(withSlot, { type: 'setBarber', barber: { kind: 'any' } }).startsAt).toBe(
      null,
    );
    expect(draftReducer(withSlot, { type: 'setDate', date: TUESDAY }).startsAt).toBeNull();
    expect(draftReducer(withSlot, { type: 'setDate', date: MONDAY }).startsAt).toBe('x');
  });

  it('"slot taken" drops the slot and keeps a message; booking resets everything else', () => {
    const taken = draftReducer(
      { ...emptyDraft, serviceIds: ['a'], startsAt: 'x' },
      { type: 'slotTaken', message: 'Sorry' },
    );
    expect(taken).toMatchObject({ serviceIds: ['a'], startsAt: null, notice: 'Sorry' });
    const result = { id: 'appt', barberId: 'b', startsAt: 's', endsAt: 'e' };
    expect(draftReducer(taken, { type: 'booked', result })).toEqual({ ...emptyDraft, result });
  });

  it('totals duration and price (Haircut 30 + Beard 30 = 60 min)', () => {
    expect(selectedServices([HAIRCUT, BEARD, COLOR], ['svc-beard', 'svc-hair'])).toMatchObject({
      durationMinutes: 60,
      priceMinor: 2500,
      services: [HAIRCUT, BEARD], // salon order, not tap order
    });
  });
});

describe('slotsByDate', () => {
  const base = {
    dates: [MONDAY, TUESDAY],
    barberIds: ['barber-a', 'barber-b'],
    workingHours: [
      { barberId: 'barber-a', weekday: 1, startTime: '09:00', endTime: '10:00' },
      { barberId: 'barber-b', weekday: 1, startTime: '09:30', endTime: '10:30' },
    ],
    busy: [],
    durationMinutes: 30,
    timezone: 'Asia/Beirut',
    now: new Date('2030-01-01T00:00:00Z'),
    minLeadMinutes: 60,
    slotIntervalMinutes: 30,
  };

  it('"any barber" is the union of every active barber', () => {
    const slots = slotsByDate({ ...base, choice: { kind: 'any' } });
    expect(slots.get(MONDAY)).toHaveLength(3); // 09:00, 09:30, 10:00
    expect(slots.get(TUESDAY)).toEqual([]);
  });

  it('a specific barber only gets their own hours; an inactive one gets nothing', () => {
    expect(
      slotsByDate({ ...base, choice: { kind: 'barber', id: 'barber-a' } }).get(MONDAY),
    ).toHaveLength(2);
    expect(
      slotsByDate({ ...base, choice: { kind: 'barber', id: 'gone' } }).get(MONDAY),
    ).toHaveLength(0);
  });
});

// ------------------------------------------------------------- 1. services
describe('ServicesScreen', () => {
  it('lists services with duration and price in the salon currency', async () => {
    await renderWithProviders(<ServicesScreen />);
    expect(await screen.findByText('Haircut')).toBeTruthy();
    expect(screen.getByText('30 min · $15.00')).toBeTruthy();
    expect(screen.getByText('1 h · $35.00')).toBeTruthy();
    expect(screen.getByText('Trim and shape')).toBeTruthy();
  });

  it('updates the totals as services are picked, and enables Next', async () => {
    await renderWithProviders(<ServicesScreen />);
    await screen.findByText('Haircut');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await fireEvent.press(screen.getByRole('checkbox', { name: 'Haircut, 30 min · $15.00' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Beard, 30 min · $10.00' }));

    expect(screen.getByTestId('booking-summary')).toHaveTextContent('2 services · 1 h · $25.00');
    expect(screen.getByRole('checkbox', { name: 'Haircut, 30 min · $15.00' })).toBeChecked();
    await press('Next');
    expect(mockRouter.push).toHaveBeenCalledWith('/customer/barber');
  });

  it('shows an error with retry when loading fails', async () => {
    jest.mocked(fetchServices).mockRejectedValueOnce(new Error('offline'));
    await renderWithProviders(<ServicesScreen />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    await press('Try again');
    expect(await screen.findByText('Haircut')).toBeTruthy();
  });

  it('shows an empty state when the salon has no active services', async () => {
    jest.mocked(fetchServices).mockResolvedValueOnce([]);
    await renderWithProviders(<ServicesScreen />);
    expect(await screen.findByText('No services available right now')).toBeTruthy();
  });
});

// --------------------------------------------------------------- 2. barber
describe('BarberScreen', () => {
  it('offers "Any available barber" first, then each barber', async () => {
    await renderWithProviders(<BarberScreen />, { draft: { serviceIds: ['svc-hair'] } });
    expect(await screen.findByRole('radio', { name: 'Karim' })).toBeTruthy();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.props.accessibilityLabel)).toEqual([
      'Any available barber',
      'Karim',
      'Omar',
    ]);
    await fireEvent.press(screen.getByRole('radio', { name: 'Omar' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/customer/time');
  });

  it('sends you back to the start without services', async () => {
    await renderWithProviders(<BarberScreen />);
    expect(screen.getByText('redirect:/customer')).toBeTruthy();
  });
});

// ------------------------------------------------------------ 3. date/time
describe('TimeScreen', () => {
  it('shows free times in salon time, with accessible labels', async () => {
    await renderWithProviders(<TimeScreen />, {
      draft: { serviceIds: ['svc-hair'], barber: { kind: 'any' } },
    });
    expect(await screen.findByRole('button', { name: '09:00, available' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '10:00, available' })).toBeTruthy();
    // 09:30 is busy
    expect(screen.queryByRole('button', { name: '09:30, available' })).toBeNull();
    expect(screen.getByText('Monday, January 7')).toBeTruthy();
  });

  it('greys out dates with no free times', async () => {
    await renderWithProviders(<TimeScreen />, {
      draft: { serviceIds: ['svc-hair'], barber: { kind: 'any' } },
    });
    const tuesday = await screen.findByRole('tab', { name: 'Tuesday, January 8, fully booked' });
    expect(tuesday).toBeDisabled();
  });

  it('only offers starts where the WHOLE appointment fits', async () => {
    // 60 min: 09:00 runs into the 09:30 booking, 10:00 runs past closing.
    await renderWithProviders(<TimeScreen />, {
      draft: { serviceIds: ['svc-hair', 'svc-beard'], barber: { kind: 'any' } },
    });
    expect(await screen.findByText('No times left on this day.')).toBeTruthy();
    expect(screen.getByText('Try another date.')).toBeTruthy();
  });

  it('picking a time goes to the confirm step', async () => {
    await renderWithProviders(<TimeScreen />, {
      draft: { serviceIds: ['svc-hair'], barber: { kind: 'barber', id: 'barber-a' } },
    });
    await fireEvent.press(await screen.findByRole('button', { name: '10:00, available' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/customer/confirm');
  });

  it('a barber with no hours has no times', async () => {
    await renderWithProviders(<TimeScreen />, {
      draft: { serviceIds: ['svc-hair'], barber: { kind: 'barber', id: 'barber-b' } },
    });
    expect(await screen.findByText('No times left on this day.')).toBeTruthy();
  });

  it('shows the "just taken" notice', async () => {
    await renderWithProviders(<TimeScreen />, {
      draft: {
        serviceIds: ['svc-hair'],
        barber: { kind: 'any' },
        notice: 'Sorry, that time was just taken.',
      },
    });
    expect(await screen.findByText('Sorry, that time was just taken.')).toBeTruthy();
  });
});

// -------------------------------------------------------------- 4. confirm
describe('ConfirmScreen', () => {
  const ready: Partial<BookingDraft> = {
    serviceIds: ['svc-beard', 'svc-hair'],
    barber: { kind: 'any' },
    date: MONDAY,
    startsAt: '2030-01-07T08:00:00.000Z', // 10:00 Beirut
  };

  it('summarises services, time, barber and total', async () => {
    await renderWithProviders(<ConfirmScreen />, { draft: ready });
    expect(await screen.findByText('Mon, Jan 7')).toBeTruthy();
    expect(screen.getByText('10:00–11:00')).toBeTruthy();
    expect(screen.getByText('Any available (assigned when you book)')).toBeTruthy();
    expect(screen.getByText('Haircut · 30 min')).toBeTruthy();
    expect(screen.getByText('Beard · 30 min')).toBeTruthy();
    expect(screen.getByTestId('confirm-total')).toHaveTextContent('$25.00');
  });

  it('books through the RPC and moves to the success screen', async () => {
    jest.mocked(bookAppointment).mockResolvedValue({
      id: 'appt-1',
      barberId: 'barber-b',
      startsAt: '2030-01-07T08:00:00.000Z',
      endsAt: '2030-01-07T09:00:00.000Z',
    });
    await renderWithProviders(<ConfirmScreen />, { draft: ready });
    await fireEvent.changeText(
      await screen.findByLabelText('Note for the barber (optional)'),
      'Short on the sides',
    );
    await press('Book');

    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/customer/success'));
    expect(jest.mocked(bookAppointment).mock.calls[0][0]).toEqual({
      barberId: null,
      serviceIds: ['svc-hair', 'svc-beard'],
      startsAt: '2030-01-07T08:00:00.000Z',
      note: 'Short on the sides',
    });
  });

  it('goes back to fresh times when the slot was just taken', async () => {
    jest
      .mocked(bookAppointment)
      .mockRejectedValue(new ApiError({ message: 'SLOT_UNAVAILABLE', code: 'P0001' }));
    await renderWithProviders(<ConfirmScreen />, { draft: ready });
    await screen.findByText('Mon, Jan 7');
    await press('Book');
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it('shows other errors in place', async () => {
    jest
      .mocked(bookAppointment)
      .mockRejectedValue(new ApiError({ message: 'ALREADY_BOOKED', code: 'P0001' }));
    await renderWithProviders(<ConfirmScreen />, { draft: ready });
    await screen.findByText('Mon, Jan 7');
    await press('Book');
    expect(await screen.findByText('You already have an appointment at that time.')).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('needs a chosen time', async () => {
    await renderWithProviders(<ConfirmScreen />, {
      draft: { serviceIds: ['svc-hair'], barber: { kind: 'any' } },
    });
    expect(screen.getByText('redirect:/customer/time')).toBeTruthy();
  });
});

// -------------------------------------------------------------- 5. success
describe('SuccessScreen', () => {
  it('shows the barber the server assigned', async () => {
    await renderWithProviders(<SuccessScreen />, {
      draft: {
        result: {
          id: 'appt-1',
          barberId: 'barber-b',
          startsAt: '2030-01-07T08:00:00.000Z',
          endsAt: '2030-01-07T09:00:00.000Z',
        },
      },
    });
    expect(await screen.findByText('Omar')).toBeTruthy();
    expect(screen.getByText('10:00–11:00')).toBeTruthy();
    await press('View my appointments');
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/customer');
    expect(mockRouter.navigate).toHaveBeenCalledWith('/customer/appointments');
  });
});
