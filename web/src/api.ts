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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init)
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `Request failed (${res.status})`)
  }
  return (await res.json()) as T
}

export const api = {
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
