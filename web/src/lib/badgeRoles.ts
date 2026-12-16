import type { RoleAbbreviation } from '@/api'

/**
 * Matches a role however it's written: case, spacing and the order of the
 * parts of a combined role ("Event Manager / Volunteer Coordinator") don't
 * matter. Must match `role_key` in server/src/abbreviations.rs.
 */
export function roleKey(role: string): string {
  return role
    .split('/')
    .map((part) => part.split(/\s+/).filter(Boolean).join(' ').toLowerCase())
    .filter(Boolean)
    .sort()
    .join(' / ')
}

/** Role key -> what it prints as, from the server's list; roles printing in full are left out. */
export type Abbreviations = Map<string, string>

export function abbreviationMap(list: RoleAbbreviation[]): Abbreviations {
  return new Map(list.filter((r) => r.abbreviation).map((r) => [roleKey(r.role), r.abbreviation]))
}

/**
 * The title for a badge from a volunteer's roles ("Judge Advisor, Referee"),
 * each role abbreviated where it has one. Several roles with an abbreviation
 * for the combination (e.g. Event Manager and Volunteer Coordinator) print as that.
 */
export function badgeTitle(roles: string | null, abbreviations: Abbreviations): string {
  if (!roles) return ''
  const list = roles
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
  if (list.length > 1) {
    const combined = abbreviations.get(roleKey(list.join(' / ')))
    if (combined) return combined
  }
  return list.map((role) => abbreviations.get(roleKey(role)) ?? role).join(', ')
}
