import type { User } from '@/api'
import { UsersCard } from '@/components/UsersCard'

export function Users({ user }: { user: User }) {
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <UsersCard currentUser={user} />
    </div>
  )
}
