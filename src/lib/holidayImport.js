// Reads a list of holidays out of spreadsheet rows (from an imported .xlsx file).
//
// Works with the "holidays" sheet of the school's timecard workbook — name in one column, date in the
// next, and an "X" in a third column for regular holidays — and with most similar lists. Columns are
// found by their headings when there are any ("Name"/"Holiday", "Date", "Regular"), otherwise by
// their contents.

const TRUTHY = /^(x|✓|✔|y|yes|true|1|regular|regular holiday|paid|holiday)$/i
const FALSY = /^(n|no|false|0|extra|extra day off|day off|unpaid)$/i

const pad = (n) => String(n).padStart(2, '0')

function validDay(year, month, day) {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1) return null
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return day <= last ? `${year}-${pad(month)}-${pad(day)}` : null
}

/** 'YYYY-MM-DD' for a date cell (Date, "9/2/2026", "2026-09-02", or an Excel serial in a Date column). */
export function cellToDay(value, { allowSerial = false } = {}) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // Excel dates are read as midnight UTC.
    return validDay(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate())
  }
  if (typeof value === 'number' && allowSerial && value > 36000 && value < 74000) {
    const d = new Date(Math.round((value - 25569) * 86400000))
    return validDay(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
  }
  if (typeof value === 'string') {
    const s = value.trim()
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
    if (m) return validDay(Number(m[1]), Number(m[2]), Number(m[3]))
    m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(s)
    if (m) {
      const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
      return validDay(year, Number(m[1]), Number(m[2]))
    }
  }
  return null
}

const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && !v.trim())
const text = (v) => (isBlank(v) ? '' : String(v).trim())

function findHeader(rows) {
  for (let r = 0; r < Math.min(rows.length, 6); r++) {
    const cells = rows[r].map((v) => text(v).toLowerCase())
    const date = cells.findIndex((c) => /^(date|day|dates)$/.test(c))
    if (date < 0) continue
    const name = cells.findIndex((c, i) => i !== date && /(name|holiday|description|event|day off|reason)/.test(c))
    const flag = cells.findIndex((c, i) => i !== date && i !== name && /(regular|paid|type|x)/.test(c))
    return { row: r, date, name: name >= 0 ? name : null, flag: flag >= 0 ? flag : null }
  }
  return null
}

/**
 * @param {Array<Array<unknown>>} rows
 * @returns {{ items: { day: string, name: string, regular: boolean }[], skipped: number, hasFlagColumn: boolean }}
 */
export function readHolidayRows(rows) {
  const width = Math.max(0, ...rows.map((r) => r.length))
  const header = findHeader(rows)
  const body = header ? rows.slice(header.row + 1) : rows

  let dateCol = header?.date ?? null
  if (dateCol === null) {
    let best = 0
    for (let c = 0; c < width; c++) {
      const count = body.filter((r) => cellToDay(r[c])).length
      if (count > best) { best = count; dateCol = c }
    }
  }
  if (dateCol === null) return { items: [], skipped: body.filter((r) => r.some((v) => !isBlank(v))).length, hasFlagColumn: false }

  const allowSerial = Boolean(header)
  const dated = body.filter((r) => cellToDay(r[dateCol], { allowSerial }))

  let flagCol = header?.flag ?? null
  if (flagCol === null) {
    let best = 0
    for (let c = 0; c < width; c++) {
      if (c === dateCol) continue
      const values = dated.map((r) => text(r[c])).filter(Boolean)
      const flags = values.filter((v) => TRUTHY.test(v) && v.length <= 3).length
      if (flags > best && values.every((v) => v.length <= 20)) { best = flags; flagCol = c }
    }
  }

  let nameCol = header?.name ?? null
  if (nameCol === null) {
    let best = 0
    for (let c = 0; c < width; c++) {
      if (c === dateCol || c === flagCol) continue
      const count = dated.filter((r) => typeof r[c] === 'string' && r[c].trim() && !cellToDay(r[c])).length
      // Prefer columns to the left of the date on ties, as in the workbook.
      if (count > best || (count === best && count > 0 && c < dateCol && nameCol > dateCol)) { best = count; nameCol = c }
    }
  }

  const byDay = new Map()
  for (const r of dated) {
    const day = cellToDay(r[dateCol], { allowSerial })
    const flag = flagCol !== null ? text(r[flagCol]) : ''
    const regular = flagCol === null ? true : TRUTHY.test(flag) && !FALSY.test(flag)
    const name = (nameCol !== null ? text(r[nameCol]) : '').slice(0, 100) || 'Day off'
    byDay.set(day, { day, name, regular })
  }
  const items = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day))
  const skipped = body.filter((r) => r.some((v) => !isBlank(v))).length - dated.length
  return { items, skipped: Math.max(0, skipped), hasFlagColumn: flagCol !== null }
}
