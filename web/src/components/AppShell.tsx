import type { ReactNode } from 'react'
import { LogOut } from 'lucide-react'
import type { User } from '@/api'
import { Button } from '@/components/ui/button'
import { appName } from '@/lib/event'

/** Page frame for signed-in users: app name, current user and sign-out. */
export function AppShell({
  user,
  onSignOut,
  children,
}: {
  user: User
  onSignOut: () => void
  children?: ReactNode
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex items-center gap-4 border-b px-6 py-3">
        <h1 className="mr-auto text-lg font-semibold">{appName()}</h1>
        <span className="text-sm text-muted-foreground">{user.username}</span>
        <Button variant="outline" size="sm" onClick={onSignOut}>
          <LogOut />
          Sign out
        </Button>
      </header>
      <main className="flex-1 p-6">{children}</main>
    </div>
  )
}
