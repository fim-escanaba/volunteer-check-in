import { useEffect, useState } from 'react'
import { CircleAlert, Trash2 } from 'lucide-react'
import { api, type EventNote } from '@/api'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime } from '@/lib/format'

/** The last name typed is remembered on this computer for the next note. */
const NAME_KEY = 'vci.notes.authorName'

/**
 * Shared event notes. Write in the blank area and add the note; each note is
 * stamped with the date, time and who wrote it. Newest first.
 */
export function Notes() {
  const [notes, setNotes] = useState<EventNote[] | null>(null)
  const [draft, setDraft] = useState('')
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .notes()
      .then(setNotes)
      .catch((e: Error) => setError(e.message))
  }, [])

  async function add() {
    if (!draft.trim() || saving) return
    setSaving(true)
    try {
      const note = await api.addNote(draft, name)
      localStorage.setItem(NAME_KEY, name.trim())
      setNotes((ns) => [note, ...(ns ?? [])])
      setDraft('')
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(note: EventNote) {
    if (!window.confirm(`Delete this note from ${formatDateTime(note.created_at)}?`)) return
    try {
      await api.deleteNote(note.id)
      setNotes((ns) => ns?.filter((n) => n.id !== note.id) ?? null)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <Card>
        <CardContent className="flex flex-col gap-3">
          <div className="flex max-w-xs flex-col gap-2">
            <Label htmlFor="note-name">Name</Label>
            <Input
              id="note-name"
              placeholder="Your name"
              autoComplete="name"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-transparent dark:bg-transparent"
            />
          </div>
          <Textarea
            aria-label="New note"
            placeholder="Write a note…"
            value={draft}
            maxLength={10000}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                void add()
              }
            }}
            className="min-h-40 resize-y bg-transparent text-base dark:bg-transparent"
          />
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              The date and time are added automatically. Ctrl+Enter to add.
            </p>
            <Button onClick={() => void add()} disabled={!draft.trim() || saving}>
              {saving ? 'Adding…' : 'Add note'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {notes?.length === 0 && (
        <p className="py-6 text-center text-muted-foreground">No notes yet.</p>
      )}

      {notes?.map((note) => (
        <Card key={note.id} className="gap-2 py-4">
          <CardContent className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <time dateTime={note.created_at} className="font-medium text-foreground">
                {formatDateTime(note.created_at, { weekday: true })}
              </time>
              {note.author_name ? (
                <span>
                  · <span className="text-foreground">{note.author_name}</span>
                  <span className="text-muted-foreground/70"> ({note.created_by})</span>
                </span>
              ) : (
                <span>· {note.created_by}</span>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto size-7"
                aria-label="Delete note"
                title="Delete note"
                onClick={() => void remove(note)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <p className="whitespace-pre-wrap break-words">{note.body}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
