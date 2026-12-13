export type Role = 'admin' | 'volunteer'

export interface User {
  id: number
  username: string
  role: Role
}

export interface Volunteer {
  id: number
  first_name: string
  last_name: string
  email: string | null
  phone: string | null
  role: string | null
  notes: string | null
  /** ISO timestamp when currently checked in, otherwise null. */
  checked_in_at: string | null
}

export interface ImportSummary {
  created: number
  updated: number
  errors: { row: number; message: string }[]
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

function postJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export const api = {
  login: (username: string, password: string) =>
    postJson<User>('/auth/login', { username, password }),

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

  listVolunteers: (q = '') =>
    request<Volunteer[]>(`/volunteers?q=${encodeURIComponent(q)}`),

  checkIn: (id: number) =>
    request<Volunteer>(`/volunteers/${id}/check-in`, { method: 'POST' }),

  checkOut: (id: number) =>
    request<Volunteer>(`/volunteers/${id}/check-out`, { method: 'POST' }),

  importFile: (file: File) => {
    const body = new FormData()
    body.append('file', file)
    return request<ImportSummary>('/import', { method: 'POST', body })
  },
}
