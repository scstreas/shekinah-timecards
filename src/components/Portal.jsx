import { useState } from 'react'
import { ClipboardCheck, Clock3, LogOut } from 'lucide-react'
import { SchoolBrand } from './Brand.jsx'
import MyTime from './MyTime.jsx'
import AdminView from './AdminView.jsx'

export default function Portal({ me, onLogout, onProfileChange }) {
  const isAdmin = me.user.isAdmin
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
            <p className="eyebrow">Employee timecards</p>
            {isAdmin && <span className="role-chip">Administrator</span>}
          </div>
          <h1>{firstName ? `Hello, ${firstName}.` : 'Hello.'}</h1>
        </div>

        {isAdmin && (
          <div className="tab-bar" role="tablist" aria-label="Portal sections">
            <button type="button" role="tab" aria-selected={tab === 'staff'} className={tab === 'staff' ? 'is-active' : ''} onClick={() => setTab('staff')}>
              <ClipboardCheck size={17} aria-hidden="true" /> Staff timecards
            </button>
            <button type="button" role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'is-active' : ''} onClick={() => setTab('mine')}>
              <Clock3 size={17} aria-hidden="true" /> My time
            </button>
          </div>
        )}

        <div role={isAdmin ? 'tabpanel' : undefined}>
          {tab === 'staff' && isAdmin ? <AdminView /> : <MyTime me={me} onProfileChange={onProfileChange} />}
        </div>
      </main>
    </div>
  )
}
