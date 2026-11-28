import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Send, Undo2 } from 'lucide-react'
import { api } from '../lib/api.js'
import { weekEnd } from '../lib/calendar.js'
import { displayName, formatFte, formatSheetDate } from '../lib/format.js'
import { ErrorBanner, Instructions, PayrollSummary, StatusPill, WeekNav, WeekSheet, today } from './ui.jsx'

/**
 * One employee's weekly timecard, laid out like the Excel sheet: the Sun–Sat grid of In/Out times,
 * with the payroll summary (hours, overtime and pay) alongside.
 *
 * `adminMode` shows approve/return controls and lets the sheet be edited even after submission.
 */
export default function Timecard({ employeeId, adminMode = false, weekStart, onWeekChange, reloadKey, onDirtyChange, onChanged }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [liveMinutes, setLiveMinutes] = useState(undefined)
  const [note, setNote] = useState('')
  const dirtyRef = useRef(false)

  const query = `/api/week?start=${weekStart}${employeeId ? `&employee=${encodeURIComponent(employeeId)}` : ''}`
  const load = useCallback(async () => {
    try {
      setData(await api('GET', query))
    } catch (err) {
      setError(err.message)
    }
  }, [query])

  useEffect(() => { setData(null); setLiveMinutes(undefined); load() }, [load])
  useEffect(() => { if (reloadKey) load() }, [reloadKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleDirty = useCallback((value) => {
    dirtyRef.current = value
    setDirty(value)
    onDirtyChange?.(value)
  }, [onDirtyChange])

  useEffect(() => {
    const warn = (event) => { if (dirtyRef.current) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => { window.removeEventListener('beforeunload', warn); onDirtyChange?.(false) }
  }, [onDirtyChange])

  function changeWeek(next) {
    if (dirtyRef.current && !window.confirm('You have unsaved changes on this week. Leave without saving?')) return
    handleDirty(false)
    onWeekChange(next)
  }

  async function refresh() {
    await load()
    onChanged?.()
  }

  async function runAction(fn) {
    setBusy(true)
    setError('')
    try { await fn(); await refresh() } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  async function saveWeek(entries) {
    await api('PUT', '/api/week', { weekStart, employeeId: employeeId || undefined, entries })
    await refresh()
  }

  const timecard = data?.timecard
  const locked = Boolean(timecard && ['submitted', 'approved'].includes(timecard.status))
  const editable = adminMode || !locked
  const hasOpen = Boolean(data?.entries.some((e) => !e.clockOut))
  const employee = data?.employee

  function submit() {
    const empty = !data.entries.length
    const message = empty
      ? 'You have no hours entered for this week. Submit it anyway?'
      : 'Submit this week’s timecard for approval? You won’t be able to change it unless you withdraw it.'
    if (window.confirm(message)) runAction(() => api('POST', '/api/week/submit', { weekStart }))
  }

  async function review(action) {
    if (action === 'return' && !note.trim() && !window.confirm('Return this timecard without a note?')) return
    await runAction(() => api('POST', '/api/admin/review', { employeeId: employee.id, weekStart, action, note }))
    setNote('')
  }

  return (
    <div className="timecard">
      <section className="panel sheet-panel">
        <div className="panel-heading">
          <WeekNav weekStart={weekStart} onChange={changeWeek} disabled={busy} />
          <div className="period-summary-status">
            <StatusPill timecard={timecard} />
            {timecard?.status === 'approved' && <small>Approved by {timecard.reviewedBy}</small>}
          </div>
        </div>

        {employee && (
          <dl className="sheet-meta">
            <div><dt>Employee</dt><dd>{displayName(employee)}</dd></div>
            <div><dt>FTE</dt><dd>{formatFte(employee.fte)}</dd></div>
            <div><dt>Payroll date</dt><dd>{formatSheetDate(data.payroll.payDate)}</dd></div>
            <div><dt>Week</dt><dd>{formatSheetDate(weekStart)} – {formatSheetDate(weekEnd(weekStart))}</dd></div>
          </dl>
        )}

        {timecard?.status === 'returned' && (
          <div className="review-note">
            <strong>Returned for changes</strong>
            <p>{timecard.reviewNote || 'Please review your times and submit again.'}</p>
          </div>
        )}
        {adminMode && timecard && (
          <p className="review-meta">
            Submitted {new Date(timecard.submittedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
            {timecard.reviewedBy && ` · ${timecard.status === 'approved' ? 'Approved' : 'Returned'} by ${timecard.reviewedBy}`}
            {timecard.reviewNote && ` · “${timecard.reviewNote}”`}
          </p>
        )}
        {adminMode && locked && <p className="muted-note">This timecard is {timecard.status}. Changes you make are labeled as edited by you.</p>}

        <ErrorBanner message={error} onDismiss={() => setError('')} />

        {!data ? (
          <p className="muted-line">Loading timecard…</p>
        ) : (
          <WeekSheet
            weekStart={weekStart}
            entries={data.entries}
            holidays={data.holidays}
            editable={editable}
            onSave={saveWeek}
            onDirtyChange={handleDirty}
            onMinutesChange={setLiveMinutes}
          />
        )}

        {data && !adminMode && (
          <div className="panel-actions">
            {!locked && weekStart <= today() && (
              <button type="button" className="primary-button compact" disabled={busy || dirty || hasOpen} onClick={submit}>
                <Send size={16} aria-hidden="true" /> {timecard?.status === 'returned' ? 'Resubmit week' : 'Submit week for approval'}
              </button>
            )}
            {timecard?.status === 'submitted' && (
              <button type="button" className="secondary-button" disabled={busy} onClick={() => runAction(() => api('POST', '/api/week/withdraw', { weekStart }))}>
                <Undo2 size={16} aria-hidden="true" /> Withdraw to edit
              </button>
            )}
            {!locked && dirty && <span className="action-hint">Save your changes before submitting.</span>}
            {!locked && !dirty && hasOpen && <span className="action-hint">Clock out before submitting this week.</span>}
          </div>
        )}

        {data && adminMode && (
          timecard && timecard.status !== 'returned' ? (
            <div className="review-box">
              <label className="stack-field">
                <span>Note to staff member (optional)</span>
                <input type="text" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please add Tuesday’s staff meeting" />
              </label>
              <div className="panel-actions">
                {timecard.status === 'submitted' && (
                  <button type="button" className="primary-button compact" disabled={busy || hasOpen || dirty} onClick={() => review('approve')}>
                    <Check size={16} aria-hidden="true" /> Approve week
                  </button>
                )}
                <button type="button" className="secondary-button" disabled={busy || dirty} onClick={() => review('return')}>
                  <Undo2 size={16} aria-hidden="true" /> {timecard.status === 'approved' ? 'Reopen for changes' : 'Return for changes'}
                </button>
              </div>
            </div>
          ) : (
            <p className="muted-line">{timecard ? 'Returned to the staff member for changes.' : 'This week hasn’t been submitted yet.'}</p>
          )
        )}
      </section>

      <div className="timecard-side">
        {data && (
          <PayrollSummary
            payroll={data.payroll}
            employee={employee}
            weekStart={weekStart}
            liveMinutes={liveMinutes}
            onSelectWeek={changeWeek}
          />
        )}
        <Instructions />
      </div>
    </div>
  )
}
