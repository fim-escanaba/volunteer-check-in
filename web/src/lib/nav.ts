import { ClipboardCheck, Settings, type LucideIcon } from 'lucide-react'
import type { Role } from '@/api'

export interface NavItem {
  path: string
  label: string
  icon: LucideIcon
  role: Role
}

/** Every page in the app; each role only sees and can open its own. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/check-in', label: 'Check-In', icon: ClipboardCheck, role: 'volunteer' },
  { path: '/settings', label: 'Settings', icon: Settings, role: 'admin' },
]

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.role === role)
}

/** Where a user lands after signing in. */
export function homePath(role: Role): string {
  return navFor(role)[0].path
}
