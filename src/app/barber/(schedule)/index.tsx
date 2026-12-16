import { ScheduleScreen } from '@/features/schedule/screens/schedule-screen';

/** The barber's own day (SPEC §7). */
export default function BarberSchedule() {
  return (
    <ScheduleScreen title="My schedule" appointmentHref={(id) => `/barber/appointment/${id}`} />
  );
}
