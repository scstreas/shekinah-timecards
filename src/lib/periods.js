// Pay periods are semi-monthly: the 1st–15th and the 16th–last day of the month.
// Payroll goes out on the 15th and the 30th (or the last day of a shorter month).
// Dates are plain 'YYYY-MM-DD' strings in the school's local time.

const pad = (n) => String(n).padStart(2, '0')

export const lastDayOfMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate()

export function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) return null
  const [year, month, day] = match.slice(1).map(Number)
  if (month < 1 || month > 12 || day < 1 || day > lastDayOfMonth(year, month)) return null
  return { year, month, day }
}

export const formatDate = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`

/** The 'YYYY-MM-DD' calendar date of an instant in a time zone. */
export function localDate(instant, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(instant))
  const get = (type) => parts.find((p) => p.type === type).value
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function periodStartFor(dateString) {
  const d = parseDate(dateString)
  if (!d) return null
  return formatDate(d.year, d.month, d.day <= 15 ? 1 : 16)
}

export const isPeriodStart = (value) => {
  const d = parseDate(value)
  return Boolean(d && (d.day === 1 || d.day === 16))
}

export function periodEnd(start) {
  const { year, month, day } = parseDate(start)
  return formatDate(year, month, day === 1 ? 15 : lastDayOfMonth(year, month))
}

export function payDate(start) {
  const { year, month, day } = parseDate(start)
  return formatDate(year, month, day === 1 ? 15 : Math.min(30, lastDayOfMonth(year, month)))
}

export function shiftPeriod(start, delta) {
  let { year, month, day } = parseDate(start)
  let index = (year * 12 + (month - 1)) * 2 + (day === 1 ? 0 : 1) + delta
  const half = ((index % 2) + 2) % 2
  const monthIndex = (index - half) / 2
  year = Math.floor(monthIndex / 12)
  month = monthIndex - year * 12 + 1
  return formatDate(year, month, half === 0 ? 1 : 16)
}

export function isValidTimeZone(timeZone) {
  if (!timeZone || typeof timeZone !== 'string') return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

/** Worked minutes for an entry, net of breaks. Open entries count up to `now`. */
export function entryMinutes(entry, now = Date.now()) {
  const end = entry.clockOut ? new Date(entry.clockOut).getTime() : now
  const gross = Math.max(0, Math.round((end - new Date(entry.clockIn).getTime()) / 60000))
  return Math.max(0, gross - (entry.breakMinutes ?? 0))
}
