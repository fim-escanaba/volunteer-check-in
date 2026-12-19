import {
  ClipboardCheck,
  FileSpreadsheet,
  IdCard,
  NotebookPen,
  Radio,
  RadioReceiver,
  Settings,
  Tag,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { Role } from '@/api'

export interface NavItem {
  path: string
  label: string
  icon: LucideIcon
  /** Roles that see this page. */
  roles: Role[]
  /**
   * Pages grouped under this item, which opens and closes in the sidebar. A
   * group isn't a page itself; its `path` is the start of its pages' paths.
   */
  children?: NavItem[]
}

/** Every page in the app, in sidebar order; each role only sees and can open its own. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/notes', label: 'Notes', icon: NotebookPen, roles: ['volunteer', 'admin'] },
  { path: '/check-in', label: 'Check-In', icon: ClipboardCheck, roles: ['volunteer', 'admin'] },
  { path: '/radio-checkout', label: 'Radio Checkout', icon: RadioReceiver, roles: ['volunteer', 'admin'] },
  { path: '/badges', label: 'Name Badge Generator', icon: IdCard, roles: ['volunteer', 'admin'] },
  { path: '/users', label: 'Users', icon: Users, roles: ['admin'] },
  {
    path: '/settings',
    label: 'Settings',
    icon: Settings,
    roles: ['admin'],
    children: [
      { path: '/settings/volunteer-list', label: 'Volunteer List', icon: FileSpreadsheet, roles: ['admin'] },
      { path: '/settings/role-abbreviations', label: 'Role Abbreviations', icon: Tag, roles: ['admin'] },
      { path: '/settings/radio-allocation', label: 'Radio Allocation', icon: Radio, roles: ['admin'] },
    ],
  },
]

/** Each role's landing page, which isn't necessarily first in the sidebar. */
const HOME_PATHS: Record<Role, string> = {
  volunteer: '/check-in',
  admin: '/settings/volunteer-list',
}

/** The sidebar for a role: its pages, and groups holding any of its pages. */
export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role))
    .map((item) =>
      item.children ? { ...item, children: item.children.filter((c) => c.roles.includes(role)) } : item,
    )
    .filter((item) => !item.children || item.children.length > 0)
}

/** Every page a role can open, groups flattened. */
export function pagesFor(role: Role): NavItem[] {
  return navFor(role).flatMap((item) => item.children ?? [item])
}

/** Where a user lands after signing in. */
export function homePath(role: Role): string {
  return HOME_PATHS[role]
}
