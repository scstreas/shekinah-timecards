import { parseDate } from './calendar.js'

const dateFromString = (value) => {
  const { year, month, day } = parseDate(value)
  return new Date(year, month - 1, day)
}

export const formatDay = (value) =>
  dateFromString(value).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

export const formatShortDate = (value) =>
  dateFromString(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/** Spreadsheet-style mm/dd/yy. */
export const formatSheetDate = (value) =>
  dateFromString(value).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' })

export const formatLongDate = (value) =>
  dateFromString(value).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

export const formatRange = (start, end) => {
  const s = dateFromString(start)
  const e = dateFromString(end)
  return `${s.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${e.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
}

export const formatTime = (instant) =>
  new Date(instant).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** Hours to two decimals, like the spreadsheet. */
export const formatHours = (hours) => (Math.abs(hours) < 0.005 ? '–' : hours.toFixed(2))
export const formatMinutesAsHours = (minutes) => formatHours(minutes / 60)

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const wholeCurrency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
export const formatMoney = (value) => (value === null || value === undefined ? '—' : currency.format(value))
export const formatSalary = (value) => (value === null || value === undefined ? '—' : wholeCurrency.format(value))
export const formatFte = (value) => `${Math.round(Number(value ?? 1) * 1000) / 10}%`

export const formatElapsed = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** 'HH:MM' for an <input type="time"> in local time. */
export const toTimeInput = (instant) => {
  const d = new Date(instant)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** 'YYYY-MM-DD' in local time. */
export const toDateInput = (instant) => {
  const d = new Date(instant)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const statusLabel = (timecard) => {
  if (!timecard) return 'Not submitted'
  return { submitted: 'Submitted', approved: 'Approved', returned: 'Returned' }[timecard.status] ?? timecard.status
}

export const displayName = (person) => person?.fullName || person?.name || person?.email || 'Staff member'
