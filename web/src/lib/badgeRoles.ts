/**
 * Shorter names for roles too long to print well on a name badge. Keys are
 * role names as they appear in the volunteer list, matched ignoring case and
 * spacing; roles not listed print as they are.
 */
const ABBREVIATIONS: Record<string, string> = {
  'Event Manager / Volunteer Coordinator': 'Event/Volunteer Coordinator',
  'FIRST Technical Advisor Assistant': 'FTAA',
  'Pit Administration Supervisor': 'Pit Admin Supervisor',
  'Event Operations Assistant': 'Event Operations Asst.',
  'Volunteer Room Assistant': 'Volunteer Room Asst.',
  'Control System Advisor': 'Control System Advsr.',
  'Safety Manager': 'Safety Mgr.',
  'Event Manager': 'Event Coordinator',
}

/** Roles that have an abbreviation, to suggest when typing a role by hand. */
export const ABBREVIATED_ROLES = Object.keys(ABBREVIATIONS)

/** Roles held together that print as one title. Keys are normalized and sorted. */
const COMBINED: Record<string, string> = {
  'event manager|volunteer coordinator': 'Event/Volunteer Coordinator',
}

function normalize(role: string): string {
  return role
    .toLowerCase()
    .replace(/\s*\/\s*/g, ' / ')
    .replace(/\s+/g, ' ')
    .trim()
}

const BY_ROLE = new Map(Object.entries(ABBREVIATIONS).map(([role, short]) => [normalize(role), short]))

/**
 * The title for a badge from a volunteer's roles ("Judge Advisor, Referee"):
 * each role abbreviated where there's an abbreviation for it.
 */
export function badgeTitle(roles: string | null): string {
  if (!roles) return ''
  const list = roles
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
  const combined = COMBINED[list.map(normalize).sort().join('|')]
  if (combined) return combined
  return list.map((role) => BY_ROLE.get(normalize(role)) ?? role).join(', ')
}
