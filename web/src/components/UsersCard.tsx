import { useCallback, useEffect, useState } from 'react'
import { CircleAlert, Eye, EyeOff, KeyRound, Trash2, TriangleAlert, UserPlus } from 'lucide-react'
import { api, type Account, type Role, type User } from '@/api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const MIN_PASSWORD = 8

const ROLE_LABELS: Record<Role, string> = {
  volunteer: 'Volunteer',
  admin: 'Admin',
}

/** One row action open at a time: changing a password or confirming a delete. */
type RowAction = { id: number; kind: 'password' | 'delete' } | null

export function UsersCard({ currentUser }: { currentUser: User }) {
  const [users, setUsers] = useState<Account[] | null>(null)
  const [action, setAction] = useState<RowAction>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(() => {
    api
      .users()
      .then(setUsers)
      .catch((e: Error) => setError(e.message))
  }, [])

  useEffect(load, [load])

  /** Runs a change, then reloads the list and shows the outcome. */
  async function run(change: () => Promise<unknown>, done: string) {
    setError(null)
    setMessage(null)
    try {
      await change()
      setAction(null)
      setMessage(done)
      load()
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }

  const onDefault = users?.filter((u) => u.default_password) ?? []

  return (
    <Card>
      <CardHeader>
        <CardTitle>Users</CardTitle>
        <CardDescription>
          Accounts that can sign in. Volunteers see Notes and Check-In; admins see Notes, Users
          and Settings. Changing a password signs that user out on every other device.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {onDefault.length > 0 && (
          <Alert>
            <TriangleAlert />
            <AlertTitle>
              {onDefault.map((u) => u.username).join(' and ')}{' '}
              {onDefault.length === 1 ? 'still uses its' : 'still use their'} default password
            </AlertTitle>
            <AlertDescription>
              Anyone who knows the defaults can sign in. Change them before the event, especially
              if other computers on the network can open the app.
            </AlertDescription>
          </Alert>
        )}

        {users && (
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Username</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Added</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => {
                  const isMe = u.id === currentUser.id
                  const open = action?.id === u.id ? action.kind : null
                  return (
                    <TableRow key={u.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          {u.username}
                          {isMe && <Badge variant="secondary">You</Badge>}
                          {u.default_password && (
                            <Badge variant="destructive">Default password</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{ROLE_LABELS[u.role]}</TableCell>
                      <TableCell>{formatDateTime(u.created_at)}</TableCell>
                      <TableCell className="w-0 text-right">
                        {open === 'password' ? (
                          <PasswordForm
                            username={u.username}
                            onCancel={() => setAction(null)}
                            onSave={(password) =>
                              run(
                                () => api.setPassword(u.id, password),
                                `Changed the password for ${u.username}.`,
                              )
                            }
                          />
                        ) : open === 'delete' ? (
                          <div className="flex items-center justify-end gap-2">
                            <span className="text-sm whitespace-nowrap">
                              Delete {u.username}?
                            </span>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() =>
                                void run(() => api.deleteUser(u.id), `Deleted ${u.username}.`)
                              }
                            >
                              Delete
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setAction(null)}>
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setAction({ id: u.id, kind: 'password' })}
                            >
                              <KeyRound />
                              Change password
                            </Button>
                            {isMe ? (
                              // Keeps the Change password buttons lined up.
                              <span className="size-7" aria-hidden />
                            ) : (
                              <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label={`Delete ${u.username}`}
                                title={`Delete ${u.username}`}
                                onClick={() => setAction({ id: u.id, kind: 'delete' })}
                              >
                                <Trash2 />
                              </Button>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>{error}</AlertTitle>
          </Alert>
        )}
        {message && <p className="text-sm text-muted-foreground">{message}</p>}

        <AddUserForm
          onAdd={(username, password, role) =>
            run(() => api.createUser(username, password, role), `Added ${username}.`)
          }
        />
      </CardContent>
    </Card>
  )
}

function PasswordForm({
  username,
  onSave,
  onCancel,
}: {
  username: string
  onSave: (password: string) => Promise<boolean>
  onCancel: () => void
}) {
  const [password, setPassword] = useState('')
  const [saving, setSaving] = useState(false)

  return (
    <form
      className="flex items-center justify-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault()
        setSaving(true)
        await onSave(password)
        setSaving(false)
      }}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <PasswordInput
        value={password}
        onChange={setPassword}
        placeholder={`New password for ${username}`}
        className="w-56"
        autoFocus
      />
      <Button size="sm" type="submit" disabled={saving || password.length < MIN_PASSWORD}>
        Save
      </Button>
      <Button size="sm" type="button" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  )
}

function AddUserForm({
  onAdd,
}: {
  onAdd: (username: string, password: string, role: Role) => Promise<boolean>
}) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<Role>('volunteer')
  const [saving, setSaving] = useState(false)

  return (
    <form
      className="flex flex-col gap-3 rounded-lg border p-4"
      onSubmit={async (e) => {
        e.preventDefault()
        setSaving(true)
        if (await onAdd(username.trim(), password, role)) {
          setUsername('')
          setPassword('')
          setRole('volunteer')
        }
        setSaving(false)
      }}
    >
      <h3 className="text-sm font-medium">Add a user</h3>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_10rem_auto] sm:items-end">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-username">Username</Label>
          <Input
            id="new-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="off"
            maxLength={50}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-password">Password</Label>
          <PasswordInput
            id="new-password"
            value={password}
            onChange={setPassword}
            placeholder={`At least ${MIN_PASSWORD} characters`}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-role">Role</Label>
          <select
            id="new-role"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          >
            {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
              <option key={r} value={r} className="bg-popover">
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="submit"
          disabled={saving || !username.trim() || password.length < MIN_PASSWORD}
        >
          <UserPlus />
          Add user
        </Button>
      </div>
    </form>
  )
}

/** A password field with a button to show what was typed. */
function PasswordInput({
  value,
  onChange,
  className,
  ...props
}: {
  value: string
  onChange: (value: string) => void
  className?: string
  id?: string
  placeholder?: string
  autoFocus?: boolean
}) {
  const [shown, setShown] = useState(false)
  return (
    <div className={cn('relative', className)}>
      <Input
        {...props}
        type={shown ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="new-password"
        maxLength={200}
        className="pr-8"
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'Hide password' : 'Show password'}
        title={shown ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted-foreground hover:text-foreground"
      >
        {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
}
