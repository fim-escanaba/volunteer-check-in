import { ClipboardCheck, IdCard, NotebookPen, Settings, Users, type LucideIcon } from 'lucide-react'
import type { Role } from '@/api'

export interface NavItem {
  path: string
  label: string
  icon: LucideIcon
  /** Roles that see this page. */
  roles: Role[]
}

/** Every page in the app, in sidebar order; each role only sees and can open its own. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/notes', label: 'Notes', icon: NotebookPen, roles: ['volunteer', 'admin'] },
  { path: '/check-in', label: 'Check-In', icon: ClipboardCheck, roles: ['volunteer'] },
  { path: '/badges', label: 'Name Badge Generator', icon: IdCard, roles: ['volunteer', 'admin'] },
  { path: '/users', label: 'Users', icon: Users, roles: ['admin'] },
  { path: '/settings', label: 'Settings', icon: Settings, roles: ['admin'] },
]

/** Each role's landing page, which isn't necessarily first in the sidebar. */
const HOME_PATHS: Record<Role, string> = {
  volunteer: '/check-in',
  admin: '/settings',
}

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role))
}

/** Where a user lands after signing in. */
export function homePath(role: Role): string {
  return HOME_PATHS[role]
}
