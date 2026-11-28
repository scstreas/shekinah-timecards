import { useEffect, useMemo, useState } from 'react'
import { CalendarOff, ChevronLeft, ChevronRight, Plus, Send, Trash2, Undo2 } from 'lucide-react'
import { api } from '../lib/api.js'
import { WEEKDAY_NAMES, addDays, payrollForWeek, weekDays, weekEnd } from '../lib/calendar.js'
import { WEEKLY_OVERTIME_THRESHOLD } from '../lib/pay.js'
import { formatRange, formatShortDate, formatTime } from '../lib/format.js'
import { ErrorBanner, StatusPill, currentWeek, today, useNow } from '../components/ui.jsx'
import { MAX_ROWS_PER_DAY, buildDraft, draftSignature, draftToEntries, hmLabel, newRow, rowMinutes, rowSpan } from './weekDraft.js'

const hours = (minutes) => (minutes / 60).toFixed(2)

function WeekNav({ weekStart, onChange, disabled }) {
  const isCurrent = weekStart === currentWeek()
  return (
    <div className="phone-weeknav">
      <button type="button" className="icon-button" onClick={() => onChange(addDays(weekStart, -7))} disabled={disabled} aria-label="Previous week">
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <div>
        <span className="eyebrow">{isCurrent ? 'This week' : 'Week'} · Sun–Sat</span>
        <strong>{formatRange(weekStart, weekEnd(weekStart))}</strong>
        {isCurrent
          ? <small>Paid {formatShortDate(payrollForWeek(weekStart))}</small>
          : <button type="button" className="phone-today-link" onClick={() => onChange(currentWeek())} disabled={disabled}>Back to this week</button>}
      </div>
      <button
        type="button" className="icon-button" onClick={() => onChange(addDays(weekStart, 7))}
        disabled={disabled || isCurrent} aria-label="Next week"
      >
        <ChevronRight size={20} aria-hidden="true" />
      </button>
    </div>
  )
}

function DayCard({ day, index, rows, holiday, editable, now, onUpdate, onAdd, onRemove }) {
  const todayDate = today()
  const future = day > todayDate
  const filled = rows.filter((r) => r.open || r.in || r.out)
  const minutes = rows.reduce((sum, row) => sum + rowMinutes(row, now), 0)
  const canAdd = editable && !future && rows.length < MAX_ROWS_PER_DAY
  const label = `${WEEKDAY_NAMES[index]} ${formatShortDate(day)}`

  return (
    <section className={`phone-day ${day === todayDate ? 'is-today' : ''} ${holiday ? 'is-holiday' : ''} ${future ? 'is-future' : ''}`} aria-label={label}>
      <header>
        <div>
          <strong>{WEEKDAY_NAMES[index]}</strong>
          <span>{formatShortDate(day)}</span>
          {day === todayDate && <em>Today</em>}
        </div>
        <span className="phone-day-total">{minutes ? `${hours(minutes)} h` : '–'}</span>
      </header>
      {holiday && <p className="phone-day-holiday"><CalendarOff size={14} aria-hidden="true" /> {holiday.name}</p>}

      {(editable ? rows : filled).map((row, i) => {
        if (row.open) {
          return (
            <div key={row.key} className="phone-row is-open">
              <span className="phone-row-static">{formatTime(row.clockIn)}</span>
              <span className="phone-row-dash" aria-hidden="true">–</span>
              <span className="phone-row-live">Clocked in</span>
            </div>
          )
        }
        if (!editable) {
          return (
            <div key={row.key} className="phone-row">
              <span className="phone-row-static">{hmLabel(row.in)}</span>
              <span className="phone-row-dash" aria-hidden="true">–</span>
              <span className="phone-row-static">{hmLabel(row.out)}</span>
            </div>
          )
        }
        const span = rowSpan(row)
        const problem = span?.problem
        return (
          <div key={row.key} className="phone-row-wrap">
            <div className={`phone-row ${problem ? 'is-invalid' : ''}`}>
              <label>
                <span>In</span>
                <input type="time" value={row.in} onChange={(e) => onUpdate(row.key, 'in', e.target.value)} aria-label={`${label}, In ${i + 1}`} aria-invalid={Boolean(problem) || undefined} />
              </label>
              <span className="phone-row-dash" aria-hidden="true">–</span>
              <label>
                <span>Out</span>
                <input type="time" value={row.out} onChange={(e) => onUpdate(row.key, 'out', e.target.value)} aria-label={`${label}, Out ${i + 1}`} aria-invalid={Boolean(problem) || undefined} />
              </label>
              <button type="button" className="icon-button small danger" onClick={() => onRemove(row.key)} aria-label={`Remove ${label} time ${i + 1}`}>
                <Trash2 size={17} aria-hidden="true" />
              </button>
            </div>
            {problem && <p className="phone-row-problem">{problem}</p>}
          </div>
        )
      })}

      {!editable && !filled.length && !future && <p className="phone-day-empty">No time</p>}
      {canAdd && (
        <button type="button" className="phone-add" onClick={onAdd}>
          <Plus size={17} aria-hidden="true" /> {filled.length ? 'Add another In/Out' : 'Add time'}
        </button>
      )}
    </section>
  )
}

export default function WeekView({ weekStart, data, error, onWeekChange, onDirtyChange, onMinutesChange, onChanged }) {
  const initial = useMemo(() => (data ? buildDraft(weekStart, data.entries) : null), [data, weekStart])
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => { setDraft(initial); setActionError('') }, [initial])

  const ready = Boolean(draft && initial)
  const hasOpen = Boolean(data?.entries.some((e) => !e.clockOut))
  const now = useNow(hasOpen, 15000)
  const dirty = ready && draftSignature(draft) !== draftSignature(initial)
  const card = data?.timecard
  const locked = Boolean(card && ['submitted', 'approved'].includes(card.status))
  const editable = ready && !locked

  const days = weekDays(weekStart)
  const weekMinutes = ready ? days.reduce((sum, day) => sum + (draft[day] ?? []).reduce((s, row) => s + rowMinutes(row, now), 0), 0) : 0
  const weekHours = weekMinutes / 60
  const overtime = Math.max(0, weekHours - WEEKLY_OVERTIME_THRESHOLD)
  const holidayByDay = new Map((data?.holidays ?? []).map((h) => [h.day, h]))

  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  useEffect(() => { onMinutesChange(ready ? weekMinutes : undefined) }, [ready, weekMinutes, onMinutesChange])
  useEffect(() => {
    if (!saved) return
    const id = setTimeout(() => setSaved(false), 2500)
    return () => clearTimeout(id)
  }, [saved])

  const editDay = (day, fn) => setDraft((current) => ({ ...current, [day]: fn(current[day]) }))
  const updateRow = (day) => (key, field, value) => editDay(day, (rows) => rows.map((r) => (r.key === key ? { ...r, [field]: value } : r)))
  const addRow = (day) => () => editDay(day, (rows) => [...rows, newRow()])
  const removeRow = (day) => (key) => editDay(day, (rows) => rows.filter((r) => r.key !== key))

  async function save() {
    setActionError('')
    let entries
    try { entries = draftToEntries(draft) } catch (err) { return setActionError(err.message) }
    setSaving(true)
    try {
      await api('PUT', '/api/week', { weekStart, entries })
      await onChanged()
      setSaved(true)
    } catch (err) {
      setActionError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function run(fn) {
    setBusy(true)
    setActionError('')
    try { await fn(); await onChanged() } catch (err) { setActionError(err.message) } finally { setBusy(false) }
  }

  function submit() {
    const message = data.entries.length
      ? 'Submit this week’s timecard for approval? You won’t be able to change it unless you withdraw it.'
      : 'You have no hours entered for this week. Submit it anyway?'
    if (window.confirm(message)) run(() => api('POST', '/api/week/submit', { weekStart }))
  }

  return (
    <div className={`phone-stack ${dirty ? 'has-savebar' : ''}`}>
      <WeekNav weekStart={weekStart} onChange={onWeekChange} disabled={saving || busy} />

      {data && (
        <div className="phone-week-status">
          <StatusPill timecard={card} />
          {card?.status === 'approved' && <small>Approved by {card.reviewedBy}</small>}
          {card?.status === 'submitted' && <small>Waiting for approval</small>}
        </div>
      )}
      {card?.status === 'returned' && (
        <div className="review-note">
          <strong>Returned for changes</strong>
          <p>{card.reviewNote || 'Please review your times and submit again.'}</p>
        </div>
      )}

      <dl className="phone-stats">
        <div><dt>Week total</dt><dd>{weekHours.toFixed(2)}</dd></div>
        <div><dt>Regular</dt><dd>{(weekHours - overtime).toFixed(2)}</dd></div>
        <div className={overtime > 0 ? 'has-overtime' : ''}><dt>Overtime</dt><dd>{overtime.toFixed(2)}</dd></div>
      </dl>

      <ErrorBanner message={error} />
      {!ready && !error && <p className="phone-muted">Loading timecard…</p>}

      {ready && days.map((day, i) => (
        <DayCard
          key={day}
          day={day}
          index={i}
          rows={draft[day] ?? []}
          holiday={holidayByDay.get(day)}
          editable={editable}
          now={now}
          onUpdate={updateRow(day)}
          onAdd={addRow(day)}
          onRemove={removeRow(day)}
        />
      ))}

      {!dirty && <ErrorBanner message={actionError} onDismiss={() => setActionError('')} />}

      {ready && (
        <div className="phone-submit">
          {!locked && weekStart <= today() && (
            <button type="button" className="primary-button" disabled={busy || dirty || hasOpen} onClick={submit}>
              <Send size={18} aria-hidden="true" /> {card?.status === 'returned' ? 'Resubmit week' : 'Submit week for approval'}
            </button>
          )}
          {!locked && hasOpen && <p className="phone-muted">Clock out before submitting this week.</p>}
          {card?.status === 'submitted' && (
            <button type="button" className="secondary-button" disabled={busy} onClick={() => run(() => api('POST', '/api/week/withdraw', { weekStart }))}>
              <Undo2 size={17} aria-hidden="true" /> Withdraw to make changes
            </button>
          )}
          {card?.status === 'approved' && <p className="phone-muted">This week is approved. Ask the school office if something needs to change.</p>}
        </div>
      )}

      {saved && !dirty && <p className="phone-toast" role="status">Timecard saved</p>}

      {dirty && (
        <div className="phone-savebar" role="region" aria-label="Unsaved changes">
          <ErrorBanner message={actionError} onDismiss={() => setActionError('')} />
          <div>
            <button type="button" className="secondary-button" onClick={() => { setDraft(initial); setActionError('') }} disabled={saving}>Undo</button>
            <button type="button" className="primary-button" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
          </div>
        </div>
      )}
    </div>
  )
}
