import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type ImportSummary, type Volunteer } from './api'
import './App.css'

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default function App() {
  const [query, setQuery] = useState('')
  const [volunteers, setVolunteers] = useState<Volunteer[]>([])
  const [error, setError] = useState<string | null>(null)
  const [importResult, setImportResult] = useState<ImportSummary | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [importing, setImporting] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const load = useCallback(async (q: string) => {
    try {
      setVolunteers(await api.listVolunteers(q))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => void load(query), 150)
    return () => clearTimeout(t)
  }, [query, load])

  async function toggle(v: Volunteer) {
    setBusyId(v.id)
    try {
      const updated = v.checked_in_at ? await api.checkOut(v.id) : await api.checkIn(v.id)
      setVolunteers((list) => list.map((x) => (x.id === updated.id ? updated : x)))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function onFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImporting(true)
    try {
      setImportResult(await api.importFile(file))
      setError(null)
      await load(query)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setImporting(false)
    }
  }

  const checkedIn = volunteers.filter((v) => v.checked_in_at).length

  return (
    <div className="app">
      <header className="toolbar">
        <h1>Volunteer Check-In</h1>
        <input
          className="search"
          type="search"
          placeholder="Search by name, email or phone"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        <button onClick={() => fileInput.current?.click()} disabled={importing}>
          {importing ? 'Importing…' : 'Import roster'}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,.xlsx,.xls,.xlsm,.ods"
          hidden
          onChange={onFileChosen}
        />
      </header>

      {error && (
        <div className="banner banner-error" role="alert">
          {error}
          <button className="link" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}

      {importResult && (
        <div className="banner">
          Imported {importResult.created} new and updated {importResult.updated} existing
          volunteers.
          {importResult.errors.length > 0 && (
            <> Skipped {importResult.errors.length} rows (
              {importResult.errors.slice(0, 5).map((e) => `row ${e.row}: ${e.message}`).join('; ')}
              {importResult.errors.length > 5 && '; …'}).</>
          )}
          <button className="link" onClick={() => setImportResult(null)}>Dismiss</button>
        </div>
      )}

      <p className="count">
        {checkedIn} of {volunteers.length} {query ? 'matching ' : ''}volunteers checked in
      </p>

      {volunteers.length === 0 ? (
        <p className="empty">
          {query ? 'No volunteers match your search.' : 'No volunteers yet. Import a CSV or Excel roster to get started.'}
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Contact</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {volunteers.map((v) => (
              <tr key={v.id} className={v.checked_in_at ? 'is-in' : undefined}>
                <td className="name">{v.first_name} {v.last_name}</td>
                <td>{v.role}</td>
                <td className="muted">{[v.email, v.phone].filter(Boolean).join(' · ')}</td>
                <td>{v.checked_in_at ? `In since ${formatTime(v.checked_in_at)}` : <span className="muted">Not in</span>}</td>
                <td className="actions">
                  <button
                    className={v.checked_in_at ? 'secondary' : undefined}
                    onClick={() => void toggle(v)}
                    disabled={busyId === v.id}
                  >
                    {v.checked_in_at ? 'Check out' : 'Check in'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
