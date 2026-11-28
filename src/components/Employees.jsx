import { useCallback, useEffect, useState } from 'react'
import { Clock3, Mail, Pencil, Plus, Send, Trash2, UserPlus, Users, X } from 'lucide-react'
import { api } from '../lib/api.js'
import { payrollTotals } from '../lib/pay.js'
import { displayName, formatFte, formatMoney, formatSalary } from '../lib/format.js'
import { ErrorBanner } from './ui.jsx'

const STATUS = {
  not_invited: { label: 'Not invited', className: 'status-open' },
  invited: { label: 'Invite sent', className: 'status-submitted' },
  active: { label: 'Signed up', className: 'status-approved' },
  no_account: { label: 'No sign-in account', className: 'status-returned' },
  unknown: { label: 'Unknown', className: 'status-open' },
}

const fteToPercent = (fte) => String(Math.round(Number(fte ?? 1) * 10000) / 100)

function EmployeeForm({ employee, onSave, onCancel, onDelete, busy }) {
  const isNew = !employee
  const [fullName, setFullName] = useState(employee?.fullName ?? '')
  const [email, setEmail] = useState(employee?.email ?? '')
  const [salary, setSalary] = useState(employee?.annualSalary ?? '')
  const [fte, setFte] = useState(fteToPercent(employee?.fte))
  const [active, setActive] = useState(employee?.active ?? true)
  const [nonExempt, setNonExempt] = useState(employee?.nonExempt ?? true)
  const [sendInvite, setSendInvite] = useState(true)

  const hourly = payrollTotals([], { annualSalary: salary === '' ? null : Number(salary), fte: Number(fte) / 100 }).hourlyRate

  function submit(event) {
    event.preventDefault()
    onSave({
      fullName,
      email,
      annualSalary: salary === '' ? null : Number(salary),
      fte: Number(fte) / 100,
      nonExempt,
      ...(isNew ? { sendInvite } : { active }),
    })
  }

  return (
    <form className="employee-form" onSubmit={submit}>
      <div className="employee-form-grid">
        <label className="stack-field">
          <span>Name</span>
          <input type="text" autoComplete="off" maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="First and last name" required />
        </label>
        <label className="stack-field">
          <span>Email address</span>
          <input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@school.org" required />
        </label>
        <label className="stack-field">
          <span>Annual salary</span>
          <span className="affix-input">
            <span aria-hidden="true">$</span>
            <input type="number" inputMode="decimal" min="0" step="0.01" value={salary} onChange={(e) => setSalary(e.target.value)} placeholder="e.g. 40560" />
          </span>
        </label>
        <label className="stack-field">
          <span>FTE</span>
          <span className="affix-input">
            <input type="number" inputMode="decimal" min="1" max="150" step="0.1" value={fte} onChange={(e) => setFte(e.target.value)} required />
            <span aria-hidden="true">%</span>
          </span>
        </label>
      </div>
      <p className="muted-note">
        Hourly rate for overtime: <strong>{hourly ? formatMoney(hourly) : '—'}</strong> (annual salary ÷ (2080 × FTE)).
        {!isNew && employee.status !== 'not_invited' && ' Changing the email also changes the address they sign in with.'}
      </p>
      <label className="check-field">
        <input type="checkbox" checked={nonExempt} onChange={(e) => setNonExempt(e.target.checked)} />
        <span>Non-exempt (enters weekly timecards and appears on the Payroll tab)</span>
      </label>
      <div className="employee-form-actions">
        {isNew ? (
          <label className="check-field">
            <input type="checkbox" checked={sendInvite} onChange={(e) => setSendInvite(e.target.checked)} />
            <span>Email an invitation now</span>
          </label>
        ) : (
          <label className="check-field">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span>Active (on payroll and can sign in)</span>
          </label>
        )}
        <span className="spacer" />
        {onDelete && (
          <button type="button" className="text-button danger-text" onClick={onDelete} disabled={busy}>
            <Trash2 size={15} aria-hidden="true" /> Delete
          </button>
        )}
        <button type="button" className="secondary-button" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="submit" className="primary-button compact" disabled={busy || !fullName.trim() || !email.trim()}>
          {busy ? 'Saving…' : isNew ? (sendInvite ? 'Add & send invite' : 'Add employee') : 'Save changes'}
        </button>
      </div>
    </form>
  )
}

const FILTERS = [
  ['active', 'Active'],
  ['inactive', 'Inactive'],
  ['all', 'All'],
]

export default function Employees({ onEnterTime }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(null)
  const [filter, setFilter] = useState('active')

  const load = useCallback(async () => {
    try { setData(await api('GET', '/admin-api/employees')) } catch (err) { setError(err.message) }
  }, [])

  useEffect(() => { load() }, [load])

  async function run(key, fn) {
    setBusy(key)
    setError('')
    setNotice('')
    try { await fn(); await load() } catch (err) { setError(err.message) } finally { setBusy(null) }
  }

  const add = (values) => run('new', async () => {
    const result = await api('POST', '/admin-api/employees', values)
    setAdding(false)
    if (result.inviteError) setError(result.inviteError)
    else setNotice(result.invited ? `Invitation emailed to ${values.email.trim()}.` : `${values.fullName.trim()} was added. Send the invitation when you're ready.`)
  })

  const save = (employee, values) => run(employee.id, async () => {
    const result = await api('PATCH', `/admin-api/employees/${encodeURIComponent(employee.id)}`, values)
    setEditing(null)
    setNotice(result.reinvited ? `Saved, and a new invitation was emailed to ${values.email.trim()}.` : `Saved ${values.fullName.trim()}.`)
  })

  const invite = (employee) => run(employee.id, async () => {
    await api('POST', `/admin-api/employees/${encodeURIComponent(employee.id)}/invite`)
    setNotice(`Invitation emailed to ${employee.email}.`)
  })

  const remove = (employee) => {
    if (!window.confirm(`Delete ${displayName(employee)}? They haven't been invited yet, so nothing else is affected.`)) return
    run(employee.id, async () => {
      await api('DELETE', `/admin-api/employees/${encodeURIComponent(employee.id)}`)
      setEditing(null)
    })
  }

  const list = data?.employees ?? []
  const visible = list.filter((e) => filter === 'all' || (filter === 'active' ? e.active : !e.active))
  const counts = { active: list.filter((e) => e.active).length, inactive: list.filter((e) => !e.active).length, all: list.length }

  return (
    <div className="admin-view">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2 className="panel-title">Employees</h2>
            <p className="panel-subtitle">Add staff, set their pay and FTE, and email them an invitation to sign in. You can enter time for non-exempt staff right away, even before inviting them. Only non-exempt staff keep timecards and appear on payroll.</p>
          </div>
          {!adding && (
            <button type="button" className="primary-button compact" onClick={() => { setAdding(true); setEditing(null) }}>
              <UserPlus size={16} aria-hidden="true" /> Add employee
            </button>
          )}
        </div>

        {adding && (
          <div className="employee-editor is-new">
            <h3 className="editor-title"><Plus size={16} aria-hidden="true" /> New employee</h3>
            <EmployeeForm onSave={add} onCancel={() => setAdding(false)} busy={busy === 'new'} />
          </div>
        )}

        {notice && (
          <div className="form-notice" role="status">
            <Mail size={16} aria-hidden="true" />
            <span>{notice}</span>
            <button type="button" className="icon-button small" onClick={() => setNotice('')} aria-label="Dismiss"><X size={15} aria-hidden="true" /></button>
          </div>
        )}
        <ErrorBanner message={error} onDismiss={() => setError('')} />
        {data && !data.identityAvailable && (
          <p className="muted-note">Sign-in status couldn’t be loaded right now, so invitation status isn’t shown.</p>
        )}

        <div className="filter-row employee-filters" role="group" aria-label="Filter employees">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" className={`filter-chip ${filter === key ? 'is-active' : ''}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label}<span>{counts[key]}</span>
            </button>
          ))}
        </div>

        {!data ? (
          error ? null : <p className="muted-line">Loading employees…</p>
        ) : visible.length ? (
          <div className="payroll-table-wrap">
            <table className="payroll-table employee-table">
              <thead>
                <tr>
                  <th scope="col">Employee</th>
                  <th scope="col" className="num">Annual salary</th>
                  <th scope="col" className="num">FTE</th>
                  <th scope="col" className="num">Hourly rate</th>
                  <th scope="col" className="num">Regular pay<small>per payroll</small></th>
                  <th scope="col">Sign-in</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((employee) => {
                  const t = payrollTotals([], employee)
                  const status = STATUS[employee.status] ?? STATUS.unknown
                  const canInvite = employee.active && ['not_invited', 'invited', 'no_account'].includes(employee.status)
                  if (editing === employee.id) {
                    return (
                      <tr key={employee.id} className="is-editing">
                        <td colSpan={7}>
                          <div className="employee-editor">
                            <h3 className="editor-title"><Pencil size={15} aria-hidden="true" /> {displayName(employee)}</h3>
                            <EmployeeForm
                              employee={employee}
                              busy={busy === employee.id}
                              onSave={(values) => save(employee, values)}
                              onCancel={() => setEditing(null)}
                              onDelete={employee.status === 'not_invited' && !employee.hasEntries ? () => remove(employee) : null}
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  }
                  return (
                    <tr key={employee.id} className={employee.active ? '' : 'is-inactive'}>
                      <th scope="row">
                        <span className="employee-name">
                          <strong>
                            {displayName(employee)}
                            {employee.isAdmin && <span className="role-chip small">Admin</span>}
                            {!employee.nonExempt && <span className="role-chip small exempt-chip" title="Exempt: no timecards, not on payroll">Exempt</span>}
                          </strong>
                          <small>{employee.email}</small>
                        </span>
                      </th>
                      <td className="num">{formatSalary(t.annualSalary)}</td>
                      <td className="num">{formatFte(employee.fte)}</td>
                      <td className="num">{formatMoney(t.hourlyRate)}</td>
                      <td className="num">{formatMoney(t.regularPay)}</td>
                      <td>
                        <span className={`status-pill ${employee.active ? status.className : 'status-open'}`}>{employee.active ? status.label : 'Inactive'}</span>
                        {employee.status === 'invited' && employee.invitedAt && (
                          <small>Sent {new Date(employee.invitedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small>
                        )}
                      </td>
                      <td>
                        <div className="row-actions">
                          {canInvite && (
                            <button type="button" className="secondary-button small-button" disabled={Boolean(busy)} onClick={() => invite(employee)}>
                              <Send size={14} aria-hidden="true" /> {busy === employee.id ? 'Sending…' : employee.status === 'invited' ? 'Resend invite' : 'Send invite'}
                            </button>
                          )}
                          {onEnterTime && employee.active && employee.nonExempt && (
                            <button type="button" className="secondary-button small-button" disabled={Boolean(busy)} onClick={() => onEnterTime(employee.id)} title="Open this employee’s timecard on the Payroll tab">
                              <Clock3 size={14} aria-hidden="true" /> Enter time
                            </button>
                          )}
                          <button type="button" className="icon-button small" onClick={() => { setEditing(employee.id); setAdding(false) }} aria-label={`Edit ${displayName(employee)}`} disabled={Boolean(busy)}>
                            <Pencil size={15} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><Users size={26} aria-hidden="true" /></div>
            <h3>{list.length ? 'Nobody here' : 'No employees yet'}</h3>
            <p>{list.length ? 'No employees match this filter.' : 'Add your first employee to send them an invitation.'}</p>
          </div>
        )}
      </section>
    </div>
  )
}
