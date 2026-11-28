import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api.js'

/**
 * Loads one week of the signed-in employee's timecard from the same API the full portal uses.
 * Pass `null` to skip loading. Answers for a week that's no longer asked for are ignored.
 */
export function useWeek(weekStart, reloadKey) {
  const [loaded, setLoaded] = useState(null)
  const [error, setError] = useState('')
  const latest = useRef(weekStart)
  latest.current = weekStart

  const load = useCallback(async () => {
    if (!weekStart) return
    try {
      const result = await api('GET', `/api/week?start=${weekStart}`)
      if (latest.current === weekStart) { setLoaded(result); setError('') }
    } catch (err) {
      if (latest.current === weekStart) setError(err.message)
    }
  }, [weekStart])

  useEffect(() => { load() }, [load, reloadKey])

  const data = loaded && loaded.weekStart === weekStart ? loaded : null
  return { data, error, reload: load }
}
