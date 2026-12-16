/**
 * Friendly messages for the stable error codes raised by the booking
 * functions in Postgres (book_appointment, cancel_appointment, add_time_off,
 * set_working_hours). See SPEC.md §5.
 * Numbers in messages come from salon_settings, never from constants here.
 */

export const BOOKING_ERROR_CODES = [
  'SLOT_UNAVAILABLE',
  'OUTSIDE_WORKING_HOURS',
  'TOO_SOON',
  'OUT_OF_WINDOW',
  'PAST_CUTOFF',
  'INVALID_SERVICES',
  'INVALID_BARBER',
  'INVALID_TIME',
  'ALREADY_BOOKED',
  'NOT_FOUND',
  'NOT_CANCELLABLE',
  'NOT_ALLOWED',
  // Admin schedule functions (add_time_off, set_working_hours)
  'TIME_OFF_CONFLICT',
  'TIME_OFF_OVERLAP',
  'INVALID_PERIOD',
  'INVALID_HOURS',
] as const;

export type BookingErrorCode = (typeof BOOKING_ERROR_CODES)[number];

/** The salon_settings values used in messages. */
export type MessageSettings = { minLeadMinutes: number; bookingWindowDays: number };

const MESSAGES: Record<BookingErrorCode, (s: MessageSettings) => string> = {
  SLOT_UNAVAILABLE: () => 'Sorry, that time was just taken.',
  OUTSIDE_WORKING_HOURS: () => 'That time is outside opening hours.',
  TOO_SOON: (s) => `Please book at least ${s.minLeadMinutes} minutes ahead.`,
  OUT_OF_WINDOW: (s) => `You can book up to ${s.bookingWindowDays} days ahead.`,
  PAST_CUTOFF: () => 'Please call the salon to cancel.',
  INVALID_SERVICES: () => 'One of the selected services is no longer available.',
  INVALID_BARBER: () => 'That barber is not available for booking.',
  INVALID_TIME: () => 'Please pick one of the offered times.',
  ALREADY_BOOKED: () => 'You already have an appointment at that time.',
  NOT_FOUND: () => 'That appointment could not be found.',
  NOT_CANCELLABLE: () => 'This appointment can no longer be cancelled.',
  NOT_ALLOWED: () => "You don't have permission to do that.",
  TIME_OFF_CONFLICT: () =>
    'This time overlaps existing bookings. Cancel them first, then add the block.',
  TIME_OFF_OVERLAP: () => 'This overlaps time off that is already blocked.',
  INVALID_PERIOD: () => 'Please choose an end time after the start time.',
  INVALID_HOURS: () => 'Please check the hours: each day needs an end after its start.',
};

const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

/** The booking error code in a Supabase/PostgREST error, or null. */
export function bookingErrorCode(error: unknown): BookingErrorCode | null {
  if (typeof error !== 'object' || error === null || !('message' in error)) return null;
  const message = (error as { message: unknown }).message;
  return BOOKING_ERROR_CODES.find((code) => code === message) ?? null;
}

/** A message to show the user for an error from a booking function. */
export function bookingErrorMessage(error: unknown, settings: MessageSettings): string {
  const code = bookingErrorCode(error);
  return code ? MESSAGES[code](settings) : GENERIC_MESSAGE;
}
