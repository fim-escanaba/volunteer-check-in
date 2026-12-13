import { useEffect, useState } from 'react'
import { api, type User } from '@/api'
import { AppShell } from '@/components/AppShell'
import { appName } from '@/lib/event'
import { SignIn } from '@/pages/SignIn'

type AuthState = { status: 'loading' } | { status: 'signed-out' } | { status: 'signed-in'; user: User }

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

  switch (auth.status) {
    case 'loading':
      return null
    case 'signed-out':
      return <SignIn onSignedIn={(user) => setAuth({ status: 'signed-in', user })} />
    case 'signed-in':
      // The volunteer check-in screen and the admin settings (roster import)
      // page go here; both are intentionally empty for now.
      return <AppShell user={auth.user} onSignOut={signOut} />
  }
}
