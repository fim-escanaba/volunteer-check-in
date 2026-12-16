import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  CircleAlert,
  Eye,
  EyeOff,
  Grid2x2Check,
  IdCard,
  PenLine,
  Plus,
  Printer,
  Search,
  X,
} from 'lucide-react'
import {
  api,
  sponsorLogoUrl,
  type RoleAbbreviation,
  type SponsorLogo,
  type User,
  type Volunteer,
} from '@/api'
import { Combobox } from '@/components/Combobox'
import { SponsorLogoCard } from '@/components/SponsorLogoCard'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { COLUMNS, LABELS_PER_SHEET, type Nudge } from '@/lib/avery5163'
import {
  alignmentTestPdf,
  badgeName,
  badgesPdf,
  BUILT_IN_LOGO_URL,
  fetchImage,
  openPdfTab,
  showPdf,
  type Badge,
} from '@/lib/badgePdf'
import { abbreviationMap, badgeTitle, type Abbreviations } from '@/lib/badgeRoles'
import { plural } from '@/lib/format'
import { cn } from '@/lib/utils'

/** The printer correction is remembered on this computer, since it depends on its printer. */
const NUDGE_KEY = 'vci.badges.nudge'
const MAX_NUDGE = 0.5
/** Whether printed badges are hidden, remembered on this computer. */
const HIDE_PRINTED_KEY = 'vci.badges.hidePrinted'

/** What's typed in for a badge for someone not on the volunteer list. */
interface CustomEntry {
  firstName: string
  lastName: string
  pronouns: string | null
  /** As typed; abbreviated when printed. */
  role: string | null
}

interface CustomBadge extends CustomEntry {
  key: number
}

const EMPTY_FORM = { firstName: '', lastName: '', pronouns: '', role: '' }
const PRONOUN_OPTIONS = ['she/her/hers', 'he/him/his', 'they/them/theirs'].map((value) => ({ value }))

/** "Dec 15, 4:25 PM" in local time. */
function formatPrinted(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function loadNudge(): Nudge {
  try {
    const saved = JSON.parse(localStorage.getItem(NUDGE_KEY) ?? '') as Partial<Nudge>
    return { right: Number(saved.right) || 0, down: Number(saved.down) || 0 }
  } catch {
    return { right: 0, down: 0 }
  }
}

const compareText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })

/** A-Z by first name, then last name: the order the badges read in ("CODY W."). */
function byName(a: Volunteer, b: Volunteer): number {
  return compareText(a.first_name, b.first_name) || compareText(a.last_name, b.last_name)
}

function byBadgeName(a: Badge, b: Badge): number {
  return compareText(a.firstName, b.firstName) || compareText(a.lastName, b.lastName)
}

function matches(v: Volunteer, query: string): boolean {
  return [v.first_name, v.last_name, `${v.first_name} ${v.last_name}`, v.role, v.pronouns].some(
    (field) => field?.toLowerCase().includes(query),
  )
}

function toBadge(v: Volunteer, abbreviations: Abbreviations): Badge {
  return {
    firstName: v.first_name,
    lastName: v.last_name,
    pronouns: v.pronouns,
    title: badgeTitle(v.role, abbreviations),
  }
}

/**
 * Makes name badges on Avery 5163 labels (4" x 2", 10 per sheet) as a PDF
 * for the browser to print, plus a test sheet for checking the alignment.
 */
export function Badges({ user }: { user: User }) {
  const [volunteers, setVolunteers] = useState<Volunteer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [customs, setCustoms] = useState<CustomBadge[]>([])
  const [logos, setLogos] = useState<SponsorLogo[]>([])
  const [roleList, setRoleList] = useState<RoleAbbreviation[]>([])
  const [showCustomForm, setShowCustomForm] = useState(false)
  const [startAt, setStartAt] = useState(0)
  const [nudge, setNudge] = useState<Nudge>(loadNudge)
  const [busy, setBusy] = useState(false)
  const [hidePrinted, setHidePrinted] = useState(() => localStorage.getItem(HIDE_PRINTED_KEY) === '1')
  /**
   * The last badge PDF, until someone says whether it printed: the volunteers
   * and custom badges in it, and the first unused label on its last sheet.
   */
  const [lastPrint, setLastPrint] = useState<{
    ids: number[]
    customKeys: number[]
    nextStart: number
  } | null>(null)

  useEffect(() => {
    api
      .volunteers()
      .then((data) => setVolunteers(data.volunteers.sort(byName)))
      .catch((e: Error) => setError(e.message))
    api
      .sponsorLogos()
      .then(setLogos)
      .catch((e: Error) => setError(e.message))
    api
      .roleAbbreviations()
      .then(setRoleList)
      .catch((e: Error) => setError(e.message))
  }, [])

  const abbreviations = useMemo(() => abbreviationMap(roleList), [roleList])

  useEffect(() => {
    localStorage.setItem(NUDGE_KEY, JSON.stringify(nudge))
  }, [nudge])

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (volunteers ?? []).filter(
      (v) => !(hidePrinted && v.badge_printed_at) && (!q || matches(v, q)),
    )
  }, [volunteers, query, hidePrinted])

  /** Every role on the volunteer list, plus those with an abbreviation set, A-Z. */
  const knownRoles = useMemo(() => {
    const roles = new Map<string, string>()
    const add = (role: string) => {
      const trimmed = role.trim()
      if (trimmed && !roles.has(trimmed.toLowerCase())) roles.set(trimmed.toLowerCase(), trimmed)
    }
    for (const v of volunteers ?? []) v.role?.split(',').forEach(add)
    for (const r of roleList) add(r.role)
    return [...roles.values()].sort(compareText)
  }, [volunteers, roleList])

  const printedCount = (volunteers ?? []).filter((v) => v.badge_printed_at).length

  const allShownSelected = rows.length > 0 && rows.every((v) => selected.has(v.id))
  const count = selected.size + customs.length
  const sheets = Math.ceil((startAt + count) / LABELS_PER_SHEET)

  function toggle(id: number) {
    setSelected((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAllShown() {
    setSelected((s) => {
      const next = new Set(s)
      for (const v of rows) {
        if (allShownSelected) next.delete(v.id)
        else next.add(v.id)
      }
      return next
    })
  }

  function toggleHidePrinted() {
    const hide = !hidePrinted
    setHidePrinted(hide)
    localStorage.setItem(HIDE_PRINTED_KEY, hide ? '1' : '0')
    // Nothing stays selected out of sight.
    if (hide) {
      setSelected((s) => new Set([...s].filter((id) => !volunteers?.find((v) => v.id === id)?.badge_printed_at)))
    }
  }

  function addCustom(entry: CustomEntry) {
    setCustoms((cs) => [...cs, { ...entry, key: Date.now() + Math.random() }])
  }

  function clearAll() {
    setSelected(new Set())
    setCustoms([])
  }

  /** Returns true once the PDF is showing. */
  async function makePdf(build: () => Promise<Uint8Array>): Promise<boolean> {
    // Opened before the PDF is built, or the browser blocks it as a pop-up.
    const tab = openPdfTab()
    setBusy(true)
    setError(null)
    try {
      showPdf(tab, await build())
      return true
    } catch (e) {
      tab?.close()
      setError((e as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function makeBadges() {
    const chosen = (volunteers ?? []).filter((v) => selected.has(v.id))
    // Volunteers and custom badges together, A-Z as they read on the badge.
    const badges = [
      ...chosen.map((v) => toBadge(v, abbreviations)),
      ...customs.map((c) => ({ ...c, title: badgeTitle(c.role, abbreviations) })),
    ].sort(byBadgeName)
    const logo = logos.find((l) => l.selected)
    const logoUrl = logo ? sponsorLogoUrl(logo.id) : BUILT_IN_LOGO_URL
    if (await makePdf(async () => badgesPdf(badges, { startAt, nudge }, await fetchImage(logoUrl)))) {
      setLastPrint({
        ids: chosen.map((v) => v.id),
        customKeys: customs.map((c) => c.key),
        nextStart: (startAt + badges.length) % LABELS_PER_SHEET,
      })
    }
  }

  async function markPrinted(ids: number[], printed: boolean) {
    if (ids.length === 0) return
    setError(null)
    try {
      const updated = new Map((await api.setBadgesPrinted(ids, printed)).map((v) => [v.id, v]))
      setVolunteers((vs) => vs?.map((v) => updated.get(v.id) ?? v) ?? null)
      if (printed) {
        setSelected((s) => new Set([...s].filter((id) => !updated.has(id))))
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function confirmPrinted() {
    if (!lastPrint) return
    await markPrinted(lastPrint.ids, true)
    // Custom badges aren't tracked; once printed they're done.
    setCustoms((cs) => cs.filter((c) => !lastPrint.customKeys.includes(c.key)))
    // The rest of a partly used sheet comes next.
    setStartAt(lastPrint.nextStart)
    setLastPrint(null)
  }

  if (!volunteers) {
    return error ? <ErrorAlert message={error} /> : null
  }

  const lastPrintCount = lastPrint ? lastPrint.ids.length + lastPrint.customKeys.length : 0

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row lg:items-start">
      {/* Volunteers to print badges for. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 self-stretch">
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
          <p className="text-sm text-muted-foreground">{plural(count, 'badge')} selected</p>
          {count > 0 && (
            <Button variant="ghost" size="sm" onClick={clearAll}>
              Clear
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-pressed={showCustomForm}
              onClick={() => setShowCustomForm((s) => !s)}
            >
              <PenLine />
              Custom badge
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-pressed={hidePrinted}
              onClick={toggleHidePrinted}
            >
              {hidePrinted ? <Eye /> : <EyeOff />}
              {hidePrinted ? `Show printed (${printedCount})` : `Hide printed (${printedCount})`}
            </Button>
          </div>
        </div>

        <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-card">
          {/* Custom badges waiting to print, above the volunteer list. */}
          {customs.length > 0 && (
            <ul className="border-b bg-primary/5">
              {customs.map((c) => (
                <li key={c.key} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <Check className="size-4 shrink-0 text-primary" />
                  <span className="min-w-40 font-medium">
                    {c.firstName} {c.lastName}
                  </span>
                  <span className="w-24 shrink-0 text-muted-foreground">{c.pronouns}</span>
                  <span className="truncate text-muted-foreground">{c.role}</span>
                  <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md bg-primary/10 py-0.5 pr-0.5 pl-2 text-xs font-medium">
                    Custom
                    <button
                      type="button"
                      title="Remove this badge"
                      aria-label={`Remove the custom badge for ${c.firstName} ${c.lastName}`}
                      className="rounded p-0.5 hover:bg-primary/20"
                      onClick={() => setCustoms((cs) => cs.filter((x) => x.key !== c.key))}
                    >
                      <X className="size-3.5" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {volunteers.length === 0 ? (
            <p className="p-10 text-center text-muted-foreground">
              No volunteer list has been uploaded yet. An admin can upload one in Settings, or make a
              custom badge.
            </p>
          ) : (
            <>
              <label className="flex cursor-pointer items-center gap-3 border-b px-4 py-2.5 text-sm font-medium">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={allShownSelected}
                  onChange={toggleAllShown}
                  disabled={rows.length === 0}
                />
                {query.trim() ? `Select all ${rows.length} shown` : 'Select all'}
              </label>
              <ul className="min-h-0 overflow-auto">
                {rows.length === 0 && (
                  <li className="p-6 text-center text-sm text-muted-foreground">
                    {query.trim()
                      ? `No ${hidePrinted ? 'unprinted ' : ''}volunteers match “${query.trim()}”.`
                      : 'Every badge has been printed.'}
                  </li>
                )}
                {rows.map((v) => (
                  <li key={v.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-2 text-sm hover:bg-muted/50">
                      <input
                        type="checkbox"
                        className="size-4 shrink-0 accent-primary"
                        checked={selected.has(v.id)}
                        onChange={() => toggle(v.id)}
                      />
                      <span className="min-w-40 font-medium">
                        {v.first_name} {v.last_name}
                      </span>
                      <span className="w-24 shrink-0 text-muted-foreground">{v.pronouns}</span>
                      <span className="truncate text-muted-foreground">{v.role}</span>
                      {v.badge_printed_at && (
                        <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md bg-green-600/15 py-0.5 pr-0.5 pl-2 text-xs font-medium text-green-500">
                          <Check className="size-3.5" />
                          Printed {formatPrinted(v.badge_printed_at)}
                          <button
                            type="button"
                            title="Mark as not printed, to print again"
                            aria-label={`Mark ${v.first_name} ${v.last_name}'s badge as not printed`}
                            className="rounded p-0.5 hover:bg-green-600/25"
                            onClick={(e) => {
                              // Inside the row's label: don't toggle the checkbox too.
                              e.preventDefault()
                              void markPrinted([v.id], false)
                            }}
                          >
                            <X className="size-3.5" />
                          </button>
                        </span>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      {/* Sheet setup and printing. */}
      <div className="flex w-full shrink-0 flex-col gap-4 lg:w-80">
        {error && <ErrorAlert message={error} />}

        {lastPrint && (
          <Card className="border-primary/40">
            <CardHeader>
              <CardTitle>Did they print?</CardTitle>
              <CardDescription>
                Mark the {plural(lastPrintCount, 'badge')} just made as printed once they've come out
                right. Printed badges can be hidden from the list.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2">
              <Button onClick={confirmPrinted}>
                <Check />
                Mark as printed
              </Button>
              <Button variant="outline" onClick={() => setLastPrint(null)}>
                Not yet
              </Button>
            </CardContent>
          </Card>
        )}

        {showCustomForm && (
          <CustomBadgeForm
            roles={knownRoles}
            abbreviations={abbreviations}
            onAdd={addCustom}
            onClose={() => setShowCustomForm(false)}
          />
        )}

        <Card>
          <CardHeader>
            <CardTitle>Print badges</CardTitle>
            <CardDescription>Avery 5163 labels, 10 per sheet.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Label>Start on label</Label>
              <p className="text-xs text-muted-foreground">
                To use up a sheet that's partly used, pick its first unused label.
              </p>
              <div
                className="grid w-36 gap-1"
                style={{ gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))` }}
                role="radiogroup"
                aria-label="Start on label"
              >
                {Array.from({ length: LABELS_PER_SHEET }, (_, i) => (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={i === startAt}
                    onClick={() => setStartAt(i)}
                    className={cn(
                      'h-7 rounded-md border text-xs',
                      i === startAt
                        ? 'border-primary bg-primary text-primary-foreground'
                        : i < startAt
                          ? 'border-dashed text-muted-foreground/50'
                          : 'hover:bg-muted',
                    )}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
            </div>

            <Button onClick={makeBadges} disabled={busy || count === 0}>
              <IdCard />
              {count === 0 ? 'Select volunteers' : `Make ${plural(count, 'badge')} (${plural(sheets, 'sheet')})`}
            </Button>

            <Alert>
              <Printer />
              <AlertDescription>
                The badges open as a PDF in a new tab. Print at <strong>Actual size</strong> (100%),
                not <strong>Fit to page</strong>, or they won't line up with the labels.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>

        <SponsorLogoCard
          logos={logos}
          canManage={user.role === 'admin'}
          onChange={setLogos}
          onError={setError}
        />

        <Card>
          <CardHeader>
            <CardTitle>Alignment</CardTitle>
            <CardDescription>
              Print the test sheet on plain paper and hold it against a label sheet in front of a
              light. If it's off, move everything and print it again. Saved on this computer.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <NudgeInput
                id="nudge-right"
                label="Move right (in)"
                value={nudge.right}
                onChange={(right) => setNudge((n) => ({ ...n, right }))}
              />
              <NudgeInput
                id="nudge-down"
                label="Move down (in)"
                value={nudge.down}
                onChange={(down) => setNudge((n) => ({ ...n, down }))}
              />
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">Negative moves left or up.</p>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => makePdf(() => alignmentTestPdf(nudge))}
            >
              <Grid2x2Check />
              Print alignment test
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

/**
 * Types in a badge for someone not on the volunteer list. The role can be
 * picked from the roles on the list or typed in; either way it's abbreviated
 * like any other.
 */
function CustomBadgeForm({
  roles,
  abbreviations,
  onAdd,
  onClose,
}: {
  roles: string[]
  abbreviations: Abbreviations
  onAdd: (entry: CustomEntry) => void
  onClose: () => void
}) {
  const [form, setForm] = useState(EMPTY_FORM)
  const set = (field: keyof typeof EMPTY_FORM) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [field]: e.target.value }))

  const firstName = form.firstName.trim()
  const title = badgeTitle(form.role.trim() || null, abbreviations)
  // Each role, with what it prints as when that's different.
  const roleOptions = useMemo(
    () =>
      roles.map((role) => {
        const short = badgeTitle(role, abbreviations)
        return { value: role, hint: short !== role ? short : undefined }
      }),
    [roles, abbreviations],
  )

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!firstName) return
    onAdd({
      firstName,
      lastName: form.lastName.trim(),
      pronouns: form.pronouns.trim() || null,
      role: form.role.trim() || null,
    })
    setForm(EMPTY_FORM)
    // Ready for the next one.
    document.getElementById('custom-first')?.focus()
  }

  return (
    <Card className="border-primary/40">
      <CardHeader>
        <CardTitle>Custom badge</CardTitle>
        <CardDescription>
          For someone not on the volunteer list. Custom badges print with the selected volunteers.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="custom-first" className="text-xs">
                First name
              </Label>
              <Input id="custom-first" value={form.firstName} onChange={set('firstName')} autoFocus required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="custom-last" className="text-xs">
                Last name
              </Label>
              <Input id="custom-last" value={form.lastName} onChange={set('lastName')} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="custom-role" className="text-xs">
              Role
            </Label>
            <Combobox
              id="custom-role"
              placeholder="Pick from the list or type one"
              value={form.role}
              onChange={(role) => setForm((f) => ({ ...f, role }))}
              options={roleOptions}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="custom-pronouns" className="text-xs">
              Pronouns
            </Label>
            <Combobox
              id="custom-pronouns"
              placeholder="Pick or type"
              value={form.pronouns}
              onChange={(pronouns) => setForm((f) => ({ ...f, pronouns }))}
              options={PRONOUN_OPTIONS}
              emptyText="Press Enter to keep what you typed."
            />
          </div>

          {/* What will print, with the name and role as the badge shows them. */}
          <div className="rounded-lg border border-dashed px-3 py-2 text-center">
            <p className="font-bold tracking-tight">{firstName ? badgeName(firstName, form.lastName) : 'NAME'}</p>
            <p className="text-sm">{title || <span className="text-muted-foreground">No role</span>}</p>
            {form.pronouns.trim() && <p className="text-xs text-muted-foreground">{form.pronouns.trim()}</p>}
          </div>

          <div className="flex gap-2">
            <Button type="submit" disabled={!firstName}>
              <Plus />
              Add badge
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              Done
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

function NudgeInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
}) {
  // Edited as text so "-" and "0." can be typed on the way to a number; tidied on blur.
  const [text, setText] = useState(String(value))

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        step={0.01}
        min={-MAX_NUDGE}
        max={MAX_NUDGE}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const n = Number(e.target.value)
          if (e.target.value.trim() !== '' && Number.isFinite(n)) {
            onChange(Math.max(-MAX_NUDGE, Math.min(MAX_NUDGE, n)))
          }
        }}
        onBlur={() => setText(String(value))}
      />
    </div>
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
