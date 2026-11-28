import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CircleAlert, Pencil, Trash2, X } from 'lucide-react'
import { entryMinutes, payDate, periodEnd, periodStartFor, shiftPeriod } from '../lib/periods.js'
import {
  formatDay, formatDuration, formatHours, formatPeriod, formatShortDate, formatTime, statusLabel, toDateInput, toTimeInput,
} from '../lib/format.js'

export const currentPeriod = () => periodStartFor(toDateInput(Date.now()))

export function PeriodNav({ period, onChange }) {
  const isCurrent = period === currentPeriod()
  return (
    <div className="period-nav">
      <button type="button" className="icon-button" onClick={() => onChange(shiftPeriod(period, -1))} aria-label="Previous pay period">
        <ChevronLeft size={19} aria-hidden="true" />
      </button>
      <div className="period-nav-label">
        <span className="eyebrow">{isCurrent ? 'Current pay period' : 'Pay period'}</span>
        <strong>{formatPeriod(period, periodEnd(period))}</strong>
        <span className="period-payday">Payday {formatShortDate(payDate(period))}</span>
      </div>
      <button
        type="button" className="icon-button" onClick={() => onChange(shiftPeriod(period, 1))} aria-label="Next pay period"
        disabled={period >= currentPeriod()}
      >
        <ChevronRight size={19} aria-hidden="true" />
      </button>
      {!isCurrent && (
        <button type="button" className="text-button period-today" onClick={() => onChange(currentPeriod())}>Jump to current</button>
      )}
    </div>
  )
}

export function StatusPill({ timecard }) {
  const status = timecard?.status ?? 'open'
  return <span className={`status-pill status-${status}`}>{statusLabel(timecard)}</span>
}

export function ErrorBanner({ message, onDismiss }) {
  if (!message) return null
  return (
    <div className="error-banner" role="alert">
      <CircleAlert size={17} aria-hidden="true" />
      <span>{message}</span>
      {onDismiss && (
        <button type="button" className="icon-button small" onClick={onDismiss} aria-label="Dismiss"><X size={16} aria-hidden="true" /></button>
      )}
    </div>
  )
}

/** Entries grouped by work date. */
export function EntryList({ entries, locked, onEdit, onDelete, now }) {
  if (!entries.length) return null
  const days = []
  for (const entry of entries) {
    const last = days[days.length - 1]
    if (last && last.date === entry.workDate) last.entries.push(entry)
    else days.push({ date: entry.workDate, entries: [entry] })
  }

  return (
    <ol className="day-list">
      {days.map((day) => (
        <li key={day.date} className="day-group">
          <div className="day-heading">
            <span>{formatDay(day.date)}</span>
            <span>{formatDuration(day.entries.reduce((sum, e) => sum + entryMinutes(e, now), 0))}</span>
          </div>
          <ul className="entry-list">
            {day.entries.map((entry) => (
              <li key={entry.id} className={`entry-row ${entry.clockOut ? '' : 'is-open'}`}>
                <div className="entry-main">
                  <span className="entry-times">
                    {formatTime(entry.clockIn)} – {entry.clockOut ? formatTime(entry.clockOut) : <em>now</em>}
                  </span>
                  <span className="entry-meta">
                    {entry.breakMinutes > 0 && <span>{entry.breakMinutes} min break</span>}
                    {entry.source === 'manual' && <span className="tag">Added by hand</span>}
                    {entry.editedBy && <span className="tag">Edited by {entry.editedBy}</span>}
                  </span>
                  {entry.note && <span className="entry-note">{entry.note}</span>}
                </div>
                <span className="entry-hours">{formatHours(entryMinutes(entry, now))}<small>hrs</small></span>
                {!locked && (
                  <div className="entry-actions">
                    <button type="button" className="icon-button small" onClick={() => onEdit(entry)} aria-label={`Edit entry starting ${formatTime(entry.clockIn)}`}>
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    {entry.clockOut && (
                      <button type="button" className="icon-button small danger" onClick={() => onDelete(entry)} aria-label={`Delete entry starting ${formatTime(entry.clockIn)}`}>
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}

/** Add or edit a time entry. Times are entered in the device's local time. */
export function EntryDialog({ entry, defaultDate, onSave, onClose }) {
  const dialogRef = useRef(null)
  const isOpenEntry = entry && !entry.clockOut
  const [date, setDate] = useState(entry ? toDateInput(entry.clockIn) : defaultDate)
  const [start, setStart] = useState(entry ? toTimeInput(entry.clockIn) : '08:00')
  const [end, setEnd] = useState(entry?.clockOut ? toTimeInput(entry.clockOut) : isOpenEntry ? '' : '16:00')
  const [breakMinutes, setBreakMinutes] = useState(String(entry?.breakMinutes ?? 0))
  const [note, setNote] = useState(entry?.note ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  const startDate = date && start ? new Date(`${date}T${start}`) : null
  let endDate = date && end ? new Date(`${date}T${end}`) : null
  const overnight = Boolean(startDate && endDate && endDate <= startDate)
  if (overnight) endDate = new Date(endDate.getTime() + 24 * 3600 * 1000)
  const previewMinutes = startDate && endDate ? Math.round((endDate - startDate) / 60000) - (Number(breakMinutes) || 0) : null

  async function handleSubmit(event) {
    event.preventDefault()
    if (!startDate || Number.isNaN(startDate.getTime())) return setError('Enter a date and start time.')
    if (!endDate && !isOpenEntry) return setError('Enter an end time.')
    const minutes = Number(breakMinutes || 0)
    if (!Number.isInteger(minutes) || minutes < 0) return setError('Break must be a whole number of minutes.')
    setBusy(true)
    setError('')
    try {
      await onSave({
        clockIn: startDate.toISOString(),
        clockOut: endDate ? endDate.toISOString() : null,
        breakMinutes: minutes,
        note,
      })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialogRef} className="entry-dialog" onCancel={(e) => { e.preventDefault(); onClose() }} aria-labelledby="entry-dialog-title">
      <form onSubmit={handleSubmit} noValidate>
        <div className="dialog-heading">
          <h2 id="entry-dialog-title">{entry ? 'Edit time entry' : 'Add time entry'}</h2>
          <button type="button" className="icon-button small" onClick={onClose} aria-label="Close"><X size={17} aria-hidden="true" /></button>
        </div>
        <div className="dialog-body">
          <label className="stack-field">
            <span>Date</span>
            <input type="date" value={date} max={toDateInput(Date.now())} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <div className="field-row">
            <label className="stack-field">
              <span>Start</span>
              <input type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
            </label>
            <label className="stack-field">
              <span>End{isOpenEntry ? ' (optional)' : ''}</span>
              <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} required={!isOpenEntry} />
            </label>
          </div>
          <label className="stack-field">
            <span>Unpaid break (minutes)</span>
            <input type="number" inputMode="numeric" min="0" max="600" step="1" value={breakMinutes} onChange={(e) => setBreakMinutes(e.target.value)} />
          </label>
          <label className="stack-field">
            <span>Note (optional)</span>
            <input type="text" maxLength={500} value={note} placeholder="e.g. Field trip, staff meeting" onChange={(e) => setNote(e.target.value)} />
          </label>
          <p className="dialog-hint">
            {overnight && 'Ends the next day. '}
            {previewMinutes !== null && previewMinutes > 0 && `${formatDuration(previewMinutes)} worked.`}
            {isOpenEntry && !end && 'Leave the end time blank to stay clocked in.'}
          </p>
          <ErrorBanner message={error} />
        </div>
        <div className="dialog-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
          <button type="submit" className="primary-button compact" disabled={busy}>{busy ? 'Saving…' : 'Save entry'}</button>
        </div>
      </form>
    </dialog>
  )
}

/** Ticks every second while `active`, for live clocked-in timers. */
export function useNow(active) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [active])
  return now
}
