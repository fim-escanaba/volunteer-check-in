import { useEffect, useMemo, useState } from 'react'
import { CircleAlert, Search } from 'lucide-react'
import { api, type RadioCheckout as Checkout, type Volunteer } from '@/api'
import { Alert, AlertDescription } from '@/components/ui/alert'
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
import { formatDateTime, plural } from '@/lib/format'
import { cn } from '@/lib/utils'

const COLUMNS = ['Name', 'Role', 'Channel', 'Radio', 'Status', '']

function isOut(v: Volunteer): boolean {
  return v.radio_checkout !== null && v.radio_checkout.returned_at === null
}

function matches(v: Volunteer, query: string): boolean {
  return [
    `${v.first_name} ${v.last_name}`,
    v.last_name,
    v.role,
    v.radio_checkout?.radio_number,
  ].some((field) => field?.toLowerCase().includes(query))
}

/**
 * Radio Checkout: handing radios to volunteers and taking them back. Lists
 * volunteers whose role gets a radio and anyone who has had one; searching
 * finds everyone, so a radio can go to any volunteer.
 */
export function RadioCheckout() {
  const [volunteers, setVolunteers] = useState<Volunteer[] | null>(null)
  const [hasList, setHasList] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [outOnly, setOutOnly] = useState(false)

  useEffect(() => {
    api
      .volunteers()
      .then((data) => {
        setHasList(data.list !== null)
        setVolunteers(data.volunteers)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  const all = volunteers ?? []
  const outCount = all.filter(isOut).length
  const radioCount = all.filter((v) => v.radio_channel !== null).length

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (volunteers ?? []).filter((v) => {
      if (outOnly && !isOut(v)) return false
      if (q) return matches(v, q)
      return v.radio_channel !== null || v.radio_checkout !== null
    })
  }, [volunteers, query, outOnly])

  function replace(updated: Volunteer) {
    setVolunteers((vs) => vs?.map((v) => (v.id === updated.id ? updated : v)) ?? null)
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    )
  }
  if (!volunteers) return null

  if (!hasList) {
    return (
      <div className="rounded-xl border bg-card p-10 text-center text-muted-foreground">
        No volunteer list has been uploaded yet. An admin can upload one in Settings.
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search all volunteers or radio numbers"
            aria-label="Search all volunteers or radio numbers"
            className="bg-card pl-8 dark:bg-card"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>
        <Button
          variant={outOnly ? 'default' : 'outline'}
          aria-pressed={outOnly}
          onClick={() => setOutOnly((o) => !o)}
        >
          Only radios out
        </Button>
        <p className="ml-auto text-sm text-muted-foreground">
          {plural(outCount, 'radio')} out · {plural(radioCount, 'volunteer')} with a radio role
        </p>
      </div>

      <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
        <Table containerClassName="min-h-0 overflow-auto">
          <TableHeader>
            <TableRow>
              {COLUMNS.map((label, i) => (
                <TableHead
                  key={i}
                  className="sticky top-0 z-10 bg-card shadow-[inset_0_-1px_0_var(--border)]"
                >
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={COLUMNS.length} className="h-24 text-center text-muted-foreground">
                  {query.trim()
                    ? `No volunteers match “${query.trim()}”.`
                    : outOnly
                      ? 'No radios are out.'
                      : 'No volunteers have a radio role. Search to hand a radio to anyone.'}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((v) => <RadioRow key={v.id} volunteer={v} onChange={replace} />)
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

function RadioRow({
  volunteer: v,
  onChange,
}: {
  volunteer: Volunteer
  onChange: (updated: Volunteer) => void
}) {
  const [number, setNumber] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const name = `${v.first_name} ${v.last_name}`
  const checkout = v.radio_checkout
  const out = isOut(v)

  async function run(action: () => Promise<Volunteer>) {
    setBusy(true)
    try {
      onChange(await action())
      setError(undefined)
      setNumber('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const checkOut = () => {
    if (number.trim()) void run(() => api.checkOutRadio(v.id, number.trim()))
  }

  return (
    <TableRow>
      <TableCell className="font-medium">{name}</TableCell>
      <TableCell className="max-w-56 min-w-36 whitespace-normal">{v.role}</TableCell>
      <TableCell>
        {v.radio_channel !== null ? (
          `Ch ${v.radio_channel}`
        ) : (
          <span className="text-muted-foreground" title="This volunteer's role doesn't get a radio">
            None
          </span>
        )}
      </TableCell>
      <TableCell className="py-1">
        {out ? (
          <span className="font-semibold">#{checkout?.radio_number}</span>
        ) : (
          <Input
            aria-label={`Radio number for ${name}`}
            aria-invalid={error !== undefined}
            placeholder="Radio #"
            maxLength={20}
            value={number}
            disabled={busy}
            onChange={(e) => setNumber(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') checkOut()
            }}
            className="h-8 w-24"
          />
        )}
      </TableCell>
      <TableCell className="whitespace-normal">
        {checkout && <Status checkout={checkout} out={out} />}
        {!checkout && <span className="text-muted-foreground">Not checked out</span>}
        {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      </TableCell>
      <TableCell className="text-right">
        {out ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void run(() => api.returnRadio(v.id))}
          >
            Return
          </Button>
        ) : (
          <Button size="sm" disabled={busy || !number.trim()} onClick={checkOut}>
            Check out
          </Button>
        )}
      </TableCell>
    </TableRow>
  )
}

function Status({ checkout, out }: { checkout: Checkout; out: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          'inline-flex h-6 items-center rounded-md px-2 text-xs font-semibold text-white',
          out ? 'bg-amber-600' : 'bg-green-600',
        )}
      >
        {out ? 'Out' : 'Returned'}
      </span>
      <span className="text-xs text-muted-foreground">
        {out
          ? `since ${formatDateTime(checkout.checked_out_at, { weekday: true })} by ${checkout.checked_out_by}`
          : `#${checkout.radio_number}, ${formatDateTime(checkout.returned_at ?? '', { weekday: true })} to ${checkout.returned_by}`}
      </span>
    </div>
  )
}
