import { useState } from 'react'
import { CalendarOff, LogIn, LogOut, PencilLine } from 'lucide-react'
import { api } from '../lib/api.js'
import { entryMinutes } from '../lib/calendar.js'
import { WEEKLY_OVERTIME_THRESHOLD } from '../lib/pay.js'
import { formatElapsed, formatLongDate, formatTime } from '../lib/format.js'
import { ErrorBanner, StatusPill, today, useNow } from '../components/ui.jsx'
import InstallCard from './InstallCard.jsx'

const hours = (minutes) => (minutes / 60).toFixed(2)

export default function TodayView({ data, error, openEntry, blocked, onChanged, onEditWeek }) {
  const now = useNow(true, openEntry ? 1000 : 15000)
  const [busy, setBusy] = useState(false)
  const [clockError, setClockError] = useState('')
  const day = today()

  const entries = data?.entries ?? []
  const todays = entries.filter((e) => e.workDate === day)
  const todayMinutes = todays.reduce((sum, e) => sum + entryMinutes(e, now), 0)
  const weekMinutes = entries.reduce((sum, e) => sum + entryMinutes(e, now), 0)
  const overtime = Math.max(0, weekMinutes / 60 - WEEKLY_OVERTIME_THRESHOLD)
  const holiday = data?.holidays.find((h) => h.day === day)
  const card = data?.timecard
  const locked = Boolean(card && ['submitted', 'approved'].includes(card.status))

  async function toggle() {
    setBusy(true)
    setClockError('')
    try {
      await api('POST', openEntry ? '/api/clock/out' : '/api/clock/in', {})
      navigator.vibrate?.(30)
      await onChanged()
    } catch (err) {
      setClockError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const disabled = busy || blocked || (!openEntry && locked)

  return (
    <div className="phone-stack">
      <section className={`phone-clock ${openEntry ? 'is-active' : ''}`} aria-live="polite">
        <p className="phone-clock-date">{formatLongDate(day)}</p>
        {holiday && <p className="phone-clock-holiday"><CalendarOff size={15} aria-hidden="true" /> {holiday.name}</p>}
        <p className="phone-clock-state">
          <span className="clock-dot" aria-hidden="true" />
          {openEntry ? `Clocked in at ${formatTime(openEntry.clockIn)}` : 'Clocked out'}
        </p>
        <p className="phone-clock-time">
          {openEntry
            ? formatElapsed(now - new Date(openEntry.clockIn).getTime())
            : new Date(now).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
        </p>
        <button type="button" className={`phone-clock-button ${openEntry ? 'is-out' : ''}`} onClick={toggle} disabled={disabled}>
          {openEntry ? <LogOut size={26} aria-hidden="true" /> : <LogIn size={26} aria-hidden="true" />}
          <span>{busy ? 'Saving…' : openEntry ? 'Clock out' : 'Clock in'}</span>
        </button>
        {blocked && <p className="phone-clock-hint">Save or undo your changes on My week first.</p>}
        {!blocked && !openEntry && locked && (
          <p className="phone-clock-hint">This week is {card.status}. {card.status === 'submitted' ? 'Withdraw it on My week to add time.' : 'Ask the school office to make changes.'}</p>
        )}
        <ErrorBanner message={clockError} onDismiss={() => setClockError('')} />
      </section>

      <dl className="phone-stats">
        <div><dt>Today</dt><dd>{hours(todayMinutes)}</dd></div>
        <div><dt>This week</dt><dd>{hours(weekMinutes)}</dd></div>
        <div className={overtime > 0 ? 'has-overtime' : ''}><dt>Overtime</dt><dd>{overtime.toFixed(2)}</dd></div>
      </dl>

      <section className="phone-card">
        <div className="phone-card-head">
          <h2>Today’s times</h2>
          {data && <StatusPill timecard={card} />}
        </div>
        <ErrorBanner message={error} />
        {!data && !error && <p className="phone-muted">Loading…</p>}
        {data && !todays.length && <p className="phone-muted">Nothing yet today. Tap Clock in when you start, or type your times on My week.</p>}
        {todays.length > 0 && (
          <ul className="phone-shifts">
            {todays.map((e) => (
              <li key={e.id} className={e.clockOut ? '' : 'is-open'}>
                <span>{formatTime(e.clockIn)}</span>
                <span className="phone-shift-arrow" aria-hidden="true">→</span>
                <span>{e.clockOut ? formatTime(e.clockOut) : 'now'}</span>
                <strong>{hours(entryMinutes(e, now))} h</strong>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="phone-link-button" onClick={onEditWeek}>
          <PencilLine size={17} aria-hidden="true" /> Forgot to clock? Enter or fix times
        </button>
      </section>

      <InstallCard />
    </div>
  )
}
