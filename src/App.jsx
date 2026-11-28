import { useRef, useState } from 'react'
import {
  ArrowLeft, ArrowRight, ArrowUpRight, CircleAlert, Clock3, Eye, EyeOff,
  FileText, Info, LayoutDashboard, LockKeyhole, Mail, ShieldCheck, Users,
} from 'lucide-react'

const employeePath = '/preview/employee'
const administratorPath = '/preview/administrator'

function SchoolBrand() {
  return (
    <div className="school-brand">
      <img className="school-mark" src="/shekinah.svg" width="46" height="46" alt="" />
      <span>Shekinah <span className="school-detail">Christian School</span></span>
    </div>
  )
}

function ClockIllustration() {
  return (
    <svg className="clock-illustration" viewBox="0 0 500 285" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id="dial-fill">
          <stop stopColor="#294b51" />
          <stop offset="1" stopColor="#142f39" />
        </radialGradient>
        <linearGradient id="orbit-line" x1="58" y1="198" x2="466" y2="97" gradientUnits="userSpaceOnUse">
          <stop stopColor="#e9c382" stopOpacity=".14" />
          <stop offset=".54" stopColor="#e9c382" stopOpacity=".7" />
          <stop offset="1" stopColor="#e9c382" stopOpacity=".23" />
        </linearGradient>
      </defs>
      <path d="M36 145h433M250 13v259" stroke="#9bb6b6" strokeOpacity=".22" strokeDasharray="2 6" />
      <circle cx="250" cy="145" r="122" stroke="#9bb6b6" strokeOpacity=".18" />
      <circle cx="250" cy="145" r="106" stroke="#9bb6b6" strokeOpacity=".29" />
      <ellipse cx="250" cy="146" rx="203" ry="61" transform="rotate(-17 250 146)" stroke="url(#orbit-line)" />
      <ellipse cx="250" cy="145" rx="166" ry="77" transform="rotate(18 250 145)" stroke="#a7c0b8" strokeOpacity=".22" strokeDasharray="2 5" />
      <circle cx="250" cy="145" r="87" fill="url(#dial-fill)" stroke="#dfb980" strokeOpacity=".76" />
      <circle cx="250" cy="145" r="77" stroke="#97b6b6" strokeOpacity=".25" />
      {Array.from({ length: 12 }, (_, index) => (
        <path
          key={index}
          d={index % 3 === 0 ? 'M250 75v9' : 'M250 75v4'}
          transform={`rotate(${index * 30} 250 145)`}
          stroke={index % 3 === 0 ? '#e9c382' : '#99b8b9'}
          strokeOpacity={index % 3 === 0 ? '.85' : '.55'}
          strokeLinecap="round"
        />
      ))}
      <path d="m223 120 27 25 42-35" stroke="#e9c382" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m250 145 23 27" stroke="#8aa9a7" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="250" cy="145" r="4.5" fill="#e9c382" />
      <path d="M73 58v18m-9-9h18M429 211v18m-9-9h18" stroke="#e9c382" strokeOpacity=".74" />
      <path d="M73 61v12m-6-6h12" stroke="#e9c382" strokeWidth="1.4" />
      <circle cx="103" cy="181" r="4" fill="#e9c382" />
      <circle cx="409" cy="89" r="3" fill="#e9c382" />
      <circle cx="143" cy="145" r="2.5" fill="#8db2ae" />
      <circle cx="357" cy="145" r="2.5" fill="#8db2ae" />
      <circle cx="250" cy="23" r="2" fill="#9cb7b7" />
      <circle cx="250" cy="267" r="2" fill="#9cb7b7" />
      <path d="M49 246h21l15-15h31m267-179h30l15-15h20" stroke="#9bb6b6" strokeOpacity=".28" />
      <circle cx="49" cy="246" r="2" fill="#9cb7b7" fillOpacity=".6" />
      <circle cx="448" cy="37" r="2" fill="#9cb7b7" fillOpacity=".6" />
    </svg>
  )
}

function BrandPanel() {
  return (
    <section className="brand-panel" aria-label="Shekinah Christian School employee timecards">
      <SchoolBrand />
      <div className="brand-copy">
        <p className="eyebrow brand-eyebrow">Faculty &amp; Staff</p>
        <p className="brand-title">Employee<br /><em>Timecards.</em></p>
        <p className="brand-description">The timekeeping portal for Shekinah Christian School staff.</p>
      </div>
      <ClockIllustration />
      <div className="brand-footer"><Clock3 size={15} aria-hidden="true" /> Staff timekeeping<span /></div>
    </section>
  )
}

function SignInForm() {
  const emailRef = useRef(null)
  const passwordRef = useRef(null)
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState({})
  const [notice, setNotice] = useState('')

  function clearFeedback(field) {
    setErrors((previous) => previous[field] ? { ...previous, [field]: undefined } : previous)
    setNotice('')
  }

  function handleSubmit(event) {
    event.preventDefault()
    const emailInput = emailRef.current
    const passwordInput = passwordRef.current
    const nextErrors = {}

    if (!emailInput.value.trim()) nextErrors.email = 'Enter an email address.'
    else if (emailInput.validity.typeMismatch) nextErrors.email = 'Enter a valid email address.'
    if (!passwordInput.value) nextErrors.password = 'Enter a password.'

    setErrors(nextErrors)
    setNotice('')
    if (nextErrors.email || nextErrors.password) {
      (nextErrors.email ? emailInput : passwordInput).focus()
      return
    }

    event.currentTarget.reset()
    setShowPassword(false)
    setNotice('Sign-in is not connected yet. No details were sent or saved by this app.')
  }

  return (
    <form className="sign-in-form" onSubmit={handleSubmit} noValidate>
      <div className="form-field">
        <label htmlFor="email">Email address</label>
        <div className="input-wrap">
          <Mail className="field-icon" size={18} aria-hidden="true" />
          <input
            ref={emailRef} id="email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none"
            spellCheck={false} placeholder="you@example.com" required onChange={() => clearFeedback('email')}
            aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'email-error' : undefined}
          />
        </div>
        {errors.email && <p id="email-error" className="field-error" role="alert"><CircleAlert size={14} aria-hidden="true" />{errors.email}</p>}
      </div>
      <div className="form-field">
        <label htmlFor="password">Password</label>
        <div className="input-wrap">
          <LockKeyhole className="field-icon" size={18} aria-hidden="true" />
          <input
            ref={passwordRef} id="password" type={showPassword ? 'text' : 'password'} autoComplete="off"
            placeholder="Enter a sample password" required onChange={() => clearFeedback('password')}
            aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'password-error' : undefined}
          />
          <button className="visibility-button" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
        {errors.password && <p id="password-error" className="field-error" role="alert"><CircleAlert size={14} aria-hidden="true" />{errors.password}</p>}
      </div>
      <div className="sign-in-actions">
        <button className="primary-button" type="submit">Sign in <ArrowRight size={18} aria-hidden="true" /></button>
        <div role="status">
          {notice && <p className="form-notice"><Info size={17} aria-hidden="true" />{notice}</p>}
        </div>
      </div>
    </form>
  )
}

function PreviewLinks() {
  return (
    <nav className="preview-links" aria-label="Dashboard previews">
      <p className="eyebrow">Explore the previews</p>
      <div className="preview-link-list">
        <a href={employeePath}>Employee home <ArrowUpRight size={15} aria-hidden="true" /></a>
        <a href={administratorPath}>Admin dashboard <ArrowUpRight size={15} aria-hidden="true" /></a>
      </div>
    </nav>
  )
}

function LoginPage() {
  return (
    <div className="login-layout">
      <BrandPanel />
      <main className="login-main">
        <div className="login-content">
          <header className="login-heading">
            <div className="login-kicker"><p className="eyebrow">Employee portal</p><span className="preview-badge">UI preview</span></div>
            <h1>Welcome back.</h1>
            <p>Try the sign-in form with sample details. Live sign-in isn’t connected yet.</p>
          </header>
          <SignInForm />
          <PreviewLinks />
        </div>
        <footer className="login-footer">
          <span>© Shekinah Christian School</span>
          <span><ShieldCheck size={15} aria-hidden="true" /> Staff portal</span>
        </footer>
      </main>
    </div>
  )
}

function DashboardPreview({ administrator }) {
  const role = administrator ? 'Administrator' : 'Employee'

  return (
    <div className="dashboard-layout">
      <header className="dashboard-header">
        <div className="dashboard-header-inner">
          <SchoolBrand />
          <a className="dashboard-back" href="/"><ArrowLeft size={17} aria-hidden="true" /> Back to sign-in</a>
        </div>
      </header>
      <main className="dashboard-main">
        <div className="dashboard-intro">
          <div className="login-kicker"><p className="eyebrow">Employee timecards</p><span className="preview-badge">UI preview</span></div>
          <h1>{administrator ? 'Administrator dashboard' : 'Employee home'}</h1>
          <p>{administrator ? 'A workspace for reviewing staff timecards.' : 'A workspace for keeping track of your time at Shekinah Christian School.'}</p>
        </div>
        <div className="dashboard-grid">
          <section className="dashboard-card">
            <div className="dashboard-card-heading">
              <FileText size={20} aria-hidden="true" />
              <h2>{administrator ? 'Timecard review' : 'Your timecards'}</h2>
            </div>
            <div className="empty-state">
              <div className="empty-icon"><Clock3 size={26} aria-hidden="true" /></div>
              <h3>{administrator ? 'No timecards to review' : 'No timecards to display'}</h3>
              <p>This preview doesn’t load or save timecards.</p>
            </div>
          </section>
          <aside className="dashboard-card dashboard-aside">
            <div className="dashboard-card-heading">
              {administrator ? <Users size={20} aria-hidden="true" /> : <LayoutDashboard size={20} aria-hidden="true" />}
              <h2>Preview access</h2>
            </div>
            <div className="dashboard-aside-content">
              <span className="role-chip">{role}</span>
              <p>You’re viewing the {role.toLowerCase()} layout, not a signed-in account.</p>
              <a href={administrator ? employeePath : administratorPath}>
                {administrator ? 'View employee preview' : 'View admin preview'} <ArrowUpRight size={15} aria-hidden="true" />
              </a>
            </div>
          </aside>
        </div>
      </main>
    </div>
  )
}

export default function App() {
  const path = window.location.pathname.replace(/\/$/, '')

  if (path === employeePath) return <DashboardPreview administrator={false} />
  if (path === administratorPath) return <DashboardPreview administrator />

  return <LoginPage />
}
