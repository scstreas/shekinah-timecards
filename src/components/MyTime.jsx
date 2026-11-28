import { useCallback, useEffect, useState } from 'react'
import { Clock3, LogIn, LogOut, Plus, Send, Undo2 } from 'lucide-react'
import { updateUser } from '@netlify/identity'
import { api } from '../lib/api.js'
import { entryMinutes, periodEnd } from '../lib/periods.js'
import { formatElapsed, formatHours, formatTime, toDateInput } from '../lib/format.js'
import { EntryDialog, EntryList, ErrorBanner, PeriodNav, StatusPill, currentPeriod, useNow } from './ui.jsx'

function ClockCard({ openEntry, onChange }) {
  const now = useNow(Boolean(openEntry))
  const [breakMinutes, setBreakMinutes] = useState('0')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      if (openEntry) {
        await api('POST', '/api/clock/out', { breakMinutes: Number(breakMinutes) || 0 })
        setBreakMinutes('0')
      } else {
        await api('POST', '/api/clock/in', {})
      }
      await onChange()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={`clock-card ${openEntry ? 'is-active' : ''}`} aria-live="polite">
      <div className="clock-status">
        <span className="clock-dot" aria-hidden="true" />
        <span className="eyebrow">{openEntry ? 'Clocked in' : 'Clocked out'}</span>
      </div>
      {openEntry ? (
        <>
          <p className="clock-elapsed">{formatElapsed(now - new Date(openEntry.clockIn).getTime())}</p>
          <p className="clock-since">Since {formatTime(openEntry.clockIn)}</p>
          <label className="clock-break">
            <span>Unpaid break taken</span>
            <span className="clock-break-input">
              <input type="number" inputMode="numeric" min="0" max="600" value={breakMinutes} onChange={(e) => setBreakMinutes(e.target.value)} />
              min
            </span>
          </label>
        </>
      ) : (
        <>
          <p className="clock-elapsed is-idle">{new Date(now).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</p>
          <p className="clock-since">Ready when you are.</p>
        </>
      )}
      <button type="button" className={`clock-button ${openEntry ? 'is-out' : ''}`} onClick={toggle} disabled={busy}>
        {openEntry ? <LogOut size={20} aria-hidden="true" /> : <LogIn size={20} aria-hidden="true" />}
        {busy ? 'Saving…' : openEntry ? 'Clock out' : 'Clock in'}
      </button>
      <ErrorBanner message={error} onDismiss={() => setError('')} />
    </section>
  )
}

function NamePrompt({ onSaved }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(event) {
    event.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    await updateUser({ data: { full_name: name.trim() } }).catch(() => null)
    await onSaved()
  }
  return (
    <form className="name-prompt" onSubmit={save}>
      <label htmlFor="profile-name">Add your name so administrators can find your timecard.</label>
      <div>
        <input id="profile-name" autoComplete="name" value={name} placeholder="First and last name" onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="secondary-button" disabled={busy || !name.trim()}>Save</button>
      </div>
    </form>
  )
}

export default function MyTime({ me, onProfileChange }) {
  const [period, setPeriod] = useState(currentPeriod())
  const [data, setData] = useState(null)
  const [openEntry, setOpenEntry] = useState(me.openEntry)
  const [dialog, setDialog] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const now = useNow(Boolean(openEntry))

  const load = useCallback(async () => {
    try {
      const [periodData, meData] = await Promise.all([
        api('GET', `/api/entries?period=${period}`),
        api('GET', '/api/me'),
      ])
      setData(periodData)
      setOpenEntry(meData.openEntry)
    } catch (err) {
      setError(err.message)
    }
  }, [period])

  useEffect(() => { setData(null); load() }, [load])

  const timecard = data?.timecard
  const locked = timecard && ['submitted', 'approved'].includes(timecard.status)
  const total = data ? data.entries.reduce((sum, e) => sum + entryMinutes(e, now), 0) : 0

  async function runAction(fn) {
    setBusy(true)
    setError('')
    try { await fn(); await load() } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function saveEntry(values) {
    if (dialog.entry) await api('PATCH', `/api/entries/${dialog.entry.id}`, values)
    else await api('POST', '/api/entries', values)
    setDialog(null)
    await load()
  }

  function deleteEntry(entry) {
    if (!window.confirm(`Delete the entry starting ${formatTime(entry.clockIn)}?`)) return
    runAction(() => api('DELETE', `/api/entries/${entry.id}`))
  }

  const today = toDateInput(Date.now())
  const end = periodEnd(period)
  const defaultDate = today >= period && today <= end ? today : end

  return (
    <div className="my-time">
      {!me.user.name && <NamePrompt onSaved={onProfileChange} />}
      <div className="my-time-grid">
        <ClockCard openEntry={openEntry} onChange={load} />

        <section className="panel">
          <div className="panel-heading">
            <PeriodNav period={period} onChange={setPeriod} />
          </div>

          <div className="period-summary">
            <div>
              <span className="eyebrow">Total hours</span>
              <strong className="big-number">{formatHours(total)}</strong>
            </div>
            <div className="period-summary-status">
              <StatusPill timecard={timecard} />
              {timecard?.status === 'approved' && <small>Approved by {timecard.reviewedBy}</small>}
            </div>
          </div>

          {timecard?.status === 'returned' && (
            <div className="review-note">
              <strong>Returned for changes</strong>
              <p>{timecard.reviewNote || 'Please review your entries and submit again.'}</p>
            </div>
          )}

          <ErrorBanner message={error} onDismiss={() => setError('')} />

          <div className="panel-actions">
            <button type="button" className="secondary-button" onClick={() => setDialog({})} disabled={locked}>
              <Plus size={17} aria-hidden="true" /> Add entry
            </button>
            {!locked && (
              <button
                type="button" className="primary-button compact" disabled={busy || !data?.entries.length}
                onClick={() => {
                  if (window.confirm('Submit this timecard for approval? You won’t be able to change it unless you withdraw it.')) {
                    runAction(() => api('POST', '/api/timecards/submit', { period }))
                  }
                }}
              >
                <Send size={16} aria-hidden="true" /> {timecard?.status === 'returned' ? 'Resubmit timecard' : 'Submit timecard'}
              </button>
            )}
            {timecard?.status === 'submitted' && (
              <button type="button" className="secondary-button" disabled={busy} onClick={() => runAction(() => api('POST', '/api/timecards/withdraw', { period }))}>
                <Undo2 size={16} aria-hidden="true" /> Withdraw to edit
              </button>
            )}
          </div>

          {!data ? (
            <p className="muted-line">Loading entries…</p>
          ) : data.entries.length ? (
            <EntryList entries={data.entries} locked={locked} now={now} onEdit={(entry) => setDialog({ entry })} onDelete={deleteEntry} />
          ) : (
            <div className="empty-state">
              <div className="empty-icon"><Clock3 size={26} aria-hidden="true" /></div>
              <h3>No time yet</h3>
              <p>Clock in, or add an entry for time you’ve already worked.</p>
            </div>
          )}
        </section>
      </div>

      {dialog && (
        <EntryDialog entry={dialog.entry} defaultDate={defaultDate} onSave={saveEntry} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}
