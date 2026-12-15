import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleAlert, CircleCheck, FileSpreadsheet, Upload } from 'lucide-react'
import { api, type UploadSummary, type User, type VolunteerList } from '@/api'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { UsersCard } from '@/components/UsersCard'
import { formatDateTime, plural } from '@/lib/format'
import { cn } from '@/lib/utils'

const ACCEPT = '.xlsx,.xls,.xlsm,.csv'
const MAX_ISSUES_SHOWN = 10

export function Settings({ user }: { user: User }) {
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <VolunteerListCard />
      <UsersCard currentUser={user} />
    </div>
  )
}

function VolunteerListCard() {
  const [lists, setLists] = useState<VolunteerList[] | null>(null)
  const [uploading, setUploading] = useState(false)
  const [result, setResult] = useState<UploadSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const load = useCallback(() => {
    api
      .volunteerLists()
      .then(setLists)
      .catch((e: Error) => setError(e.message))
  }, [])

  useEffect(load, [load])

  async function upload(file: File) {
    setUploading(true)
    setError(null)
    setResult(null)
    try {
      setResult(await api.uploadVolunteerList(file))
      load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setUploading(false)
    }
  }

  const active = lists?.find((l) => l.active)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Volunteer List</CardTitle>
        <CardDescription>
          Upload the volunteer export from FIRST as an Excel (.xlsx) or CSV file. The newest
          upload becomes the active list used on the Check-In page. Notes added during check-in
          are kept when you upload an updated list.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {active ? (
          <div className="flex items-center gap-3 rounded-lg border p-4">
            <FileSpreadsheet className="size-8 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-medium">{active.filename}</span>
                <Badge>Active</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Uploaded {formatDateTime(active.uploaded_at)} by {active.uploaded_by} ·{' '}
                {plural(active.volunteer_count, 'volunteer')}
              </p>
            </div>
          </div>
        ) : (
          lists && (
            <p className="text-sm text-muted-foreground">
              No volunteer list has been uploaded yet.
            </p>
          )
        )}

        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInput.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            const file = e.dataTransfer.files[0]
            if (file) void upload(file)
          }}
          className={cn(
            'flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center transition-colors hover:bg-muted/50 disabled:opacity-60',
            dragging && 'border-primary bg-muted/50',
          )}
        >
          <Upload className="size-6 text-muted-foreground" />
          <span className="font-medium">
            {uploading ? 'Uploading…' : active ? 'Upload a new list' : 'Upload a list'}
          </span>
          <span className="text-sm text-muted-foreground">
            Drop an .xlsx or .csv file here, or click to choose one
          </span>
        </button>
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void upload(file)
          }}
        />

        {error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertTitle>Upload failed</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {result && <UploadResult result={result} />}

        {lists && lists.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Upload history</h3>
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>File</TableHead>
                    <TableHead>Uploaded</TableHead>
                    <TableHead>By</TableHead>
                    <TableHead className="text-right">Volunteers</TableHead>
                    <TableHead className="text-right">Issues</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lists.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="max-w-72 truncate font-medium" title={l.filename}>
                        {l.filename}
                      </TableCell>
                      <TableCell>{formatDateTime(l.uploaded_at)}</TableCell>
                      <TableCell>{l.uploaded_by}</TableCell>
                      <TableCell className="text-right">{l.volunteer_count}</TableCell>
                      <TableCell className="text-right">{l.issue_count || '—'}</TableCell>
                      <TableCell className="text-right">
                        {l.active && <Badge>Active</Badge>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function UploadResult({ result }: { result: UploadSummary }) {
  const { list, created, updated, issues } = result
  return (
    <Alert>
      <CircleCheck />
      <AlertTitle>
        {list.filename} is now the active list ({plural(list.volunteer_count, 'volunteer')})
      </AlertTitle>
      <AlertDescription>
        <p>
          {plural(created, 'new volunteer')}, {plural(updated, 'returning volunteer')}
          {updated > 0 && ' (their notes were kept)'}.
        </p>
        {issues.length > 0 && (
          <>
            <p className="mt-2">{plural(issues.length, 'row')} need attention:</p>
            <ul className="list-disc pl-5">
              {issues.slice(0, MAX_ISSUES_SHOWN).map((issue, i) => (
                <li key={i}>
                  Row {issue.row}: {issue.message}
                </li>
              ))}
              {issues.length > MAX_ISSUES_SHOWN && (
                <li>…and {issues.length - MAX_ISSUES_SHOWN} more</li>
              )}
            </ul>
          </>
        )}
      </AlertDescription>
    </Alert>
  )
}
