import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { calendarImportRead, calendarImportSave } from '../api'
import ConfirmDialog from './ConfirmDialog'
import '../calendarImport.css'

const CALENDAR_IMPORT_CATEGORIES = ['deadline', 'exam', 'club_event', 'advising', 'other']

function calendarImportCountText(count) {
  return `${count} ${count === 1 ? 'event' : 'events'}`
}

export default function CalendarImportWindow({ attachmentId, onClose }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [rows, setRows] = useState([])
  const [tooMany, setTooMany] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [rowErrors, setRowErrors] = useState({})
  const [savedMessage, setSavedMessage] = useState('')
  // in development React runs effects twice; this stops a second (costly) read
  const calendarImportStarted = useRef(false)

  useEffect(() => {
    if (calendarImportStarted.current) return
    calendarImportStarted.current = true
    calendarImportRead(attachmentId)
      .then((data) => {
        setRows(data.rows || [])
        setTooMany(Boolean(data.too_many))
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [attachmentId])

  function handleCalendarImportChange(index, field, value) {
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    )
  }

  function handleCalendarImportReplaceToggle(index, eventId) {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row
        const current = row.replace_ids || []
        const next = current.includes(eventId)
          ? current.filter((id) => id !== eventId)
          : [...current, eventId]
        return { ...row, replace_ids: next }
      }),
    )
  }

  function handleCalendarImportSaveClick() {
    if (calendarImportReplaceCount > 0) {
      setConfirmReplace(true)
    } else {
      handleCalendarImportSave()
    }
  }

  function handleCalendarImportToggleAll() {
    const allTicked = rows.every((row) => row.include)
    setRows((prev) => prev.map((row) => ({ ...row, include: !allTicked })))
  }

  function handleCalendarImportToggle(index) {
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, include: !row.include } : row)),
    )
  }

  async function handleCalendarImportSave() {
    setConfirmReplace(false)
    setSaving(true)
    setSaveError('')
    setRowErrors({})
    try {
      // only ticked rows may replace anything
      const payload = rows.map((row) => ({
        ...row,
        replace_ids: row.include ? row.replace_ids || [] : [],
      }))
      const data = await calendarImportSave(payload)
      if (data.ok) {
        setSavedMessage(
          `${calendarImportCountText(data.saved)} added to your calendar.` +
            (data.replaced > 0 ? ` ${data.replaced} old replaced.` : ''),
        )
        setRows([])
      } else {
        const found = {}
        for (const item of data.errors) found[item.index] = item.message
        setRowErrors(found)
        setSaveError('Nothing was saved. Fix the marked rows or untick them.')
      }
    } catch (err) {
      setSaveError(err.message)
    }
    setSaving(false)
  }

  const calendarImportTicked = rows.filter((row) => row.include).length
  const calendarImportReplaceCount = new Set(
    rows.filter((row) => row.include).flatMap((row) => row.replace_ids || []),
  ).size

  return createPortal(
    <div className="cim-overlay">
      {confirmReplace && (
        <ConfirmDialog
          title="Replace old events?"
          message={`${calendarImportCountText(calendarImportReplaceCount)} of your own will be deleted for good and replaced by the new ones.`}
          confirmLabel="Replace and add"
          onConfirm={handleCalendarImportSave}
          onCancel={() => setConfirmReplace(false)}
        />
      )}
      <div className="cim-window">
        <div className="cim-header">
          <h3 className="cim-title">Add events to your calendar</h3>
          <button type="button" className="cim-close" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="cim-body">
          {loading && (
            <div className="cim-loading">
              <div className="cim-spinner" />
              <p>Reading your file, this can take up to a minute</p>
            </div>
          )}
          {error && <p className="cim-error">{error}</p>}
          {savedMessage && <p className="cim-success">{savedMessage}</p>}
          {!loading && !error && !savedMessage && rows.length === 0 && (
            <p>No events were found in this file.</p>
          )}
          {tooMany && (
            <p className="cim-note">
              The file has more than 150 events, so only the first 150 are shown.
            </p>
          )}
          {rows.length > 0 && (
            <table className="cim-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      checked={rows.every((row) => row.include)}
                      onChange={handleCalendarImportToggleAll}
                    />
                  </th>
                  <th>Title</th>
                  <th>Start</th>
                  <th>End</th>
                  <th>Category</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={index} className={row.include ? '' : 'cim-row-off'}>
                    <td>
                      <input
                        type="checkbox"
                        checked={row.include}
                        onChange={() => handleCalendarImportToggle(index)}
                      />
                    </td>
                    <td>
                      <input
                        type="text"
                        className="cim-input"
                        value={row.title}
                        onChange={(e) => handleCalendarImportChange(index, 'title', e.target.value)}
                      />
                      {rowErrors[index] && (
                        <div className="cim-row-error">{rowErrors[index]}</div>
                      )}
                      {(row.existing || []).map((item) => (
                        <div key={item.id} className="cim-existing">
                          {item.own ? (
                            <label>
                              <input
                                type="checkbox"
                                checked={(row.replace_ids || []).includes(item.id)}
                                onChange={() => handleCalendarImportReplaceToggle(index, item.id)}
                              />{' '}
                              Replace this one: {item.title} ({item.time})
                            </label>
                          ) : (
                            <span>
                              Also on this day: {item.title} ({item.time})
                            </span>
                          )}
                        </div>
                      ))}
                      {row.flags.map((flag) => (
                        <div key={flag.code} className="cim-flag">
                          {flag.message}
                        </div>
                      ))}
                    </td>
                    <td>
                      <input
                        type="date"
                        className="cim-input"
                        value={row.start_date || ''}
                        onChange={(e) => handleCalendarImportChange(index, 'start_date', e.target.value)}
                      />
                    </td>
                    <td>
                      <input
                        type="date"
                        className="cim-input"
                        value={row.end_date || ''}
                        onChange={(e) => handleCalendarImportChange(index, 'end_date', e.target.value)}
                      />
                    </td>
                    <td>
                      <select
                        className="cim-input"
                        value={row.category}
                        onChange={(e) => handleCalendarImportChange(index, 'category', e.target.value)}
                      >
                        {CALENDAR_IMPORT_CATEGORIES.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {rows.length > 0 && (
          <div className="cim-footer">
            {saveError && <span className="cim-error">{saveError}</span>}
            <button
              type="button"
              className="cim-save"
              onClick={handleCalendarImportSaveClick}
              disabled={saving || calendarImportTicked === 0}
            >
              {saving ? 'Saving...' : `Add ${calendarImportCountText(calendarImportTicked)}`}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}