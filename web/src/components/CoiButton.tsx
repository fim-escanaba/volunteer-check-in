import { useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * Toggle for whether a volunteer's conflict of interest (COI) form has been
 * received: red "Needed" until it's marked, then green "Received".
 */
export function CoiButton({
  confirmed,
  name,
  onChange,
}: {
  confirmed: boolean
  /** Volunteer's name, for the accessible label. */
  name: string
  onChange: (confirmed: boolean) => Promise<void>
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function toggle() {
    setSaving(true)
    try {
      await onChange(!confirmed)
      setError(undefined)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={saving}
      aria-pressed={confirmed}
      aria-label={`COI form for ${name}: ${confirmed ? 'received' : 'needed'}`}
      title={
        error
          ? `Not saved: ${error}`
          : confirmed
            ? 'COI received. Click to mark as needed.'
            : 'Needs COI. Click to mark as received.'
      }
      className={cn(
        'inline-flex h-7 w-20 items-center justify-center rounded-md border text-xs font-semibold transition-colors disabled:opacity-60',
        confirmed
          ? 'border-green-600 bg-green-600 text-white hover:bg-green-700'
          : 'border-red-600 bg-red-600 text-white hover:bg-red-700',
        error && 'ring-2 ring-destructive/60',
      )}
    >
      {confirmed ? 'Received' : 'Needed'}
    </button>
  )
}
