import { useState } from 'react'
import { BadgeCheck, CalendarOff, ClipboardCheck, Clock3, LogOut, Users } from 'lucide-react'
import { SchoolBrand } from './Brand.jsx'
import MyTime from './MyTime.jsx'
import AdminView from './AdminView.jsx'
import Holidays from './Holidays.jsx'
import Employees from './Employees.jsx'

function ExemptNotice() {
  return (
    <section className="dashboard-card">
      <div className="empty-state">
        <div className="empty-icon"><BadgeCheck size={26} aria-hidden="true" /></div>
        <h3>No timecard needed</h3>
        <p>Your position is exempt, so you don’t need to enter weekly timecards. If this doesn’t look right, please contact the school office.</p>
      </div>
    </section>
  )
}

export default function Portal({ me, onLogout, onProfileChange }) {
  const isAdmin = me.user.isAdmin
  // Only non-exempt (hourly) staff keep timecards.
  const keepsTime = me.employee?.nonExempt !== false
  const [tab, setTab] = useState(isAdmin ? 'staff' : 'mine')
  const firstName = (me.user.name || '').split(' ')[0]

  return (
    <div className="dashboard-layout">
      <header className="dashboard-header">
        <div className="dashboard-header-inner">
          <SchoolBrand />
          <div className="header-account">
            <span className="header-email">{me.user.email}</span>
            <button type="button" className="dashboard-back" onClick={onLogout}>
              <LogOut size={17} aria-hidden="true" /> Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="dashboard-main">
        <div className="dashboard-intro">
          <div className="login-kicker">
            <p className="eyebrow">Weekly timecards</p>
            {isAdmin && <span className="role-chip">Administrator</span>}
            {!keepsTime && <span className="role-chip">Exempt</span>}
          </div>
          <h1>{firstName ? `Hello, ${firstName}.` : 'Hello.'}</h1>
        </div>

        {isAdmin && (
          <div className="tab-bar" role="tablist" aria-label="Portal sections">
            <button type="button" role="tab" aria-selected={tab === 'staff'} className={tab === 'staff' ? 'is-active' : ''} onClick={() => setTab('staff')}>
              <ClipboardCheck size={17} aria-hidden="true" /> Payroll
            </button>
            <button type="button" role="tab" aria-selected={tab === 'employees'} className={tab === 'employees' ? 'is-active' : ''} onClick={() => setTab('employees')}>
              <Users size={17} aria-hidden="true" /> Employees
            </button>
            <button type="button" role="tab" aria-selected={tab === 'holidays'} className={tab === 'holidays' ? 'is-active' : ''} onClick={() => setTab('holidays')}>
              <CalendarOff size={17} aria-hidden="true" /> Holidays
            </button>
            {keepsTime && (
              <button type="button" role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'is-active' : ''} onClick={() => setTab('mine')}>
                <Clock3 size={17} aria-hidden="true" /> My time
              </button>
            )}
          </div>
        )}

        <div role={isAdmin ? 'tabpanel' : undefined}>
          {isAdmin && tab === 'staff' ? <AdminView />
            : isAdmin && tab === 'employees' ? <Employees />
            : isAdmin && tab === 'holidays' ? <Holidays />
            : isAdmin ? <AdminView />
            : keepsTime ? <MyTime me={me} onProfileChange={onProfileChange} />
            : <ExemptNotice />}
        </div>
      </main>
    </div>
  )
}
