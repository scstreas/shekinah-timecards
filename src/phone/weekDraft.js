// The phone app's editable copy of a week: for each day, a list of In/Out rows using the phone's
// native time pickers ("HH:MM", 24-hour). Turned back into the list the /api/week endpoint expects.
import { weekDays } from '../lib/calendar.js'
import { formatClockMinutes } from '../lib/clock.js'
import { formatShortDate, toTimeInput } from '../lib/format.js'

export const MAX_ROWS_PER_DAY = 6 // same limit as the API
const EVENING = 18 * 60 // an Out earlier than an In that started after 6 PM is read as after midnight

let nextKey = 1
export const newRow = () => ({ key: nextKey++, id: null, in: '', out: '', open: false })

export const hmToMinutes = (value) => {
  const match = /^(\d{2}):(\d{2})/.exec(value ?? '')
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

export const hmLabel = (value) => {
  const minutes = hmToMinutes(value)
  return minutes === null ? '' : formatClockMinutes(minutes)
}

export function buildDraft(weekStart, entries) {
  const draft = {}
  for (const day of weekDays(weekStart)) draft[day] = []
  for (const entry of entries) {
    if (!draft[entry.workDate]) continue
    const inText = toTimeInput(entry.clockIn)
    const outText = entry.clockOut ? toTimeInput(entry.clockOut) : ''
    draft[entry.workDate].push({
      key: nextKey++,
      id: entry.id,
      in: inText,
      out: outText,
      open: !entry.clockOut,
      clockIn: entry.clockIn,
      clockOut: entry.clockOut,
      breakMinutes: entry.breakMinutes ?? 0,
      // Rows that aren't touched are saved with their exact original times (seconds included).
      original: { in: inText, out: outText },
    })
  }
  return draft
}

const isUnchanged = (row) => row.id && row.original && row.in === row.original.in && row.out === row.original.out

/** Start and end in minutes after the day's midnight (end may run past midnight), or a problem. */
export function rowSpan(row) {
  if (isUnchanged(row) && row.clockOut) {
    const start = hmToMinutes(row.in)
    return { start, end: start + Math.round((new Date(row.clockOut) - new Date(row.clockIn)) / 60000) }
  }
  const start = hmToMinutes(row.in)
  const end = hmToMinutes(row.out)
  if (start === null && end === null) return null
  if (start === null) return { problem: 'Add the In time.' }
  if (end === null) return { problem: 'Add the Out time.' }
  if (end > start) return { start, end }
  if (end === start) return { problem: 'In and Out are the same time.' }
  if (start >= EVENING) return { start, end: end + 24 * 60 }
  return { problem: 'Out is before In. Check AM/PM.' }
}

/** Worked minutes for a row (open shifts count up to now). */
export function rowMinutes(row, now) {
  if (row.open) return Math.max(0, Math.round((now - new Date(row.clockIn).getTime()) / 60000) - (row.breakMinutes ?? 0))
  const span = rowSpan(row)
  if (!span || span.problem) return 0
  return Math.max(0, span.end - span.start - (row.breakMinutes ?? 0))
}

const filled = (row) => row.open || row.in || row.out

export const draftSignature = (draft) =>
  JSON.stringify(Object.values(draft).map((rows) => rows.filter(filled).map((r) => [r.id, r.in, r.out])))

/** The week's rows as the API expects them. Throws a friendly error for an incomplete row. */
export function draftToEntries(draft) {
  const entries = []
  for (const [day, rows] of Object.entries(draft)) {
    for (const row of rows) {
      if (row.open) continue
      const span = rowSpan(row)
      if (!span) continue
      if (span.problem) throw new Error(`${formatShortDate(day)}: ${span.problem}`)
      if (isUnchanged(row)) {
        entries.push({ id: row.id, workDate: day, clockIn: row.clockIn, clockOut: row.clockOut })
        continue
      }
      const clockIn = new Date(`${day}T${row.in}`)
      let clockOut = new Date(`${day}T${row.out}`)
      if (clockOut <= clockIn) clockOut = new Date(clockOut.getTime() + 24 * 3600 * 1000)
      entries.push({ id: row.id, workDate: day, clockIn: clockIn.toISOString(), clockOut: clockOut.toISOString() })
    }
  }
  return entries
}
