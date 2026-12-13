import type { DayCode } from '@/api'

/** The event days, in order, with their box labels. */
export const EVENT_DAYS: { code: DayCode; label: string; name: string }[] = [
  { code: 'wed', label: 'W', name: 'Wednesday' },
  { code: 'thu', label: 'TH', name: 'Thursday' },
  { code: 'fri', label: 'F', name: 'Friday' },
  { code: 'sat', label: 'S', name: 'Saturday' },
]
