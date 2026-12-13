import { ClipboardCheck, NotebookPen, Settings, type LucideIcon } from 'lucide-react'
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
  { path: '/check-in', label: 'Check-In', icon: ClipboardCheck, roles: ['volunteer'] },
  { path: '/settings', label: 'Settings', icon: Settings, roles: ['admin'] },
  { path: '/notes', label: 'Notes', icon: NotebookPen, roles: ['volunteer', 'admin'] },
]

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role))
}

/** Where a user lands after signing in. */
export function homePath(role: Role): string {
  return navFor(role)[0].path
}
