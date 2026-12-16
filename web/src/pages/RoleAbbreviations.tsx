import { useEffect, useMemo, useState } from 'react'
import { Check, CircleAlert, LoaderCircle, RotateCcw, Search } from 'lucide-react'
import { api, type RoleAbbreviation } from '@/api'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { plural } from '@/lib/format'

/**
 * Settings > Role Abbreviations: what each role prints as on name badges.
 * Lists every role on the volunteer list and every role with a built-in
 * abbreviation. A blank abbreviation prints the full role.
 */
export function RoleAbbreviations() {
  const [roles, setRoles] = useState<RoleAbbreviation[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  function load() {
    return api
      .roleAbbreviations()
      .then(setRoles)
      .catch((e: Error) => setError(e.message))
  }

  useEffect(() => {
    void load()
  }, [])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (roles ?? []).filter(
      (r) => !q || r.role.toLowerCase().includes(q) || r.abbreviation.toLowerCase().includes(q),
    )
  }, [roles, query])

  /** Saves what a role prints as; the default is stored as "no change". */
  async function save(row: RoleAbbreviation, abbreviation: string) {
    const value = abbreviation.trim()
    const isDefault = value === (row.default_abbreviation ?? '')
    setError(null)
    await api.setRoleAbbreviation(row.role, isDefault ? null : value)
    await load()
  }

  if (!roles) return error ? <ErrorAlert message={error} /> : null

  return (
    <div className="flex min-h-0 max-w-4xl flex-1 flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        What each role prints as on name badges. Leave it blank to print the full role. A role
        written “A / B” is for volunteers who hold both roles. Changes save when you leave the box
        or press Enter.
      </p>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search roles"
            aria-label="Search roles"
            className="bg-card pl-8 dark:bg-card"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <p className="text-sm text-muted-foreground">{plural(roles.length, 'role')}</p>
      </div>

      {error && <ErrorAlert message={error} />}

      <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
        <Table containerClassName="min-h-0 overflow-auto">
          <TableHeader>
            <TableRow>
              <StickyHead>Role</StickyHead>
              <StickyHead className="w-24">Volunteers</StickyHead>
              <StickyHead className="w-72">Prints as</StickyHead>
              <StickyHead className="w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  {roles.length === 0
                    ? 'No roles yet. Upload a volunteer list to see its roles.'
                    : `No roles match “${query.trim()}”.`}
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.role}>
                <TableCell className="font-medium whitespace-normal">{row.role}</TableCell>
                <TableCell className="text-muted-foreground">{row.volunteer_count || '—'}</TableCell>
                <TableCell className="py-1.5">
                  <AbbreviationInput row={row} onSave={(value) => save(row, value)} onError={setError} />
                </TableCell>
                <TableCell>
                  {row.customized ? (
                    <div className="flex items-center gap-1">
                      <Badge variant="secondary">Changed</Badge>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        title={
                          row.default_abbreviation
                            ? `Reset to the default, “${row.default_abbreviation}”`
                            : 'Reset to the default: the full role'
                        }
                        aria-label={`Reset ${row.role} to its default`}
                        onClick={() =>
                          api
                            .setRoleAbbreviation(row.role, null)
                            .then(load)
                            .catch((e: Error) => setError(e.message))
                        }
                      >
                        <RotateCcw />
                      </Button>
                    </div>
                  ) : (
                    row.default_abbreviation && <Badge variant="outline">Default</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

function AbbreviationInput({
  row,
  onSave,
  onError,
}: {
  row: RoleAbbreviation
  onSave: (value: string) => Promise<void>
  onError: (message: string) => void
}) {
  const [draft, setDraft] = useState(row.abbreviation)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')

  // Follows the saved value when it changes, e.g. after a reset.
  const [saved, setSaved] = useState(row.abbreviation)
  if (saved !== row.abbreviation) {
    setSaved(row.abbreviation)
    setDraft(row.abbreviation)
  }

  async function commit() {
    if (draft.trim() === row.abbreviation) return
    setState('saving')
    try {
      await onSave(draft)
      setState('saved')
      setTimeout(() => setState('idle'), 1500)
    } catch (e) {
      setState('idle')
      onError((e as Error).message)
    }
  }

  return (
    <div className="relative">
      <Input
        value={draft}
        placeholder={row.role}
        aria-label={`What ${row.role} prints as`}
        className="pr-8"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setDraft(row.abbreviation)
            e.currentTarget.blur()
          }
        }}
      />
      <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2">
        {state === 'saving' && <LoaderCircle className="size-4 animate-spin text-muted-foreground" />}
        {state === 'saved' && <Check className="size-4 text-green-500" />}
      </span>
    </div>
  )
}

function StickyHead({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    // Stays at the top while the rows scroll; the shadow stands in for the border.
    <TableHead className={`sticky top-0 z-10 bg-card shadow-[inset_0_-1px_0_var(--border)] ${className ?? ''}`}>
      {children}
    </TableHead>
  )
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}
