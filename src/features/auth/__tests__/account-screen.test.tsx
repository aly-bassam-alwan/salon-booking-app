import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { renderWithProviders } from '@/test-utils/render';

import { AccountScreen } from '../screens/account-screen';

const mockSignOut = jest.fn();
jest.mock('../auth-provider', () => ({
  useAuth: () => ({
    session: { user: { id: 'user-1', email: 'sam@example.com' } },
    role: 'customer',
    signOut: mockSignOut,
  }),
}));

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const mockFetchProfile = jest.fn();
const mockUpdateProfile = jest.fn();
// The hooks close over the module's own fetch/update, so swap the hooks for
// ones that call the mocks (schema stays real).
jest.mock('../profile', () => {
  const actual = jest.requireActual('../profile');
  const { useMutation, useQuery } = jest.requireActual('@tanstack/react-query');
  return {
    ...actual,
    useProfile: (id: string) =>
      useQuery({ queryKey: ['profile', id], queryFn: () => mockFetchProfile(id) }),
    useUpdateProfile: (id: string) =>
      useMutation({ mutationFn: (v: unknown) => mockUpdateProfile(id, v) }),
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockFetchProfile.mockResolvedValue({ fullName: 'Sam Customer', phone: null });
  mockUpdateProfile.mockResolvedValue(undefined);
});

describe('AccountScreen', () => {
  it('shows who is signed in and their saved name', async () => {
    await renderWithProviders(<AccountScreen />);
    expect(screen.getByText('sam@example.com')).toBeTruthy();
    expect(screen.getByText('Signed in as customer')).toBeTruthy();
    expect(await screen.findByDisplayValue('Sam Customer')).toBeTruthy();
  });

  it('saves a trimmed name and phone', async () => {
    await renderWithProviders(<AccountScreen />);
    await screen.findByDisplayValue('Sam Customer');
    await fireEvent.changeText(
      screen.getByLabelText('Phone (so the salon can reach you)'),
      ' +961 70 123 456 ',
    );
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() =>
      expect(mockUpdateProfile).toHaveBeenCalledWith('user-1', {
        fullName: 'Sam Customer',
        phone: '+961 70 123 456',
      }),
    );
    expect(await screen.findByText('Saved.')).toBeTruthy();
  });

  it('rejects an empty name and a bad phone number', async () => {
    await renderWithProviders(<AccountScreen />);
    await screen.findByDisplayValue('Sam Customer');
    await fireEvent.changeText(screen.getByLabelText('Name'), '  ');
    await fireEvent.changeText(
      screen.getByLabelText('Phone (so the salon can reach you)'),
      'call me',
    );
    await fireEvent.press(screen.getByText('Save'));
    expect(await screen.findByText('Please enter your name.')).toBeTruthy();
    expect(screen.getByText('Please enter a valid phone number.')).toBeTruthy();
    expect(mockUpdateProfile).not.toHaveBeenCalled();
  });

  it('says so when saving fails', async () => {
    mockUpdateProfile.mockRejectedValue(new Error('boom'));
    await renderWithProviders(<AccountScreen />);
    await screen.findByDisplayValue('Sam Customer');
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Sam C');
    await fireEvent.press(screen.getByText('Save'));
    expect(await screen.findByText('Could not save. Please try again.')).toBeTruthy();
  });

  it('signs out', async () => {
    mockSignOut.mockResolvedValue(undefined);
    await renderWithProviders(<AccountScreen />);
    await fireEvent.press(screen.getByText('Sign out'));
    expect(mockSignOut).toHaveBeenCalled();
  });
});
