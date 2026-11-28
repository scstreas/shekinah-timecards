// Typed times on the weekly timecard, Excel-style: "7:45 AM", "7:45a", "745a", "3:45 pm", "15:45", "1545", "noon".
//
// Without AM/PM, a time is read the way a school day usually runs: 6:00–11:59 is morning, 12:00 is noon,
// and 1:00–5:59 is afternoon. An Out time is also moved to the afternoon if that's the only way it can
// come after its In time (In 7:45, Out 4:15 → 4:15 PM). The cell then shows the time it was read as.

/** Minutes after midnight, `null` for an empty cell, or `NaN` if it isn't a time. */
export function parseClock(text, { after } = {}) {
  const s = String(text ?? '').trim().toLowerCase().replace(/\s+/g, '').replace(/\./g, '')
  if (!s) return null
  if (s === 'noon') return 12 * 60
  if (s === 'midnight') return 0

  const match = /^(\d{1,2})(?::(\d{2}))?(a|p|am|pm)?$/.exec(s) ?? /^(\d{1,2})(\d{2})(a|p|am|pm)?$/.exec(s)
  if (!match) return NaN
  let hour = Number(match[1])
  const minute = match[2] ? Number(match[2]) : 0
  const suffix = match[3]?.[0]
  if (minute > 59) return NaN

  if (suffix) {
    if (hour < 1 || hour > 12) return NaN
    if (suffix === 'p' && hour < 12) hour += 12
    if (suffix === 'a' && hour === 12) hour = 0
    return hour * 60 + minute
  }

  if (hour > 23) return NaN
  if (hour === 0 || hour >= 13 || match[1].length === 2 && match[1].startsWith('0')) return hour * 60 + minute // 24-hour
  let minutes = hour * 60 + minute
  const lateStart = after !== undefined && after !== null && after >= 18 * 60 // Out after an evening In: 1–5 means after midnight
  if (hour >= 1 && hour <= 5 && !lateStart) minutes += 12 * 60
  if (after !== undefined && after !== null && !Number.isNaN(after) && minutes <= after && hour < 12 && minutes + 12 * 60 > after && minutes + 12 * 60 < 24 * 60) {
    minutes += 12 * 60
  }
  return minutes
}

/** "7:45 AM" for minutes after midnight. */
export function formatClockMinutes(minutes) {
  const h = Math.floor(minutes / 60) % 24
  const m = minutes % 60
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`
}

/** "HH:MM" (24-hour) for building dates. */
export const toHhMm = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** Reads an In/Out pair. Out is interpreted relative to In. */
export function parsePair(inText, outText) {
  const start = parseClock(inText)
  const end = parseClock(outText, { after: start })
  return { start, end }
}
