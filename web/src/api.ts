export type Role = 'admin' | 'volunteer'

export interface User {
  id: number
  username: string
  role: Role
}

/** Lowercase three-letter day code. */
export type DayCode = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

export interface Volunteer {
  id: number
  first_name: string
  last_name: string
  pronouns: string | null
  role: string | null
  shirt_size: string | null
  notes: string | null
  scheduled_days: DayCode[]
  /** Days the volunteer has been checked in for. */
  checked_in_days: DayCode[]
  /** One of the volunteer's roles requires a conflict of interest form. */
  needs_coi: boolean
  /** The COI form has been marked as received. */
  coi_confirmed: boolean
  /** From the list's Years of Service column, if it had one. */
  years_of_service: number | null
  /** Radio channel if one of the volunteer's roles gets a radio, otherwise null. */
  radio_channel: number | null
  /** ISO timestamp (UTC) when the name badge was marked as printed, or null. */
  badge_printed_at: string | null
  /** The latest radio checkout, returned or not; null if they've never had one. */
  radio_checkout: RadioCheckout | null
}

/** A radio handed to a volunteer at the check-in desk. */
export interface RadioCheckout {
  /** The number on the radio. */
  radio_number: string
  /** ISO timestamp (UTC). */
  checked_out_at: string
  checked_out_by: string
  /** ISO timestamp (UTC), or null while the radio is still out. */
  returned_at: string | null
  returned_by: string | null
}

export interface VolunteerList {
  id: number
  filename: string
  /** ISO timestamp (UTC). */
  uploaded_at: string
  uploaded_by: string
  volunteer_count: number
  /** Rows skipped, or imported with a warning. */
  issue_count: number
  active: boolean
}

export interface RowIssue {
  /** Row number as shown in the spreadsheet. */
  row: number
  message: string
}

export interface UploadSummary {
  list: VolunteerList
  created: number
  updated: number
  issues: RowIssue[]
}

export interface EventNote {
  id: number
  body: string
  /** Name typed by the writer, if any. */
  author_name: string | null
  /** ISO timestamp (UTC). */
  created_at: string
  created_by: string
}

/** An account, as admins see it on the Users page. */
export interface Account {
  id: number
  username: string
  role: Role
  /** ISO timestamp (UTC). */
  created_at: string
  /** Still using the password it was created with on first start. */
  default_password: boolean
}

/** What a role prints as on name badges. */
export interface RoleAbbreviation {
  role: string
  /** Empty: the role prints in full. */
  abbreviation: string
  default_abbreviation: string | null
  /** Set by an admin rather than the default. */
  customized: boolean
  volunteer_count: number
}

/** Whether a role gets a radio. */
export interface RadioRole {
  role: string
  /** Null: no radio. */
  channel: number | null
  default_channel: number | null
  /** Set by an admin rather than the default. */
  customized: boolean
  volunteer_count: number
}

/** A title sponsor logo uploaded for name badges. */
export interface SponsorLogo {
  id: number
  name: string
  /** Used on badges. With none selected, badges use the built-in logo. */
  selected: boolean
  /** ISO timestamp (UTC). */
  uploaded_at: string
  uploaded_by: string
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init)
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`)
  }
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

function sendJson<T>(method: string, path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export const api = {
  login: (username: string, password: string) =>
    sendJson<User>('POST', '/auth/login', { username, password }),

  logout: () => request<void>('/auth/logout', { method: 'POST' }),

  /** The signed-in user, or null when signed out. */
  me: async (): Promise<User | null> => {
    try {
      return await request<User>('/auth/me')
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null
      throw e
    }
  },

  /** Volunteers on the active list, and the list itself (null if none uploaded yet). */
  volunteers: () =>
    request<{ list: VolunteerList | null; volunteers: Volunteer[] }>('/volunteers'),

  updateNotes: (id: number, notes: string) =>
    sendJson<Volunteer>('PUT', `/volunteers/${id}/notes`, { notes }),

  setCoi: (id: number, confirmed: boolean) =>
    sendJson<Volunteer>('PUT', `/volunteers/${id}/coi`, { confirmed }),

  /** Marks name badges as printed, or as not printed to print them again. */
  setBadgesPrinted: (ids: number[], printed: boolean) =>
    sendJson<Volunteer[]>('PUT', '/volunteers/badge-printed', { ids, printed }),

  /** Check a volunteer in for one of their scheduled days, or undo it. */
  setDayCheckIn: (id: number, day: DayCode, checkedIn: boolean) =>
    sendJson<Volunteer>('PUT', `/volunteers/${id}/days/${day}/check-in`, {
      checked_in: checkedIn,
    }),

  /** Hands a volunteer a radio (409 if they have one out, or the radio is out to someone else). */
  checkOutRadio: (id: number, radioNumber: string) =>
    sendJson<Volunteer>('POST', `/volunteers/${id}/radio-checkout`, { radio_number: radioNumber }),

  /** Marks a volunteer's radio as returned. */
  returnRadio: (id: number) => request<Volunteer>(`/volunteers/${id}/radio-checkout/return`, { method: 'PUT' }),

  /** Shared event notes, newest first. */
  notes: () => request<EventNote[]>('/notes'),

  addNote: (body: string, authorName: string) =>
    sendJson<EventNote>('POST', '/notes', { body, author_name: authorName }),

  deleteNote: (id: number) => request<void>(`/notes/${id}`, { method: 'DELETE' }),

  /** All accounts, by username. Admin only. */
  users: () => request<Account[]>('/users'),

  createUser: (username: string, password: string, role: Role) =>
    sendJson<Account>('POST', '/users', { username, password, role }),

  /** Set a user's password; signs them out on other devices. Admin only. */
  setPassword: (id: number, password: string) =>
    sendJson<Account>('PUT', `/users/${id}/password`, { password }),

  deleteUser: (id: number) => request<void>(`/users/${id}`, { method: 'DELETE' }),

  /** Upload history, newest first. Admin only. */
  volunteerLists: () => request<VolunteerList[]>('/volunteer-lists'),

  /** Upload a CSV/XLSX volunteer list; it becomes the active list. Admin only. */
  uploadVolunteerList: (file: File) => {
    const body = new FormData()
    body.append('file', file)
    return request<UploadSummary>('/volunteer-lists', { method: 'POST', body })
  },

  /** Uploaded title sponsor logos, oldest first. */
  sponsorLogos: () => request<SponsorLogo[]>('/sponsor-logos'),

  /** Uploads a logo (PNG or JPEG), which becomes the selected one. */
  uploadSponsorLogo: (image: Blob, name: string) => {
    const body = new FormData()
    body.append('name', name)
    body.append('file', image, `${name}.png`)
    return request<SponsorLogo>('/sponsor-logos', { method: 'POST', body })
  },

  /** Chooses the logo for badges, or null for the built-in one. Returns every logo. */
  selectSponsorLogo: (id: number | null) =>
    sendJson<SponsorLogo[]>('PUT', '/sponsor-logos/selected', { id }),

  deleteSponsorLogo: (id: number) => request<void>(`/sponsor-logos/${id}`, { method: 'DELETE' }),

  /** Every role on the list or with an abbreviation, A-Z. */
  roleAbbreviations: () => request<RoleAbbreviation[]>('/role-abbreviations'),

  /** Sets what a role prints as ("" for its full name), or null for the default. Admin only. */
  setRoleAbbreviation: (role: string, abbreviation: string | null) =>
    sendJson<void>('PUT', '/role-abbreviations', { role, abbreviation }),

  /** Every role on the list or with radio settings, A-Z. Admin only. */
  radioRoles: () => request<RadioRole[]>('/radio-roles'),

  /** Gives a role a radio on a channel, or none (null). Admin only. */
  setRadioRole: (role: string, channel: number | null) =>
    sendJson<void>('PUT', '/radio-roles', { role, channel }),

  /** Puts a role back to its default radio setting. Admin only. */
  resetRadioRole: (role: string) =>
    sendJson<void>('PUT', '/radio-roles', { role, channel: null, reset: true }),
}

/** Where an uploaded logo's image is served. */
export function sponsorLogoUrl(id: number): string {
  return `/api/sponsor-logos/${id}/image`
}
