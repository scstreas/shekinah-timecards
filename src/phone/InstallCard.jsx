import { useEffect, useState } from 'react'
import { Share, Smartphone, X } from 'lucide-react'
import { isInstalled } from '../lib/view.js'

const DISMISS_KEY = 'timecards:install-dismissed'

// Chrome on Android offers its own install prompt. It can fire before this card is on screen, so catch it early.
let deferredPrompt = null
const listeners = new Set()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event
    listeners.forEach((fn) => fn())
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    listeners.forEach((fn) => fn())
  })
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

function wasDismissed() {
  try { return localStorage.getItem(DISMISS_KEY) === '1' } catch { return false }
}

/** Suggests adding the app to the home screen, so it opens full-screen like any other app. */
export default function InstallCard() {
  const [, rerender] = useState(0)
  const [hidden, setHidden] = useState(() => isInstalled() || wasDismissed())

  useEffect(() => {
    const update = () => rerender((n) => n + 1)
    listeners.add(update)
    return () => listeners.delete(update)
  }, [])

  if (hidden || isInstalled()) return null
  const canPrompt = Boolean(deferredPrompt)
  if (!canPrompt && !isIos()) return null

  function dismiss() {
    try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* private browsing */ }
    setHidden(true)
  }

  async function install() {
    const prompt = deferredPrompt
    if (!prompt) return
    deferredPrompt = null
    prompt.prompt()
    await prompt.userChoice.catch(() => null)
    rerender((n) => n + 1)
  }

  return (
    <aside className="phone-card phone-install">
      <Smartphone size={22} aria-hidden="true" />
      <div>
        <strong>Add Timecards to your home screen</strong>
        {canPrompt ? (
          <p>It opens full-screen, like any other app.</p>
        ) : (
          <p>In Safari, tap <Share size={14} aria-label="Share" /> Share, then <b>Add to Home Screen</b>.</p>
        )}
        {canPrompt && <button type="button" className="primary-button compact" onClick={install}>Install app</button>}
      </div>
      <button type="button" className="icon-button small" onClick={dismiss} aria-label="Don’t show again"><X size={16} aria-hidden="true" /></button>
    </aside>
  )
}
