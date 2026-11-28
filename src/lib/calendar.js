// Calendar and payroll rules, shared by the browser and the API.
// Dates are plain 'YYYY-MM-DD' strings in the school's local time.
//
// These mirror the school's Excel timecards:
// - Timecards are weekly, Sunday through Saturday.
// - Payroll is semi-monthly, on the 15th and the 30th (the last day of February). When that falls
//   on a weekend, payroll is the Friday before.
// - Each payroll pays the whole weeks whose Friday falls on or before the payroll cutoff, two
//   working days before the payroll date (Excel: WORKDAY(payroll date, -2)), and after the
//   previous payroll's cutoff. That gives two weeks per payroll, sometimes three.

const DAY_MS = 24 * 60 * 60 * 1000
const pad = (n) => String(n).padStart(2, '0')

export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const lastDayOfMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate()

export function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) return null
  const [year, month, day] = match.slice(1).map(Number)
  if (month < 1 || month > 12 || day < 1 || day > lastDayOfMonth(year, month)) return null
  return { year, month, day }
}

export const formatDate = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`

const toUtc = (value) => {
  const { year, month, day } = parseDate(value)
  return Date.UTC(year, month - 1, day)
}

const fromUtc = (ms) => {
  const d = new Date(ms)
  return formatDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

export const addDays = (value, days) => fromUtc(toUtc(value) + days * DAY_MS)
export const dayOfWeek = (value) => new Date(toUtc(value)).getUTCDay()
const isWeekday = (value) => dayOfWeek(value) !== 0 && dayOfWeek(value) !== 6

/** The 'YYYY-MM-DD' calendar date of an instant in a time zone. */
export function localDate(instant, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(instant))
  const get = (type) => parts.find((p) => p.type === type).value
  return `${get('year')}-${get('month')}-${get('day')}`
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

// ---------------------------------------------------------------------------
// Weeks (Sunday–Saturday)
// ---------------------------------------------------------------------------

export const weekStartFor = (value) => addDays(value, -dayOfWeek(value))
export const isWeekStart = (value) => Boolean(parseDate(value)) && dayOfWeek(value) === 0
export const weekEnd = (start) => addDays(start, 6)
export const weekDays = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i))

// ---------------------------------------------------------------------------
// Payroll
// ---------------------------------------------------------------------------

function previousWeekday(value) {
  let d = value
  while (!isWeekday(d)) d = addDays(d, -1)
  return d
}

/** Excel's WORKDAY(date, -n): n working days (Mon–Fri) before `value`. */
export function workdaysBefore(value, n) {
  let d = value
  let left = n
  while (left > 0) {
    d = addDays(d, -1)
    if (isWeekday(d)) left -= 1
  }
  return d
}

// A payroll is identified by its index: (year * 12 + month - 1) * 2 + half, half 0 = mid-month.
function payrollFromIndex(index) {
  const half = ((index % 2) + 2) % 2
  const monthIndex = (index - half) / 2
  const year = Math.floor(monthIndex / 12)
  const month = monthIndex - year * 12 + 1
  const day = half === 0 ? 15 : Math.min(30, lastDayOfMonth(year, month))
  return previousWeekday(formatDate(year, month, day))
}

function payrollIndex(payDate) {
  const { year, month, day } = parseDate(payDate)
  return (year * 12 + (month - 1)) * 2 + (day <= 15 ? 0 : 1)
}

export const isPayrollDate = (value) => Boolean(parseDate(value)) && payrollFromIndex(payrollIndex(value)) === value
export const shiftPayroll = (payDate, delta) => payrollFromIndex(payrollIndex(payDate) + delta)
export const payrollCutoff = (payDate) => workdaysBefore(payDate, 2)

/** The payroll date that pays for the week starting on `weekStart`. */
export function payrollForWeek(weekStart) {
  const friday = addDays(weekStart, 5)
  const { year, month } = parseDate(friday)
  let index = (year * 12 + (month - 1)) * 2 - 1
  while (payrollCutoff(payrollFromIndex(index)) < friday) index += 1
  return payrollFromIndex(index)
}

/** Sunday dates of the weeks paid on `payDate` (two, sometimes three). */
export function weeksForPayroll(payDate) {
  const previousCutoff = payrollCutoff(shiftPayroll(payDate, -1))
  const cutoff = payrollCutoff(payDate)
  let friday = addDays(previousCutoff, 1)
  while (dayOfWeek(friday) !== 5) friday = addDays(friday, 1)
  const weeks = []
  for (; friday <= cutoff; friday = addDays(friday, 7)) weeks.push(addDays(friday, -5))
  return weeks
}

/** The next payroll on or after `value` (used to pick the "current" payroll). */
export function payrollOnOrAfter(value) {
  const { year, month } = parseDate(value)
  let index = (year * 12 + (month - 1)) * 2 - 1
  while (payrollFromIndex(index) < value) index += 1
  return payrollFromIndex(index)
}

// ---------------------------------------------------------------------------
// Hours
// ---------------------------------------------------------------------------

/** Worked minutes for an entry, net of any break. Open entries count up to `now`. */
export function entryMinutes(entry, now = Date.now()) {
  const end = entry.clockOut ? new Date(entry.clockOut).getTime() : now
  const gross = Math.max(0, Math.round((end - new Date(entry.clockIn).getTime()) / 60000))
  return Math.max(0, gross - (entry.breakMinutes ?? 0))
}
