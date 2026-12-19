import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { api, type User } from '@/api'
import { AppShell } from '@/components/AppShell'
import { appName } from '@/lib/event'
import { homePath, pagesFor } from '@/lib/nav'
import { Badges } from '@/pages/Badges'
import { CheckIn } from '@/pages/CheckIn'
import { Notes } from '@/pages/Notes'
import { RadioCheckout } from '@/pages/RadioCheckout'
import { SignIn } from '@/pages/SignIn'
import { RadioAllocation } from '@/pages/RadioAllocation'
import { RoleAbbreviations } from '@/pages/RoleAbbreviations'
import { Users } from '@/pages/Users'
import { VolunteerListPage } from '@/pages/VolunteerList'

type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: User }

/** Pages for each nav path. Each gets the signed-in user. */
const PAGES: Record<string, React.ComponentType<{ user: User }>> = {
  '/check-in': CheckIn,
  '/radio-checkout': RadioCheckout,
  '/badges': Badges,
  '/settings/volunteer-list': VolunteerListPage,
  '/settings/role-abbreviations': RoleAbbreviations,
  '/settings/radio-allocation': RadioAllocation,
  '/users': Users,
  '/notes': Notes,
}

export default function App() {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' })

  useEffect(() => {
    document.title = appName()
    api
      .me()
      .then((user) => setAuth(user ? { status: 'signed-in', user } : { status: 'signed-out' }))
      .catch(() => setAuth({ status: 'signed-out' }))
  }, [])

  async function signOut() {
    await api.logout().catch(() => {})
    setAuth({ status: 'signed-out' })
  }

  if (auth.status === 'loading') return null

  if (auth.status === 'signed-out') {
    return (
      <Routes>
        <Route
          path="/"
          element={<SignIn onSignedIn={(user) => setAuth({ status: 'signed-in', user })} />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    )
  }

  const { user } = auth
  return (
    <Routes>
      <Route element={<AppShell user={user} onSignOut={signOut} />}>
        {pagesFor(user.role).map(({ path }) => {
          const Page = PAGES[path]
          return <Route key={path} path={path} element={<Page user={user} />} />
        })}
      </Route>
      {/* Anything else, including another role's pages, goes to this user's home page. */}
      <Route path="*" element={<Navigate to={homePath(user.role)} replace />} />
    </Routes>
  )
}
