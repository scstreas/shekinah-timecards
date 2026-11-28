// Which version of the portal to show: the phone app (/app) or the full timecard (/).
const KEY = 'timecards:view'

export const viewFromPath = () => (/^\/app(\/|$)/.test(window.location.pathname) ? 'phone' : 'full')

/** A phone-sized touch screen. Tablets and laptops get the full timecard. */
export const looksLikePhone = () => window.matchMedia('(max-width: 700px) and (pointer: coarse)').matches

export function preferredView() {
  try { return localStorage.getItem(KEY) } catch { return null }
}

export function rememberView(view) {
  try { localStorage.setItem(KEY, view) } catch { /* private browsing */ }
}

/** True when opened from the home screen as an installed app. */
export const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
