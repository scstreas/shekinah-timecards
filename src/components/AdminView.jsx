import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Download, Plus, Undo2, Users } from 'lucide-react'
import { api, download, timeZone } from '../lib/api.js'
import { entryMinutes, periodEnd } from '../lib/periods.js'
import { displayName, formatHours, formatTime } from '../lib/format.js'
import { EntryDialog, EntryList, ErrorBanner, PeriodNav, StatusPill, currentPeriod, useNow } from './ui.jsx'

function StaffDetail({ employeeId, period, onBack, onChanged }) {
  const [data, setData] = useState(null)
  const [note, setNote] = useState('')
  const [dialog, setDialog] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const hasOpen = Boolean(data?.entries.some((e) => !e.clockOut))
  const now = useNow(hasOpen)

  const load = useCallback(async () => {
    try {
      setData(await api('GET', `/api/admin/employee?employee=${encodeURIComponent(employeeId)}&period=${period}`))
    } catch (err) {
      setError(err.message)
    }
  }, [employeeId, period])

  useEffect(() => { load() }, [load])

  async function refresh() { await load(); onChanged() }

  async function review(action) {
    if (action === 'return' && !note.trim() && !window.confirm('Return this timecard without a note?')) return
    setBusy(true)
    setError('')
    try {
      await api('POST', '/api/admin/review', { employeeId, period, action, note })
      setNote('')
      await refresh()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveEntry(values) {
    if (dialog.entry) await api('PATCH', `/api/entries/${dialog.entry.id}`, values)
    else await api('POST', '/api/entries', { ...values, employeeId })
    setDialog(null)
    await refresh()
  }

  async function deleteEntry(entry) {
    if (!window.confirm(`Delete the entry starting ${formatTime(entry.clockIn)}?`)) return
    try { await api('DELETE', `/api/entries/${entry.id}`); await refresh() } catch (err) { setError(err.message) }
  }

  const timecard = data?.timecard
  const total = data ? data.entries.reduce((sum, e) => sum + entryMinutes(e, now), 0) : 0

  return (
    <section className="panel">
      <div className="panel-heading detail-heading">
        <button type="button" className="text-button" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> All staff</button>
      </div>
      {!data ? (
        error ? <ErrorBanner message={error} /> : <p className="muted-line">Loading…</p>
      ) : (
        <>
          <div className="period-summary">
            <div>
              <span className="eyebrow">{data.employee.email}</span>
              <h2 className="detail-name">{displayName(data.employee)}</h2>
            </div>
            <div className="period-summary-status">
              <strong className="big-number">{formatHours(total)}<small> hrs</small></strong>
              <StatusPill timecard={timecard} />
            </div>
          </div>

          {timecard && (
            <p className="review-meta">
              Submitted {new Date(timecard.submittedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              {timecard.reviewedBy && ` · ${timecard.status === 'approved' ? 'Approved' : 'Returned'} by ${timecard.reviewedBy}`}
              {timecard.reviewNote && ` · “${timecard.reviewNote}”`}
            </p>
          )}

          <ErrorBanner message={error} onDismiss={() => setError('')} />

          {timecard && timecard.status !== 'returned' && (
            <div className="review-box">
              <label className="stack-field">
                <span>Note to staff member (optional)</span>
                <input type="text" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please add Tuesday’s staff meeting" />
              </label>
              <div className="panel-actions">
                {timecard.status === 'submitted' && (
                  <button type="button" className="primary-button compact" disabled={busy || hasOpen} onClick={() => review('approve')}>
                    <Check size={16} aria-hidden="true" /> Approve
                  </button>
                )}
                <button type="button" className="secondary-button" disabled={busy} onClick={() => review('return')}>
                  <Undo2 size={16} aria-hidden="true" /> {timecard.status === 'approved' ? 'Reopen for changes' : 'Return for changes'}
                </button>
              </div>
            </div>
          )}
          {!timecard && <p className="muted-line">This timecard hasn’t been submitted yet.</p>}

          <div className="panel-actions">
            <button type="button" className="secondary-button" onClick={() => setDialog({})}>
              <Plus size={17} aria-hidden="true" /> Add entry for {displayName(data.employee).split(' ')[0]}
            </button>
          </div>

          {data.entries.length ? (
            <EntryList entries={data.entries} now={now} locked={false} onEdit={(entry) => setDialog({ entry })} onDelete={deleteEntry} />
          ) : (
            <p className="muted-line">No entries in this pay period.</p>
          )}
        </>
      )}
      {dialog && (
        <EntryDialog entry={dialog.entry} defaultDate={period} onSave={saveEntry} onClose={() => setDialog(null)} />
      )}
    </section>
  )
}

const FILTERS = [
  ['all', 'All'],
  ['submitted', 'Needs review'],
  ['open', 'Not submitted'],
  ['approved', 'Approved'],
]

export default function AdminView() {
  const [period, setPeriod] = useState(currentPeriod())
  const [data, setData] = useState(null)
  const [selected, setSelected] = useState(null)
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setData(await api('GET', `/api/admin/summary?period=${period}`))
    } catch (err) {
      setError(err.message)
    }
  }, [period])

  useEffect(() => { setData(null); load() }, [load])

  async function exportCsv() {
    try {
      await download(`/api/admin/export?period=${period}&tz=${encodeURIComponent(timeZone)}`, `timecards-${period}-to-${periodEnd(period)}.csv`)
    } catch (err) {
      setError(err.message)
    }
  }

  const rows = data?.rows ?? []
  const counts = {
    submitted: rows.filter((r) => r.timecard?.status === 'submitted').length,
    approved: rows.filter((r) => r.timecard?.status === 'approved').length,
    open: rows.filter((r) => !r.timecard || r.timecard.status === 'returned').length,
  }
  const totalMinutes = rows.reduce((sum, r) => sum + r.totalMinutes, 0)
  const visible = rows.filter((r) => {
    if (filter === 'all') return true
    if (filter === 'open') return !r.timecard || r.timecard.status === 'returned'
    return r.timecard?.status === filter
  })

  return (
    <div className="admin-view">
      <section className="panel">
        <div className="panel-heading admin-heading">
          <PeriodNav period={period} onChange={(p) => { setPeriod(p); setSelected(null) }} />
          <button type="button" className="secondary-button" onClick={exportCsv} disabled={!rows.length}>
            <Download size={16} aria-hidden="true" /> Export CSV
          </button>
        </div>
        <dl className="stat-row">
          <div><dt>Staff</dt><dd>{rows.length}</dd></div>
          <div><dt>Needs review</dt><dd>{counts.submitted}</dd></div>
          <div><dt>Approved</dt><dd>{counts.approved}</dd></div>
          <div><dt>Total hours</dt><dd>{formatHours(totalMinutes)}</dd></div>
        </dl>
      </section>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {selected ? (
        <StaffDetail employeeId={selected} period={period} onBack={() => setSelected(null)} onChanged={load} />
      ) : (
        <section className="panel">
          <div className="filter-row" role="group" aria-label="Filter staff">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" className={`filter-chip ${filter === key ? 'is-active' : ''}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label}{key !== 'all' && <span>{counts[key]}</span>}
              </button>
            ))}
          </div>
          {!data ? (
            <p className="muted-line">Loading staff…</p>
          ) : visible.length ? (
            <ul className="staff-list">
              {visible.map((row) => (
                <li key={row.employee.id}>
                  <button type="button" className="staff-row" onClick={() => setSelected(row.employee.id)}>
                    <span className="staff-name">
                      <strong>{displayName(row.employee)}{row.clockedIn && <span className="live-dot" title="Clocked in now" aria-label="Clocked in now" />}</strong>
                      <small>{row.employee.email}</small>
                    </span>
                    <span className="staff-hours">{formatHours(row.totalMinutes)}<small>hrs</small></span>
                    <StatusPill timecard={row.timecard} />
                    <ChevronRight size={18} aria-hidden="true" className="staff-chevron" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <div className="empty-icon"><Users size={26} aria-hidden="true" /></div>
              <h3>{rows.length ? 'Nothing here' : 'No staff yet'}</h3>
              <p>{rows.length ? 'No timecards match this filter.' : 'Staff appear here after they accept their invitation and sign in for the first time.'}</p>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
