import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { fetchSalonSettings, updateSalonSettings } from '@/features/settings/api';
import { ApiError } from '@/lib/api-error';
import { confirmAsync } from '@/lib/confirm';
import { renderWithProviders, testSettings } from '@/test-utils/render';
import type * as RouterMockModule from '@/test-utils/router-mock';

import {
  addTimeOff,
  fetchAllBarbers,
  fetchAllServices,
  fetchBarberHours,
  fetchTimeOff,
  inviteBarber,
  reorder,
  saveBarber,
  saveService,
  setWorkingHours,
  type AdminService,
} from '../api';
import { BarberEditScreen } from '../screens/barber-edit-screen';
import { HoursScreen } from '../screens/hours-screen';
import { ServiceEditScreen } from '../screens/service-edit-screen';
import { AdminServicesScreen } from '../screens/services-screen';
import { SettingsScreen } from '../screens/settings-screen';
import { TimeOffScreen } from '../screens/time-off-screen';

// ------------------------------------------------------------------ mocks
type RouterMock = typeof RouterMockModule;
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('../api', () => ({
  ...jest.requireActual('../api'),
  fetchAllServices: jest.fn(),
  fetchAllBarbers: jest.fn(),
  fetchBarberHours: jest.fn(),
  fetchTimeOff: jest.fn(),
  saveService: jest.fn(),
  saveBarber: jest.fn(),
  reorder: jest.fn(),
  setWorkingHours: jest.fn(),
  addTimeOff: jest.fn(),
  deleteTimeOff: jest.fn(),
  inviteBarber: jest.fn(),
}));
jest.mock('@/features/settings/api');
jest.mock('@/lib/confirm');
jest.mock('@/hooks/use-now', () => ({ useNow: () => new Date('2030-01-07T06:00:00Z') }));
jest.mock('expo-router', () =>
  jest.requireActual<RouterMock>('@/test-utils/router-mock').routerMockModule(),
);
const routerModule = jest.requireMock<{
  router: Record<string, jest.Mock>;
  __searchParams: { current: Record<string, string> };
}>('expo-router');
const mockRouter = routerModule.router;
const setParams = (params: Record<string, string>) => {
  routerModule.__searchParams.current = params;
};

// --------------------------------------------------------------- fixtures
const services: AdminService[] = [
  {
    id: 's1',
    name: 'Haircut',
    description: null,
    durationMinutes: 30,
    priceMinor: 1500,
    isActive: true,
    sortOrder: 1,
  },
  {
    id: 's2',
    name: 'Beard',
    description: null,
    durationMinutes: 30,
    priceMinor: 1000,
    isActive: false,
    sortOrder: 2,
  },
];

beforeEach(() => {
  jest.clearAllMocks();
  setParams({});
  jest.mocked(fetchSalonSettings).mockResolvedValue(testSettings);
  jest.mocked(fetchAllServices).mockResolvedValue(services);
  jest
    .mocked(fetchAllBarbers)
    .mockResolvedValue([
      { id: 'b1', displayName: 'Karim', bio: null, isActive: true, sortOrder: 1, profileId: null },
    ]);
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const type = (label: string, text: string) =>
  fireEvent.changeText(screen.getByLabelText(label), text);

// --------------------------------------------------------------- services
describe('AdminServicesScreen', () => {
  it('lists every service, marks hidden ones, and reorders', async () => {
    jest.mocked(reorder).mockResolvedValue(undefined);
    await renderWithProviders(<AdminServicesScreen />);
    expect(await screen.findByText('Haircut')).toBeTruthy();
    expect(screen.getByText('Hidden')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move Haircut up' })).toBeDisabled();

    await press('Move Beard up');
    await waitFor(() => expect(reorder).toHaveBeenCalledWith('services', ['s2', 's1']));
  });
});

describe('ServiceEditScreen', () => {
  it('creates a service with a 30-min-step duration and a price in minor units', async () => {
    setParams({ id: 'new' });
    jest.mocked(saveService).mockResolvedValue('s3');
    await renderWithProviders(<ServiceEditScreen />);

    await screen.findByLabelText('Name');
    await type('Name', '  Hot towel shave ');
    await press('Duration: later / more'); // 30 -> 60
    await press('Duration: later / more'); // -> 90
    await press('Duration: earlier / less'); // -> 60
    await type('Price (USD)', '22.5');
    await press('Save');

    await waitFor(() =>
      expect(saveService).toHaveBeenCalledWith(null, {
        name: 'Hot towel shave',
        description: null,
        durationMinutes: 60,
        priceMinor: 2250,
        isActive: true,
      }),
    );
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('edits an existing service and validates the price', async () => {
    setParams({ id: 's1' });
    jest.mocked(saveService).mockResolvedValue('s1');
    await renderWithProviders(<ServiceEditScreen />);
    expect(await screen.findByDisplayValue('15.00')).toBeTruthy();

    await type('Price (USD)', '15.555');
    await press('Save');
    expect(await screen.findByText('Enter a price like 15 or 15.50.')).toBeTruthy();
    expect(saveService).not.toHaveBeenCalled();

    await type('Price (USD)', '16');
    await press('Save');
    await waitFor(() =>
      expect(saveService).toHaveBeenCalledWith('s1', expect.objectContaining({ priceMinor: 1600 })),
    );
  });
});

// ---------------------------------------------------------------- barbers
describe('BarberEditScreen', () => {
  it('a new barber goes straight to their hours after saving', async () => {
    setParams({ id: 'new' });
    jest.mocked(saveBarber).mockResolvedValue('b9');
    await renderWithProviders(<BarberEditScreen />);
    await screen.findByLabelText('Name shown to customers');
    await type('Name shown to customers', 'Rami');
    await press('Save and set hours');
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/admin/barbers/b9/hours'));
    expect(saveBarber).toHaveBeenCalledWith(null, {
      displayName: 'Rami',
      bio: null,
      isActive: true,
    });
  });

  it('invites a login for a barber without one', async () => {
    setParams({ id: 'b1' });
    jest.mocked(inviteBarber).mockResolvedValue({ invited: true });
    await renderWithProviders(<BarberEditScreen />);
    await screen.findByLabelText("Barber's email");
    await type("Barber's email", ' Karim@Example.com ');
    await press('Send invitation');
    await waitFor(() => expect(inviteBarber).toHaveBeenCalled());
    expect(jest.mocked(inviteBarber).mock.calls[0][0]).toEqual({
      barberId: 'b1',
      email: 'karim@example.com',
    });
    expect(await screen.findByText(/Invitation sent to karim@example.com/)).toBeTruthy();
  });

  it('maps invite errors to messages', async () => {
    setParams({ id: 'b1' });
    jest.mocked(inviteBarber).mockRejectedValue(new ApiError({ message: 'ACCOUNT_IN_USE' }));
    await renderWithProviders(<BarberEditScreen />);
    await screen.findByLabelText("Barber's email");
    await type("Barber's email", 'omar@example.com');
    await press('Send invitation');
    expect(
      await screen.findByText('That account is already linked to another barber.'),
    ).toBeTruthy();
  });
});

// ------------------------------------------------------------------ hours
describe('HoursScreen', () => {
  it('saves the week atomically and warns about bookings now outside the hours', async () => {
    setParams({ id: 'b1' });
    jest
      .mocked(fetchBarberHours)
      .mockResolvedValue([{ weekday: 1, startTime: '09:00', endTime: '18:00' }]);
    jest.mocked(setWorkingHours).mockResolvedValue(2);
    await renderWithProviders(<HoursScreen />);

    await screen.findByLabelText('Monday start: later / more');
    await press('Monday start: later / more');
    await fireEvent(screen.getByLabelText('Tuesday'), 'valueChange', true);
    await press('Save hours');

    await waitFor(() =>
      expect(setWorkingHours).toHaveBeenCalledWith('b1', [
        { weekday: 1, startTime: '09:30', endTime: '18:00' },
        { weekday: 2, startTime: '09:00', endTime: '18:00' },
      ]),
    );
    expect(await screen.findByText(/2 upcoming bookings are now outside these hours/)).toBeTruthy();
  });

  it('blocks an end before the start', async () => {
    setParams({ id: 'b1' });
    jest
      .mocked(fetchBarberHours)
      .mockResolvedValue([{ weekday: 3, startTime: '10:00', endTime: '10:30' }]);
    await renderWithProviders(<HoursScreen />);
    await screen.findByLabelText('Wednesday end: earlier / less');
    await press('Wednesday end: earlier / less');
    await press('Save hours');
    expect(await screen.findByText('Wednesday: the end must be after the start.')).toBeTruthy();
    expect(setWorkingHours).not.toHaveBeenCalled();
  });
});

// --------------------------------------------------------------- time off
describe('TimeOffScreen', () => {
  it('adds a block in salon time', async () => {
    setParams({ id: 'b1' });
    jest.mocked(fetchTimeOff).mockResolvedValue([]);
    jest.mocked(addTimeOff).mockResolvedValue(undefined);
    await renderWithProviders(<TimeOffScreen />);
    await screen.findByLabelText('Reason (internal, optional)');
    await type('Reason (internal, optional)', 'Dentist');
    await press('Add time off');
    await waitFor(() =>
      expect(addTimeOff).toHaveBeenCalledWith(
        'b1',
        // Monday 2030-01-07 13:00-14:00 Beirut
        [{ starts_at: '2030-01-07T11:00:00.000Z', ends_at: '2030-01-07T12:00:00.000Z' }],
        'Dentist',
      ),
    );
    expect(await screen.findByText('Added 1 block.')).toBeTruthy();
  });

  it('lists the bookings that conflict, linking to them', async () => {
    setParams({ id: 'b1' });
    jest.mocked(fetchTimeOff).mockResolvedValue([]);
    jest.mocked(addTimeOff).mockRejectedValue(
      new ApiError({
        message: 'TIME_OFF_CONFLICT',
        details: JSON.stringify([
          {
            id: 'appt-9',
            barber_id: 'b1',
            barber_name: 'Karim',
            customer_name: 'Ali',
            starts_at: '2030-01-07T11:00:00+00:00',
            ends_at: '2030-01-07T11:30:00+00:00',
          },
        ]),
      }),
    );
    await renderWithProviders(<TimeOffScreen />);
    await screen.findByRole('button', { name: 'Add time off' });
    await press('Add time off');
    expect(
      await screen.findByText(
        'This time overlaps existing bookings. Cancel them first, then add the block.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Ali with Karim · tap to open')).toBeTruthy();
    await fireEvent.press(screen.getByText('Ali with Karim · tap to open'));
    expect(mockRouter.push).toHaveBeenCalledWith('/admin/appointment/appt-9');
  });

  it('"salon" means salon-wide closures (barber null), all day by default', async () => {
    setParams({ id: 'salon' });
    jest.mocked(fetchTimeOff).mockResolvedValue([]);
    jest.mocked(addTimeOff).mockResolvedValue(undefined);
    await renderWithProviders(<TimeOffScreen />);
    await screen.findByLabelText('Until: later / more');
    await press('Until: later / more');
    await press('Add time off');
    await waitFor(() =>
      expect(addTimeOff).toHaveBeenCalledWith(
        null,
        [{ starts_at: '2030-01-06T22:00:00.000Z', ends_at: '2030-01-08T22:00:00.000Z' }],
        null,
      ),
    );
    expect(fetchTimeOff).toHaveBeenCalledWith(null, expect.any(String));
  });
});

// --------------------------------------------------------------- settings
describe('SettingsScreen', () => {
  it('validates like the database checks', async () => {
    await renderWithProviders(<SettingsScreen />);
    await screen.findByLabelText('Timezone (IANA)');
    await type('Timezone (IANA)', 'Mars/Base');
    await type('Currency (ISO code)', 'US');
    await type('Booking window (days ahead, 1–90)', '120');
    await press('Save settings');
    expect(await screen.findByText('Use an IANA name like Asia/Beirut.')).toBeTruthy();
    expect(screen.getByText('Use a 3-letter ISO code like USD or QAR.')).toBeTruthy();
    expect(screen.getByText('Between 1 and 90.')).toBeTruthy();
    expect(updateSalonSettings).not.toHaveBeenCalled();
  });

  it('warns before a timezone or currency change, then saves', async () => {
    jest.mocked(confirmAsync).mockResolvedValue(true);
    jest.mocked(updateSalonSettings).mockResolvedValue(undefined);
    await renderWithProviders(<SettingsScreen />);
    await screen.findByLabelText('Timezone (IANA)');
    await type('Timezone (IANA)', 'Asia/Qatar');
    await type('Currency (ISO code)', 'qar');
    await type('Minimum notice (minutes, 0–1440)', '180');
    await press('Save settings');

    await waitFor(() =>
      expect(updateSalonSettings).toHaveBeenCalledWith({
        name: 'Test Salon',
        phone: '+961 1 234 567',
        timezone: 'Asia/Qatar',
        currency: 'QAR',
        bookingWindowDays: 14,
        minLeadMinutes: 180,
        cancellationCutoffMinutes: 120,
      }),
    );
    expect(confirmAsync).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Settings saved. They apply to the next booking.')).toBeTruthy();
  });

  it('does not save if the admin backs out of the warning', async () => {
    jest.mocked(confirmAsync).mockResolvedValue(false);
    await renderWithProviders(<SettingsScreen />);
    await screen.findByLabelText('Timezone (IANA)');
    await type('Timezone (IANA)', 'Asia/Qatar');
    await press('Save settings');
    await waitFor(() => expect(confirmAsync).toHaveBeenCalled());
    expect(updateSalonSettings).not.toHaveBeenCalled();
  });
});
