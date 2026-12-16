import { createContext, use, useReducer, type ReactNode } from 'react';

import type { BookingResult, Service } from './api';

/**
 * The booking in progress, shared by the steps of the booking stack
 * (services → barber → time → confirm → success). Pure reducer + context.
 *
 * Changing anything a slot depends on (services = duration, barber, date)
 * clears the chosen slot, so a stale time can never be submitted.
 */

export type BarberChoice = { kind: 'any' } | { kind: 'barber'; id: string };

export type BookingDraft = {
  serviceIds: string[];
  barber: BarberChoice | null;
  /** Salon-local date "YYYY-MM-DD". */
  date: string | null;
  /** ISO instant of the chosen start time. */
  startsAt: string | null;
  note: string;
  /** A message for the time screen, e.g. after "slot just taken". */
  notice: string | null;
  /** Set after a successful booking, for the success screen. */
  result: BookingResult | null;
};

export const emptyDraft: BookingDraft = {
  serviceIds: [],
  barber: null,
  date: null,
  startsAt: null,
  note: '',
  notice: null,
  result: null,
};

export type DraftAction =
  | { type: 'toggleService'; id: string }
  | { type: 'setBarber'; barber: BarberChoice }
  | { type: 'setDate'; date: string }
  | { type: 'setSlot'; startsAt: string }
  | { type: 'setNote'; note: string }
  | { type: 'slotTaken'; message: string }
  | { type: 'clearNotice' }
  | { type: 'booked'; result: BookingResult }
  | { type: 'reset' };

export function draftReducer(state: BookingDraft, action: DraftAction): BookingDraft {
  switch (action.type) {
    case 'toggleService': {
      const selected = state.serviceIds.includes(action.id);
      return {
        ...state,
        serviceIds: selected
          ? state.serviceIds.filter((id) => id !== action.id)
          : [...state.serviceIds, action.id],
        startsAt: null,
      };
    }
    case 'setBarber':
      return { ...state, barber: action.barber, startsAt: null };
    case 'setDate':
      return state.date === action.date ? state : { ...state, date: action.date, startsAt: null };
    case 'setSlot':
      return { ...state, startsAt: action.startsAt, notice: null };
    case 'setNote':
      return { ...state, note: action.note };
    case 'slotTaken':
      return { ...state, startsAt: null, notice: action.message };
    case 'clearNotice':
      return { ...state, notice: null };
    case 'booked':
      return { ...emptyDraft, result: action.result };
    case 'reset':
      return emptyDraft;
  }
}

/** The selected services in the salon's order, with totals (SPEC §3.1). */
export function selectedServices(
  services: readonly Service[],
  serviceIds: readonly string[],
): { services: Service[]; durationMinutes: number; priceMinor: number } {
  const picked = services.filter((s) => serviceIds.includes(s.id));
  return {
    services: picked,
    durationMinutes: picked.reduce((sum, s) => sum + s.durationMinutes, 0),
    priceMinor: picked.reduce((sum, s) => sum + s.priceMinor, 0),
  };
}

type DraftContextValue = { draft: BookingDraft; dispatch: (action: DraftAction) => void };

const DraftContext = createContext<DraftContextValue | null>(null);

export function BookingDraftProvider({
  children,
  initial = emptyDraft,
}: {
  children: ReactNode;
  initial?: BookingDraft;
}) {
  const [draft, dispatch] = useReducer(draftReducer, initial);
  return <DraftContext value={{ draft, dispatch }}>{children}</DraftContext>;
}

export function useBookingDraft(): DraftContextValue {
  const value = use(DraftContext);
  if (!value) throw new Error('useBookingDraft must be used inside <BookingDraftProvider>.');
  return value;
}
