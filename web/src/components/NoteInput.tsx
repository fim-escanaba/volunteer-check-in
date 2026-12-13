import { useRef, useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

/**
 * Inline multi-line note editor that grows with its content. Enter adds a new
 * line; the note saves when the field loses focus or on Ctrl+Enter. Escape
 * discards the edit.
 */
export function NoteInput({
  value,
  label,
  onSave,
}: {
  value: string | null
  /** Accessible label, e.g. "Notes for Sam Rivera". */
  label: string
  onSave: (notes: string) => Promise<void>
}) {
  const saved = value ?? ''
  const [draft, setDraft] = useState(saved)
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle')
  const [error, setError] = useState<string>()
  // Set by Escape so the blur that follows discards instead of saving.
  const cancelled = useRef(false)

  // Pick up changes made elsewhere (e.g. a refresh) while not editing.
  const [lastSaved, setLastSaved] = useState(saved)
  if (saved !== lastSaved) {
    setLastSaved(saved)
    setDraft(saved)
  }

  async function commit() {
    if (cancelled.current) {
      cancelled.current = false
      setDraft(saved)
      setStatus('idle')
      return
    }
    if (draft.trim() === saved.trim()) {
      setDraft(saved)
      return
    }
    setStatus('saving')
    try {
      await onSave(draft)
      setStatus('idle')
      setError(undefined)
    } catch (e) {
      setStatus('error')
      setError((e as Error).message)
    }
  }

  return (
    <Textarea
      aria-label={label}
      title={status === 'error' ? `Not saved: ${error}` : undefined}
      aria-invalid={status === 'error'}
      placeholder="Add a note"
      rows={1}
      value={draft}
      maxLength={2000}
      disabled={status === 'saving'}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.currentTarget.blur()
        if (e.key === 'Escape') {
          cancelled.current = true
          e.currentTarget.blur()
        }
      }}
      className={cn(
        'min-h-8 w-44 resize-none bg-transparent py-1.5 whitespace-pre-wrap dark:bg-transparent',
        !draft && 'border-transparent hover:border-input focus-visible:border-ring',
      )}
    />
  )
}
