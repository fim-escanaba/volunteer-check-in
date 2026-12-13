/**
 * "Dec 13, 2026, 4:25 PM" in the computer's local time zone, or with
 * `weekday`, "Sun, Dec 13, 2026, 4:25 PM".
 */
export function formatDateTime(iso: string, { weekday = false } = {}): string {
  return new Date(iso).toLocaleString([], {
    weekday: weekday ? 'short' : undefined,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}
