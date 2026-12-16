import { useEffect, useMemo, useState } from 'react'
import { CircleAlert, RotateCcw, Search } from 'lucide-react'
import { api, type RadioRole } from '@/api'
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
import { cn } from '@/lib/utils'

const MAX_CHANNEL = 99

/**
 * Settings > Radio Allocation: which roles get a radio, and on which channel.
 * Shown on the Check-In page's Radio column. Lists every role on the
 * volunteer list and every role that gets a radio by default.
 */
export function RadioAllocation() {
  const [roles, setRoles] = useState<RadioRole[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  function load() {
    return api
      .radioRoles()
      .then(setRoles)
      .catch((e: Error) => setError(e.message))
  }

  useEffect(() => {
    void load()
  }, [])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (roles ?? []).filter((r) => !q || r.role.toLowerCase().includes(q))
  }, [roles, query])

  const withRadio = (roles ?? []).filter((r) => r.channel !== null)
  const radioCount = withRadio.reduce((sum, r) => sum + r.volunteer_count, 0)

  /** Saves a role's radio; matching the default is stored as "no change". */
  async function save(row: RadioRole, channel: number | null) {
    setError(null)
    // Shown at once; the server's list replaces it.
    setRoles((rs) => rs?.map((r) => (r.role === row.role ? { ...r, channel } : r)) ?? null)
    try {
      if (channel === row.default_channel) await api.resetRadioRole(row.role)
      else await api.setRadioRole(row.role, channel)
    } catch (e) {
      setError((e as Error).message)
    }
    await load()
  }

  if (!roles) return error ? <ErrorAlert message={error} /> : null

  return (
    <div className="flex min-h-0 max-w-4xl flex-1 flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Which roles get a radio, and on which channel. This is what the Radio column on the
        Check-In page shows; a volunteer with several radio roles gets the lowest channel.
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
        <p className="text-sm text-muted-foreground">
          {plural(withRadio.length, 'role')} with a radio, held by {plural(radioCount, 'volunteer')}
        </p>
      </div>

      {error && <ErrorAlert message={error} />}

      <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
        <Table containerClassName="min-h-0 overflow-auto">
          <TableHeader>
            <TableRow>
              <StickyHead>Role</StickyHead>
              <StickyHead className="w-24">Volunteers</StickyHead>
              <StickyHead className="w-36">Radio</StickyHead>
              <StickyHead className="w-28">Channel</StickyHead>
              <StickyHead className="w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  No roles match “{query.trim()}”.
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <TableRow key={row.role}>
                <TableCell className="font-medium whitespace-normal">{row.role}</TableCell>
                <TableCell className="text-muted-foreground">{row.volunteer_count || '—'}</TableCell>
                <TableCell>
                  <YesNo
                    label={`Radio for ${row.role}`}
                    value={row.channel !== null}
                    onChange={(yes) => void save(row, yes ? (row.default_channel ?? 1) : null)}
                  />
                </TableCell>
                <TableCell className="py-1.5">
                  {row.channel !== null && (
                    <ChannelInput
                      key={row.channel}
                      label={`Radio channel for ${row.role}`}
                      value={row.channel}
                      onChange={(channel) => void save(row, channel)}
                    />
                  )}
                </TableCell>
                <TableCell>
                  {row.customized && (
                    <div className="flex items-center gap-1">
                      <Badge variant="secondary">Changed</Badge>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        title={
                          row.default_channel
                            ? `Reset to the default: channel ${row.default_channel}`
                            : 'Reset to the default: no radio'
                        }
                        aria-label={`Reset ${row.role} to its default`}
                        onClick={() =>
                          api
                            .resetRadioRole(row.role)
                            .then(load)
                            .catch((e: Error) => setError(e.message))
                        }
                      >
                        <RotateCcw />
                      </Button>
                    </div>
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

/** A two-button Yes / No switch, green for yes like the Check-In page's Radio column. */
function YesNo({ label, value, onChange }: { label: string; value: boolean; onChange: (yes: boolean) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border p-0.5">
      {[true, false].map((option) => (
        <button
          key={String(option)}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => value !== option && onChange(option)}
          className={cn(
            'h-6 w-11 rounded text-xs font-semibold',
            value === option
              ? option
                ? 'bg-green-600 text-white'
                : 'bg-red-600 text-white'
              : 'text-muted-foreground hover:bg-muted',
          )}
        >
          {option ? 'YES' : 'NO'}
        </button>
      ))}
    </div>
  )
}

/** The channel number, saved when you leave the box or press Enter. */
function ChannelInput({ label, value, onChange }: { label: string; value: number; onChange: (channel: number) => void }) {
  const [text, setText] = useState(String(value))

  function commit() {
    const n = Number(text)
    if (Number.isInteger(n) && n >= 1 && n <= MAX_CHANNEL) {
      if (n !== value) onChange(n)
    } else {
      setText(String(value))
    }
  }

  return (
    <Input
      type="number"
      inputMode="numeric"
      min={1}
      max={MAX_CHANNEL}
      aria-label={label}
      className="h-8 w-20"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
    />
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
