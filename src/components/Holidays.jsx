import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarOff, FileSpreadsheet, Plus, Trash2, Upload } from 'lucide-react'
import { readHolidayRows } from '../lib/holidayImport.js'
import { api } from '../lib/api.js'
import { formatDay } from '../lib/format.js'
import { ErrorBanner } from './ui.jsx'

const schoolYear = (day) => {
  const [y, m] = day.split('-').map(Number)
  const start = m >= 8 ? y : y - 1
  return `${start}–${String(start + 1).slice(2)}`
}

/** Preview of the dates found in an Excel file, before they're imported. */
function ImportPreview({ file, existing, onImported, onCancel }) {
  const [sheets, setSheets] = useState(null)
  const [sheetName, setSheetName] = useState('')
  const [items, setItems] = useState([])
  const [skipped, setSkipped] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const { default: readExcelFile } = await import('read-excel-file/browser')
        const all = await readExcelFile(file)
        if (cancelled) return
        const parsed = all.map((sheet) => ({ name: sheet.sheet, ...readHolidayRows(sheet.data) }))
        const withDates = parsed.filter((p) => p.items.length)
        if (!withDates.length) throw new Error('No dates were found in that file. Use one column for the name and one for the date.')
        // Prefer a sheet called "holidays" (as in the timecard workbook), otherwise the one with the most dates.
        const best = withDates.find((p) => /holiday|day.?off/i.test(p.name)) ?? [...withDates].sort((a, b) => b.items.length - a.items.length)[0]
        setSheets(withDates)
        choose(best)
      } catch (err) {
        if (cancelled) return
        const unreadable = err.name === 'InvalidInputError' || /^[A-Z_]+$/.test(err.message ?? '') || /zip|xlsx|corrupt/i.test(err.message ?? '')
        setError(unreadable ? 'That file couldn’t be read. Open it in Excel, save it as an Excel Workbook (.xlsx), and try again.' : err.message)
      }
    })()
    return () => { cancelled = true }
  }, [file])

  function choose(sheet) {
    setSheetName(sheet.name)
    setSkipped(sheet.skipped)
    setItems(sheet.items.map((item) => ({ ...item, include: true })))
  }

  const existingByDay = new Map(existing.map((h) => [h.day, h]))
  const selected = items.filter((i) => i.include)
  const years = [...new Set(items.map((i) => schoolYear(i.day)))]

  function toggle(index, field) {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, [field]: !item[field] } : item)))
  }

  async function importNow() {
    setBusy(true)
    setError('')
    try {
      const result = await api('POST', '/api/admin/holidays/import', {
        holidays: selected.map(({ day, name, regular }) => ({ day, name, regular })),
      })
      onImported(result)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="import-preview">
      <div className="import-preview-heading">
        <FileSpreadsheet size={18} aria-hidden="true" />
        <div>
          <h3>{file.name}</h3>
          <p>
            {sheets ? `${items.length} date${items.length === 1 ? '' : 's'} found${skipped ? `, ${skipped} row${skipped === 1 ? '' : 's'} without a date skipped` : ''}${years.length ? ` · ${years.join(', ')} school year${years.length > 1 ? 's' : ''}` : ''}` : 'Reading the file…'}
          </p>
        </div>
        {sheets && sheets.length > 1 && (
          <label className="stack-field sheet-select">
            <span>Sheet</span>
            <select value={sheetName} onChange={(e) => choose(sheets.find((s) => s.name === e.target.value))}>
              {sheets.map((s) => <option key={s.name} value={s.name}>{s.name} ({s.items.length})</option>)}
            </select>
          </label>
        )}
      </div>
      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {items.length > 0 && (
        <>
          <div className="import-table-wrap">
            <table className="import-table">
              <thead>
                <tr>
                  <th scope="col"><span className="visually-hidden">Include</span></th>
                  <th scope="col">Date</th>
                  <th scope="col">Name</th>
                  <th scope="col">Regular holiday</th>
                  <th scope="col"><span className="visually-hidden">Notes</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, i) => {
                  const current = existingByDay.get(item.day)
                  return (
                    <tr key={item.day} className={item.include ? '' : 'is-excluded'}>
                      <td><input type="checkbox" checked={item.include} onChange={() => toggle(i, 'include')} aria-label={`Import ${item.name} on ${formatDay(item.day)}`} /></td>
                      <td className="holiday-date">{formatDay(item.day)}</td>
                      <td>{item.name}</td>
                      <td><input type="checkbox" checked={item.regular} onChange={() => toggle(i, 'regular')} aria-label={`${item.name} is a regular holiday`} /></td>
                      <td>{current && <span className="tag">{current.name === item.name && Boolean(current.regular) === item.regular ? 'Already added' : `Replaces “${current.name}”`}</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="employee-form-actions">
            <span className="muted-note">Check “Regular holiday” for paid holidays; leave it unchecked for extra days off.</span>
            <span className="spacer" />
            <button type="button" className="secondary-button" onClick={onCancel} disabled={busy}>Cancel</button>
            <button type="button" className="primary-button compact" onClick={importNow} disabled={busy || !selected.length}>
              {busy ? 'Importing…' : `Import ${selected.length} date${selected.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </>
      )}
      {!items.length && error && (
        <div className="employee-form-actions"><span className="spacer" /><button type="button" className="secondary-button" onClick={onCancel}>Close</button></div>
      )}
    </div>
  )
}

/** School holidays and days off. They show in red on everyone's timecard. */
export default function Holidays() {
  const [list, setList] = useState(null)
  const [day, setDay] = useState('')
  const [name, setName] = useState('')
  const [regular, setRegular] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [importFile, setImportFile] = useState(null)
  const fileRef = useRef(null)

  const load = useCallback(async () => {
    try { setList(await api('GET', '/api/holidays')) } catch (err) { setError(err.message) }
  }, [])

  useEffect(() => { load() }, [load])

  async function add(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('POST', '/api/admin/holidays', { day, name, regular })
      setDay('')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(holiday) {
    if (!window.confirm(`Remove ${holiday.name} (${formatDay(holiday.day)})?`)) return
    try { await api('DELETE', `/api/admin/holidays/${holiday.id}`); await load() } catch (err) { setError(err.message) }
  }

  const regularCount = list?.filter((h) => h.regular).length ?? 0
  const extraCount = (list?.length ?? 0) - regularCount

  // Group by school year (August–July).
  const groups = []
  for (const holiday of list ?? []) {
    const [y, m] = holiday.day.split('-').map(Number)
    const start = m >= 8 ? y : y - 1
    const label = `${start}–${String(start + 1).slice(2)} school year`
    const last = groups[groups.length - 1]
    if (last && last.label === label) last.items.push(holiday)
    else groups.push({ label, items: [holiday] })
  }

  return (
    <div className="admin-view">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2 className="panel-title">Holidays &amp; days off</h2>
            <p className="panel-subtitle">These dates show in red on every staff timecard.</p>
          </div>
          <dl className="mini-stats">
            <div><dt>Regular holidays</dt><dd>{regularCount}</dd></div>
            <div><dt>Extra days off</dt><dd>{extraCount}</dd></div>
            <div><dt>Total days</dt><dd>{regularCount + extraCount}</dd></div>
          </dl>
        </div>

        <div className="holiday-import">
          <input
            ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setNotice(''); setImportFile(f) } }}
          />
          <button type="button" className="secondary-button" onClick={() => fileRef.current?.click()} disabled={Boolean(importFile)}>
            <Upload size={16} aria-hidden="true" /> Import from Excel
          </button>
          <p className="muted-note">Use an .xlsx file with a column for the name, a column for the date, and an “X” in a third column for regular holidays, like the holidays sheet in the timecard workbook.</p>
        </div>
        {notice && <div className="form-notice" role="status"><span>{notice}</span></div>}
        {importFile && (
          <ImportPreview
            key={importFile.name + importFile.lastModified}
            file={importFile}
            existing={list ?? []}
            onCancel={() => setImportFile(null)}
            onImported={async (result) => {
              setImportFile(null)
              setNotice(`Imported ${result.added} new date${result.added === 1 ? '' : 's'}${result.updated ? ` and updated ${result.updated}` : ''}.`)
              await load()
            }}
          />
        )}

        <form className="holiday-form" onSubmit={add}>
          <label className="stack-field">
            <span>Date</span>
            <input type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
          </label>
          <label className="stack-field grow">
            <span>Name</span>
            <input type="text" maxLength={100} value={name} placeholder="e.g. Thanksgiving" onChange={(e) => setName(e.target.value)} required />
          </label>
          <label className="check-field">
            <input type="checkbox" checked={regular} onChange={(e) => setRegular(e.target.checked)} />
            <span>Regular holiday</span>
          </label>
          <button type="submit" className="secondary-button" disabled={busy || !day || !name.trim()}>
            <Plus size={16} aria-hidden="true" /> Add day
          </button>
        </form>
        <ErrorBanner message={error} onDismiss={() => setError('')} />

        {!list ? (
          <p className="muted-line">Loading…</p>
        ) : list.length ? (
          groups.map((group) => (
            <div key={group.label} className="holiday-group">
              <h3 className="eyebrow">{group.label}</h3>
              <ul className="holiday-list">
                {group.items.map((h) => (
                  <li key={h.id}>
                    <span className="holiday-date">{formatDay(h.day)}</span>
                    <span className="holiday-name">{h.name}</span>
                    <span className={`tag ${h.regular ? 'tag-strong' : ''}`}>{h.regular ? 'Regular holiday' : 'Extra day off'}</span>
                    <button type="button" className="icon-button small danger" onClick={() => remove(h)} aria-label={`Remove ${h.name}`}>
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><CalendarOff size={26} aria-hidden="true" /></div>
            <h3>No days off yet</h3>
            <p>Add Labor Day, fall break, Thanksgiving, Christmas break and so on.</p>
          </div>
        )}
      </section>
    </div>
  )
}
