import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import {
  WEEKDAYS,
  validateOfficeHourSessions,
  validateRoomInput,
} from '../facultyHoursUtils';

function normalizeInitialSessions(officeHours) {
  if (!Array.isArray(officeHours)) return [];
  return officeHours.map((slot) => ({
    weekday: Number(slot.weekday ?? 0),
    start_time: String(slot.start_time || '11:00').slice(0, 5),
    end_time: String(slot.end_time || '13:00').slice(0, 5),
  }));
}

export default function FacultyFormModal({
  mode, // 'self' | 'admin-create' | 'admin-edit'
  initialData,
  departments = [],
  linkableUsers = [],
  onClose,
  onSubmit,
}) {
  const isSelf = mode === 'self';
  const isCreate = mode === 'admin-create';

  const [name, setName] = useState(initialData?.name || '');
  const [initial, setInitial] = useState(initialData?.initial || '');
  const [designation, setDesignation] = useState(initialData?.designation || '');
  const [email, setEmail] = useState(initialData?.email || '');
  const [department, setDepartment] = useState(
    initialData?.department ? String(initialData.department) : (departments[0]?.id ? String(departments[0].id) : '')
  );
  const [roomNumber, setRoomNumber] = useState(initialData?.room_number || '');
  const [phoneExt, setPhoneExt] = useState(initialData?.phone_ext || '');
  const [isAvailable, setIsAvailable] = useState(
    initialData?.is_available !== undefined ? Boolean(initialData.is_available) : true
  );
  const [isActive, setIsActive] = useState(
    initialData?.is_active !== undefined ? Boolean(initialData.is_active) : true
  );
  const [userId, setUserId] = useState(
    initialData?.user_id ? String(initialData.user_id) : ''
  );
  const [notes, setNotes] = useState(initialData?.notes || '');
  const [sessions, setSessions] = useState(() => normalizeInitialSessions(initialData?.office_hours));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  function handleAddSession() {
    setSessions((prev) => [
      ...prev,
      { weekday: 0, start_time: '11:00', end_time: '13:00' },
    ]);
  }

  function handleSessionChange(index, field, value) {
    setSessions((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? { ...item, [field]: field === 'weekday' ? Number(value) : value }
          : item
      )
    );
  }

  function handleRemoveSession(index) {
    setSessions((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    setError('');

    if (!isSelf) {
      if (!name.trim()) {
        setError('Faculty name is required.');
        return;
      }
      if (!department) {
        setError('Please select a department.');
        return;
      }
    }

    const roomErr = validateRoomInput(roomNumber);
    if (roomErr) {
      setError(roomErr);
      return;
    }

    const scheduleErr = validateOfficeHourSessions(sessions);
    if (scheduleErr) {
      setError(scheduleErr);
      return;
    }

    const cleanSessions = sessions.map((s) => ({
      weekday: Number(s.weekday),
      start_time: String(s.start_time).slice(0, 5),
      end_time: String(s.end_time).slice(0, 5),
    }));

    const payload = isSelf
      ? {
          room_number: roomNumber.trim(),
          is_available: isAvailable,
          office_hours: cleanSessions,
        }
      : {
          name: name.trim(),
          initial: initial.trim(),
          designation: designation.trim(),
          email: email.trim() || null,
          department: Number(department),
          room_number: roomNumber.trim(),
          phone_ext: phoneExt.trim(),
          is_available: isAvailable,
          is_active: isActive,
          user_id: userId ? Number(userId) : null,
          notes: notes.trim(),
          office_hours: cleanSessions,
        };

    setSaving(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(err.message || 'Could not save changes.');
      setSaving(false);
    }
  }

  const title = isSelf
    ? 'Edit My Office Hours & Room'
    : isCreate
    ? 'Add Faculty Directory Entry'
    : `Edit Faculty: ${initialData?.name || ''}`;

  const availableUsers = linkableUsers.filter(
    (u) => !u.linked_faculty_id || String(u.linked_faculty_id) === String(initialData?.id)
  );

  return (
    <div
      className="foh-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="foh-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="foh-modal-title"
      >
        <div className="foh-modal-head">
          <h2 id="foh-modal-title">{title}</h2>
          <button
            type="button"
            className="foh-modal-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close modal"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form className="foh-form" onSubmit={handleFormSubmit} noValidate>
          {isSelf && initialData && (
            <div className="foh-self-summary">
              <div>
                <strong>{initialData.name}</strong>
                <span>{initialData.department_name}</span>
              </div>
              {initialData.email && <span>{initialData.email}</span>}
            </div>
          )}

          {!isSelf && (
            <>
              <div className="foh-form-grid">
                <label className="foh-field">
                  <span>Full name *</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Dr. ASM Jahid Hasan"
                    maxLength={200}
                    required
                  />
                </label>

                <label className="foh-field">
                  <span>Department *</span>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    required
                  >
                    <option value="">Select department</option>
                    {departments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="foh-form-grid">
                <label className="foh-field">
                  <span>Official email</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@northsouth.edu"
                  />
                </label>

                <label className="foh-field">
                  <span>Faculty initial</span>
                  <input
                    type="text"
                    value={initial}
                    onChange={(e) => setInitial(e.target.value)}
                    placeholder="e.g. AJH"
                    maxLength={20}
                  />
                </label>
              </div>

              <div className="foh-form-grid">
                <label className="foh-field">
                  <span>Designation / Rank</span>
                  <input
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Assistant Professor"
                    maxLength={200}
                  />
                </label>

                <label className="foh-field">
                  <span>Linked user account</span>
                  <select
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                  >
                    <option value="">Not linked to an account</option>
                    {availableUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.username}{u.email ? ` · ${u.email}` : ''})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}

          <div className="foh-form-grid">
            <label className="foh-field">
              <span>Office room number</span>
              <input
                type="text"
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                placeholder="e.g. SAC 1046A"
                maxLength={50}
              />
            </label>

            {!isSelf ? (
              <label className="foh-field">
                <span>Phone extension</span>
                <input
                  type="text"
                  value={phoneExt}
                  onChange={(e) => setPhoneExt(e.target.value)}
                  placeholder="e.g. 1535"
                  maxLength={50}
                />
              </label>
            ) : (
              <div className="foh-field foh-field-toggle">
                <span>Consultation status</span>
                <label className="foh-checkbox">
                  <input
                    type="checkbox"
                    checked={isAvailable}
                    onChange={(e) => setIsAvailable(e.target.checked)}
                  />
                  <span>Currently available for office hours</span>
                </label>
              </div>
            )}
          </div>

          {!isSelf && (
            <div className="foh-form-checks">
              <label className="foh-checkbox">
                <input
                  type="checkbox"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                />
                <span>Currently available</span>
              </label>
              <label className="foh-checkbox">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>Active in student directory</span>
              </label>
            </div>
          )}

          {!isSelf && (
            <label className="foh-field">
              <span>Notes (optional)</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Semester or profile note"
                maxLength={255}
              />
            </label>
          )}

          <div className="foh-sessions-box">
            <div className="foh-sessions-head">
              <div>
                <h3>Weekly Office Hours</h3>
                <p>Add consultation slots or leave empty if office hours are not yet set.</p>
              </div>
              <button
                type="button"
                className="foh-btn foh-btn-secondary foh-btn-sm"
                onClick={handleAddSession}
              >
                <Plus size={15} aria-hidden="true" />
                <span>Add session</span>
              </button>
            </div>

            {sessions.length === 0 ? (
              <div className="foh-sessions-empty">
                No office-hour sessions added. Saving now will show &ldquo;Office hours not provided.&rdquo;
              </div>
            ) : (
              <div className="foh-sessions-list">
                {sessions.map((session, idx) => (
                  <div key={idx} className="foh-session-row">
                    <label className="foh-session-field">
                      <span className="foh-sr-only">Day for session {idx + 1}</span>
                      <select
                        aria-label={`Day for session ${idx + 1}`}
                        value={session.weekday}
                        onChange={(e) => handleSessionChange(idx, 'weekday', e.target.value)}
                      >
                        {WEEKDAYS.map((day) => (
                          <option key={day.value} value={day.value}>
                            {day.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="foh-session-field">
                      <span className="foh-sr-only">Start time for session {idx + 1}</span>
                      <input
                        type="time"
                        aria-label={`Start time for session ${idx + 1}`}
                        value={session.start_time}
                        onChange={(e) => handleSessionChange(idx, 'start_time', e.target.value)}
                        required
                      />
                    </label>

                    <span className="foh-session-sep" aria-hidden="true">to</span>

                    <label className="foh-session-field">
                      <span className="foh-sr-only">End time for session {idx + 1}</span>
                      <input
                        type="time"
                        aria-label={`End time for session ${idx + 1}`}
                        value={session.end_time}
                        onChange={(e) => handleSessionChange(idx, 'end_time', e.target.value)}
                        required
                      />
                    </label>

                    <button
                      type="button"
                      className="foh-icon-danger"
                      onClick={() => handleRemoveSession(idx)}
                      aria-label={`Remove session ${idx + 1}`}
                      title="Remove session"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="foh-form-error" role="alert">
              {error}
            </div>
          )}

          <div className="foh-modal-foot">
            <button
              type="button"
              className="foh-btn foh-btn-secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="foh-btn foh-btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving...' : isCreate ? 'Add Faculty' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
