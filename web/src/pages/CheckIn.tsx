import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, CircleAlert, Search } from 'lucide-react'
import { api, type DayCode, type Volunteer, type VolunteerList } from '@/api'
import { CoiButton } from '@/components/CoiButton'
import { NoteInput } from '@/components/NoteInput'
import { DayCheckIns } from '@/components/DayCheckIns'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { EVENT_DAYS } from '@/lib/days'
import { formatDateTime, plural } from '@/lib/format'
import { cn } from '@/lib/utils'

type SortKey =
  | 'first_name'
  | 'last_name'
  | 'pronouns'
  | 'role'
  | 'years'
  | 'shirt_size'
  | 'notes'
  | 'days'
  | 'radio'
  | 'coi'
type Sort = { key: SortKey; dir: 'asc' | 'desc' }

/** Columns in order. `wrap` lets a long label wrap onto two lines, at the given minimum width. */
const COLUMNS: { key: SortKey; label: string; wrap?: string }[] = [
  { key: 'first_name', label: 'First Name' },
  { key: 'last_name', label: 'Last Name' },
  { key: 'pronouns', label: 'Pronouns' },
  { key: 'role', label: 'Role' },
  { key: 'years', label: 'Years of Service', wrap: 'min-w-24' },
  { key: 'shirt_size', label: 'Shirt Size', wrap: 'min-w-20' },
  { key: 'notes', label: 'Notes' },
  { key: 'days', label: 'Scheduled Days' },
  { key: 'radio', label: 'Radio' },
  { key: 'coi', label: 'Conflict of Interest', wrap: 'min-w-28' },
]

const SHIRT_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', 'XXXL', '3XL', 'XXXXL', '4XL']

/** Sort value for a column. Text sorts alphabetically; blanks always sort last. */
function sortValue(v: Volunteer, key: SortKey): string | number | null {
  switch (key) {
    case 'shirt_size': {
      if (!v.shirt_size) return null
      const rank = SHIRT_ORDER.indexOf(v.shirt_size.trim().toUpperCase())
      return rank === -1 ? 100 : rank
    }
    case 'years':
      return v.years_of_service
    case 'radio':
      // Radio first, then by channel.
      return v.radio_channel ?? 100
    case 'coi':
      // Forms still needed first, then received; roles without a COI last.
      if (!v.needs_coi) return null
      return v.coi_confirmed ? 1 : 0
    case 'days': {
      // Earliest scheduled day first; Thu+Fri before Thu alone, etc.
      if (!EVENT_DAYS.some((d) => v.scheduled_days.includes(d.code))) return null
      return EVENT_DAYS.map((d) => (v.scheduled_days.includes(d.code) ? '0' : '1')).join('')
    }
    default:
      return v[key]?.trim() || null
  }
}

function compare(a: Volunteer, b: Volunteer, { key, dir }: Sort): number {
  const x = sortValue(a, key)
  const y = sortValue(b, key)
  if (x === null || y === null) {
    if (x === y) return 0
    return x === null ? 1 : -1
  }
  const order =
    typeof x === 'number' && typeof y === 'number'
      ? x - y
      : String(x).localeCompare(String(y), undefined, { sensitivity: 'base', numeric: true })
  return dir === 'asc' ? order : -order
}

function matches(v: Volunteer, query: string): boolean {
  const haystack = [
    v.first_name,
    v.last_name,
    `${v.first_name} ${v.last_name}`,
    v.pronouns,
    v.role,
    v.shirt_size,
    v.notes,
  ]
  return haystack.some((field) => field?.toLowerCase().includes(query))
}

/** Radio column: green YES with the channel on hover, or red NO. */
function RadioBadge({ channel }: { channel: number | null }) {
  const yes = channel !== null
  return (
    <span
      title={yes ? `Radio on channel ${channel}` : 'No radio'}
      className={cn(
        'inline-flex h-7 w-11 items-center justify-center rounded-md text-xs font-semibold text-white',
        yes ? 'bg-green-600' : 'bg-red-600',
      )}
    >
      {yes ? 'YES' : 'NO'}
    </span>
  )
}

export function CheckIn() {
  const [list, setList] = useState<VolunteerList | null>(null)
  const [volunteers, setVolunteers] = useState<Volunteer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>({ key: 'last_name', dir: 'asc' })

  useEffect(() => {
    api
      .volunteers()
      .then((data) => {
        setList(data.list)
        setVolunteers(data.volunteers)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = (volunteers ?? []).filter((v) => !q || matches(v, q))
    // Ties fall back to last name, then first name.
    return filtered.sort(
      (a, b) =>
        compare(a, b, sort) ||
        compare(a, b, { key: 'last_name', dir: 'asc' }) ||
        compare(a, b, { key: 'first_name', dir: 'asc' }),
    )
  }, [volunteers, query, sort])

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }))
  }

  function replace(updated: Volunteer) {
    setVolunteers((vs) => vs?.map((v) => (v.id === updated.id ? updated : v)) ?? null)
  }

  async function saveNotes(id: number, notes: string) {
    replace(await api.updateNotes(id, notes))
  }

  async function setCoi(id: number, confirmed: boolean) {
    replace(await api.setCoi(id, confirmed))
  }

  async function setDayCheckIn(id: number, day: DayCode, checkedIn: boolean) {
    replace(await api.setDayCheckIn(id, day, checkedIn))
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

  if (!list) {
    return (
      <div className="rounded-xl border bg-card p-10 text-center text-muted-foreground">
        No volunteer list has been uploaded yet. An admin can upload one in Settings.
      </div>
    )
  }

  return (
    // Fills the page; only the table body scrolls, under its sticky header row.
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search volunteers"
            aria-label="Search volunteers"
            className="bg-card pl-8 dark:bg-card"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>
        <p className="text-sm text-muted-foreground">
          {query.trim()
            ? `${rows.length} of ${plural(volunteers.length, 'volunteer')}`
            : plural(volunteers.length, 'volunteer')}
        </p>
        <p className="ml-auto text-sm text-muted-foreground" title={list.filename}>
          List uploaded {formatDateTime(list.uploaded_at)}
        </p>
      </div>

      <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
        <Table containerClassName="min-h-0 overflow-auto">
          <TableHeader>
            <TableRow>
              {COLUMNS.map((col) => {
                const active = sort.key === col.key
                const Icon = active ? (sort.dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown
                return (
                  <TableHead
                    key={col.key}
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    // Sticky: stays at the top while the rows scroll. The shadow
                    // stands in for the row border, which doesn't stick.
                    className={cn(
                      'sticky top-0 z-10 bg-card shadow-[inset_0_-1px_0_var(--border)]',
                      col.wrap && ['whitespace-normal', col.wrap],
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="-mx-2 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-left hover:bg-muted"
                    >
                      {col.label}
                      <Icon
                        className={cn(
                          'shrink-0',
                          active ? 'size-3.5' : 'size-3.5 text-muted-foreground/60',
                        )}
                      />
                    </button>
                  </TableHead>
                )
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={COLUMNS.length} className="h-24 text-center text-muted-foreground">
                  No volunteers match “{query.trim()}”.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="font-medium">{v.first_name}</TableCell>
                  <TableCell className="font-medium">{v.last_name}</TableCell>
                  <TableCell className="text-muted-foreground">{v.pronouns}</TableCell>
                  <TableCell className="max-w-56 min-w-36 whitespace-normal">{v.role}</TableCell>
                  <TableCell>{v.years_of_service}</TableCell>
                  <TableCell>{v.shirt_size}</TableCell>
                  <TableCell className="py-1">
                    <NoteInput
                      value={v.notes}
                      label={`Notes for ${v.first_name} ${v.last_name}`}
                      onSave={(notes) => saveNotes(v.id, notes)}
                    />
                  </TableCell>
                  <TableCell>
                    <DayCheckIns
                      volunteer={v}
                      onToggle={(day, checkedIn) => setDayCheckIn(v.id, day, checkedIn)}
                    />
                  </TableCell>
                  <TableCell>
                    <RadioBadge channel={v.radio_channel} />
                  </TableCell>
                  <TableCell>
                    {v.needs_coi && (
                      <CoiButton
                        confirmed={v.coi_confirmed}
                        name={`${v.first_name} ${v.last_name}`}
                        onChange={(confirmed) => setCoi(v.id, confirmed)}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
