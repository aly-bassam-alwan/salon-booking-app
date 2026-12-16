import { useAllBarbers } from '@/features/admin/queries';
import { ScheduleScreen } from '@/features/schedule/screens/schedule-screen';

/** Admin overview: every barber's day, or one barber (SPEC §7). */
export default function AdminToday() {
  const barbers = useAllBarbers();
  const filters = (barbers.data ?? [])
    .filter((b) => b.isActive)
    .map((b) => ({ id: b.id, name: b.displayName }));
  return (
    <ScheduleScreen
      title="Today"
      barbers={filters}
      appointmentHref={(id) => `/admin/appointment/${id}`}
    />
  );
}
