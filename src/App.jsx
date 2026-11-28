import { useCallback, useEffect, useRef, useState } from 'react'
import { AUTH_EVENTS, getUser, handleAuthCallback, logout, onAuthChange } from '@netlify/identity'
import { LoadingScreen, LoginScreen, SetPasswordScreen } from './components/AuthScreens.jsx'
import Portal from './components/Portal.jsx'
import { api } from './lib/api.js'

export default function App() {
  const [state, setState] = useState({ phase: 'loading' })
  const phaseRef = useRef(state.phase)
  phaseRef.current = state.phase

  const loadPortal = useCallback(async () => {
    try {
      const me = await api('GET', '/api/me')
      setState({ phase: 'portal', me })
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        await logout().catch(() => null)
        setState({ phase: 'login', notice: error.status === 403 ? error.message : 'Please sign in again.' })
      } else {
        setState({ phase: 'error', message: error.message })
      }
    }
  }, [])

  // Called from the login form and from the login event; whichever comes first wins.
  const enterPortal = useCallback(() => {
    if (phaseRef.current !== 'login') return
    phaseRef.current = 'loading'
    setState({ phase: 'loading' })
    loadPortal()
  }, [loadPortal])

  useEffect(() => {
    let cancelled = false

    async function start() {
      // Process invite, password-reset and confirmation links (they arrive as a URL hash).
      try {
        const result = await handleAuthCallback()
        if (cancelled) return
        if (result?.type === 'invite') return setState({ phase: 'set-password', mode: 'invite', token: result.token })
        if (result?.type === 'recovery') return setState({ phase: 'set-password', mode: 'recovery' })
      } catch {
        if (!cancelled) return setState({ phase: 'login', notice: 'That link has expired or was already used. Sign in, or ask the school office for a new one.' })
      }

      const user = await getUser()
      if (cancelled) return
      if (user) loadPortal()
      else setState({ phase: 'login' })
    }

    start()
    const unsubscribe = onAuthChange((event) => {
      // The set-password screen loads the portal itself once the new password is saved.
      if (event === AUTH_EVENTS.LOGIN) enterPortal()
      if (event === AUTH_EVENTS.LOGOUT) setState({ phase: 'login' })
    })
    return () => { cancelled = true; unsubscribe() }
  }, [loadPortal, enterPortal])

  async function handleLogout() {
    await logout().catch(() => null)
    setState({ phase: 'login' })
  }

  switch (state.phase) {
    case 'loading':
      return <LoadingScreen />
    case 'login':
      return <LoginScreen notice={state.notice} onSuccess={enterPortal} />
    case 'set-password':
      return (
        <SetPasswordScreen
          mode={state.mode}
          token={state.token}
          onDone={() => { setState({ phase: 'loading' }); loadPortal() }}
        />
      )
    case 'error':
      return (
        <div className="loading-screen">
          <p>{state.message}</p>
          <button className="secondary-button" type="button" onClick={() => { setState({ phase: 'loading' }); loadPortal() }}>Try again</button>
        </div>
      )
    default:
      return <Portal me={state.me} onLogout={handleLogout} onProfileChange={loadPortal} />
  }
}
