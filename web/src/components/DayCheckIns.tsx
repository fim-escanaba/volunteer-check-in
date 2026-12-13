import { useState } from 'react'
import { Check, X } from 'lucide-react'
import type { DayCode, Volunteer } from '@/api'
import { EVENT_DAYS } from '@/lib/days'
import { cn } from '@/lib/utils'

/**
 * One box per event day. Greyed out on days the volunteer isn't scheduled;
 * otherwise red with an X until they're checked in for that day, then green
 * with a check. Clicking a scheduled day toggles its check-in.
 */
/** Check or X in a small circle, set apart from the label. */
export function StatusIcon({ icon: Icon }: { icon: typeof Check }) {
  return (
    <span className="grid size-4 place-items-center rounded-full bg-white/25">
      <Icon className="size-2.5" strokeWidth={3.5} />
    </span>
  )
}

export function DayCheckIns({
  volunteer,
  onToggle,
}: {
  volunteer: Volunteer
  onToggle: (day: DayCode, checkedIn: boolean) => Promise<void>
}) {
  const [busy, setBusy] = useState<DayCode | null>(null)
  const [error, setError] = useState<{ day: DayCode; message: string } | null>(null)
  const name = `${volunteer.first_name} ${volunteer.last_name}`

  async function toggle(day: DayCode, checkedIn: boolean) {
    setBusy(day)
    try {
      await onToggle(day, checkedIn)
      setError(null)
    } catch (e) {
      setError({ day, message: (e as Error).message })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex gap-1">
      {EVENT_DAYS.map((d) => {
        const scheduled = volunteer.scheduled_days.includes(d.code)
        const checkedIn = volunteer.checked_in_days.includes(d.code)
        const failed = error?.day === d.code

        if (!scheduled && !checkedIn) {
          return (
            <span
              key={d.code}
              title={`${d.name}: not scheduled`}
              aria-label={`${name}, ${d.name}: not scheduled`}
              className="inline-flex h-7 w-11 items-center justify-center rounded-md border border-dashed text-[11px] font-semibold text-muted-foreground/40"
            >
              {d.label}
            </span>
          )
        }

        const Icon = checkedIn ? Check : X
        return (
          <button
            key={d.code}
            type="button"
            disabled={busy === d.code}
            onClick={() => void toggle(d.code, !checkedIn)}
            aria-pressed={checkedIn}
            aria-label={`${name}, ${d.name}: ${checkedIn ? 'checked in' : 'not checked in'}`}
            title={
              failed
                ? `Not saved: ${error.message}`
                : checkedIn
                  ? `${d.name}: checked in. Click to undo.`
                  : `${d.name}: not checked in. Click to check in.`
            }
            className={cn(
              'inline-flex h-7 w-11 items-center justify-center gap-1 rounded-md border px-1 text-[11px] font-semibold text-white transition-colors disabled:opacity-60',
              checkedIn
                ? 'border-green-600 bg-green-600 hover:bg-green-700'
                : 'border-red-600 bg-red-600 hover:bg-red-700',
              failed && 'ring-2 ring-destructive/60',
            )}
          >
            {d.label}
            <StatusIcon icon={Icon} />
          </button>
        )
      })}
    </div>
  )
}
