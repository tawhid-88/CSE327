import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../accounts';
import { AppShell } from '../../shell';
import ConfirmDeactivateModal from '../components/ConfirmDeactivateModal';
import FacultyFormModal from '../components/FacultyFormModal';
import OfficeHoursBadges from '../components/OfficeHoursBadges';
import {
  createFacultyEntry,
  deactivateFacultyEntry,
  fetchFacultyDepartments,
  fetchFacultyDirectory,
  fetchFacultyMe,
  fetchLinkableUsers,
  updateFacultyEntry,
  updateMyOfficeInfo,
} from '../facultyHoursApi';
import { getInitials } from '../facultyHoursUtils';
import '../facultyHours.css';

export default function FacultyHoursPage() {
  const { isAdmin } = useAuth() || {};

  const [roleInfo, setRoleInfo] = useState({
    role: 'student',
    is_admin: Boolean(isAdmin),
    is_faculty: false,
    faculty_profile: null,
  });
  const [departments, setDepartments] = useState([]);
  const [allAcademicDepartments, setAllAcademicDepartments] = useState([]);
  const [linkableUsers, setLinkableUsers] = useState([]);

  const [facultyRows, setFacultyRows] = useState([]);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [includeInactive, setIncludeInactive] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState({ type: '', text: '' });
  const [reloadKey, setReloadKey] = useState(0);

  const [modalState, setModalState] = useState(null); // { mode: 'self' | 'admin-create' | 'admin-edit', data }
  const [deactivating, setDeactivating] = useState(null);

  const effectiveIsAdmin = Boolean(roleInfo.is_admin || isAdmin);
  const myProfile = roleInfo.faculty_profile;
  const effectiveIsFaculty = Boolean(roleInfo.is_faculty && myProfile);
  const showActionsColumn = effectiveIsAdmin || effectiveIsFaculty;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();

    Promise.all([
      fetchFacultyMe({ signal: controller.signal }),
      fetchFacultyDepartments({ signal: controller.signal }),
    ])
      .then(([meData, deptData]) => {
        setRoleInfo(meData);
        setDepartments(Array.isArray(deptData) ? deptData : []);

        if (meData?.is_admin) {
          return Promise.all([
            fetchFacultyDepartments({ includeAllAcademic: true, signal: controller.signal }),
            fetchLinkableUsers({ signal: controller.signal }),
          ]).then(([allDepts, users]) => {
            setAllAcademicDepartments(Array.isArray(allDepts) ? allDepts : []);
            setLinkableUsers(Array.isArray(users) ? users : []);
          });
        }
        return undefined;
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setError((prev) => prev || err.message || 'Could not load department filters.');
        }
      });

    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();

    fetchFacultyDirectory({
      search: debouncedSearch,
      department: selectedDepartment,
      includeInactive: effectiveIsAdmin && includeInactive,
      signal: controller.signal,
    })
      .then((data) => {
        setFacultyRows(Array.isArray(data?.results) ? data.results : []);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err.message || 'Could not load faculty directory.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [debouncedSearch, selectedDepartment, includeInactive, effectiveIsAdmin, reloadKey]);

  function triggerReload() {
    setLoading(true);
    setError('');
    setReloadKey((k) => k + 1);
  }

  function showNotice(type, text) {
    setNotice({ type, text });
  }

  function clearFilters() {
    setLoading(true);
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedDepartment('all');
  }

  async function handleModalSubmit(payload) {
    if (!modalState) return;
    if (modalState.mode === 'self') {
      const updated = await updateMyOfficeInfo(payload);
      setRoleInfo((prev) => ({ ...prev, faculty_profile: updated }));
      showNotice('ok', 'Your office hours and room number have been updated.');
    } else if (modalState.mode === 'admin-create') {
      const created = await createFacultyEntry(payload);
      showNotice('ok', `Added ${created.name} to the faculty directory.`);
    } else if (modalState.mode === 'admin-edit') {
      const updated = await updateFacultyEntry(modalState.data.id, payload);
      showNotice('ok', `Updated ${updated.name}.`);
    }
    setModalState(null);
    triggerReload();
  }

  async function handleDeactivateConfirm(faculty) {
    await deactivateFacultyEntry(faculty.id);
    setDeactivating(null);
    showNotice('ok', `${faculty.name} has been deactivated from the directory.`);
    triggerReload();
  }

  async function handleReactivate(faculty) {
    try {
      const updated = await updateFacultyEntry(faculty.id, { is_active: true });
      showNotice('ok', `${updated.name} has been reactivated.`);
      triggerReload();
    } catch (err) {
      showNotice('error', err.message || 'Could not reactivate faculty entry.');
    }
  }

  const hasFilters = Boolean(debouncedSearch || selectedDepartment !== 'all');

  return (
    <AppShell>
      <div className="foh-page">
        <div className="foh-container">
          <header className="foh-header">
            <div className="foh-header-copy">
              <h1 className="foh-title">Faculty Office Hours &amp; Contacts</h1>
              <p className="foh-subtitle">
                Find when and where to meet your faculty, and how to reach them.
              </p>
            </div>

            <div className="foh-header-actions">
              {effectiveIsFaculty && (
                <button
                  type="button"
                  className="foh-btn foh-btn-secondary"
                  onClick={() => setModalState({ mode: 'self', data: myProfile })}
                >
                  <Pencil size={16} aria-hidden="true" />
                  <span>Edit My Office Hours</span>
                </button>
              )}
              {effectiveIsAdmin && (
                <button
                  type="button"
                  className="foh-btn foh-btn-primary"
                  onClick={() => setModalState({ mode: 'admin-create', data: null })}
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>Add Faculty</span>
                </button>
              )}
            </div>
          </header>

          {notice.text && (
            <div
              className={`foh-banner ${notice.type === 'error' ? 'foh-banner-error' : 'foh-banner-ok'}`}
              role={notice.type === 'error' ? 'alert' : 'status'}
            >
              <div className="foh-banner-body">
                {notice.type === 'error' ? (
                  <AlertCircle size={17} aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={17} aria-hidden="true" />
                )}
                <span>{notice.text}</span>
              </div>
              <button
                type="button"
                className="foh-banner-close"
                onClick={() => setNotice({ type: '', text: '' })}
                aria-label="Dismiss notification"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          {effectiveIsFaculty && myProfile && (
            <div className="foh-self-strip">
              <div className="foh-self-strip-info">
                <UserCheck size={17} aria-hidden="true" />
                <span>
                  Signed in as faculty: <strong>{myProfile.name}</strong> ({myProfile.department_short})
                  {' · '}
                  Room: <strong>{myProfile.room_number || 'Room not provided.'}</strong>
                </span>
              </div>
              <button
                type="button"
                className="foh-link-btn"
                onClick={() => setModalState({ mode: 'self', data: myProfile })}
              >
                Update room or schedule
              </button>
            </div>
          )}

          <section className="foh-toolbar" aria-label="Search and department filters">
            <div className="foh-search-wrap">
              <Search size={18} className="foh-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="foh-search-input"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by faculty name, email, or room"
                aria-label="Search by faculty name, email, or room"
              />
              {searchInput && (
                <button
                  type="button"
                  className="foh-search-clear"
                  onClick={() => setSearchInput('')}
                  aria-label="Clear search"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="foh-dept-pills" role="group" aria-label="Filter by department">
              <button
                type="button"
                className={`foh-dept-pill ${selectedDepartment === 'all' ? 'foh-active' : ''}`}
                aria-pressed={selectedDepartment === 'all'}
                onClick={() => setSelectedDepartment('all')}
              >
                All
              </button>
              {departments.map((dept) => {
                const isSelected = String(selectedDepartment) === String(dept.id);
                return (
                  <button
                    key={dept.id}
                    type="button"
                    className={`foh-dept-pill ${isSelected ? 'foh-active' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedDepartment(String(dept.id))}
                    title={dept.name}
                  >
                    <span>{dept.short_name}</span>
                    {dept.faculty_count > 0 && (
                      <span className="foh-dept-count">{dept.faculty_count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          <div className="foh-meta-row">
            <span className="foh-results-count">
              {loading
                ? 'Loading faculty directory...'
                : `${facultyRows.length} ${facultyRows.length === 1 ? 'faculty member' : 'faculty members'} found`}
            </span>

            <div className="foh-meta-right">
              {hasFilters && (
                <button type="button" className="foh-link-btn" onClick={clearFilters}>
                  Reset filters
                </button>
              )}
              {effectiveIsAdmin && (
                <label className="foh-checkbox">
                  <input
                    type="checkbox"
                    checked={includeInactive}
                    onChange={(e) => setIncludeInactive(e.target.checked)}
                  />
                  <span>Show inactive entries</span>
                </label>
              )}
            </div>
          </div>

          {error && (
            <div className="foh-banner foh-banner-error" role="alert">
              <div className="foh-banner-body">
                <AlertCircle size={17} aria-hidden="true" />
                <span>{error}</span>
              </div>
              <button
                type="button"
                className="foh-btn foh-btn-secondary foh-btn-sm"
                onClick={triggerReload}
              >
                Try again
              </button>
            </div>
          )}

          {loading ? (
            <div className="foh-card foh-loading-card" aria-busy="true" role="status">
              <div className="foh-skeleton-row" />
              <div className="foh-skeleton-row" />
              <div className="foh-skeleton-row" />
              <div className="foh-skeleton-row" />
              <span className="foh-sr-only">Loading faculty office hours...</span>
            </div>
          ) : facultyRows.length === 0 ? (
            <div className="foh-card foh-empty-state">
              <Search size={28} aria-hidden="true" />
              <h2>
                {hasFilters
                  ? 'No matching faculty found'
                  : 'No faculty records available yet'}
              </h2>
              <p>
                {hasFilters
                  ? 'Try adjusting your search query or switching to All departments.'
                  : 'Faculty office-hour entries will appear here once added by an administrator.'}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  className="foh-btn foh-btn-secondary"
                  onClick={clearFilters}
                >
                  Show all faculty
                </button>
              )}
            </div>
          ) : (
            <div className="foh-card foh-table-wrap">
              <table className="foh-table">
                <thead>
                  <tr>
                    <th scope="col">Faculty</th>
                    <th scope="col">Email</th>
                    <th scope="col">Room</th>
                    <th scope="col">Office Hours</th>
                    {showActionsColumn && <th scope="col">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {facultyRows.map((row) => {
                    const isOwnRow = effectiveIsFaculty && myProfile?.id === row.id;
                    return (
                      <tr
                        key={row.id}
                        className={!row.is_active ? 'foh-row-inactive' : ''}
                      >
                        <td data-label="Faculty">
                          <div className="foh-faculty-cell">
                            <div className="foh-avatar" aria-hidden="true">
                              {getInitials(row.name)}
                            </div>
                            <div className="foh-faculty-meta">
                              <div className="foh-faculty-name-line">
                                <span className="foh-faculty-name">{row.name}</span>
                                {row.initial && (
                                  <span className="foh-initial-pill">{row.initial}</span>
                                )}
                                {!row.is_active && (
                                  <span className="foh-status-pill foh-status-inactive">
                                    Inactive
                                  </span>
                                )}
                              </div>
                              <div className="foh-faculty-sub">
                                <span className="foh-dept-label" title={row.department_name}>
                                  {row.department_short}
                                </span>
                                {row.designation && (
                                  <span className="foh-designation"> · {row.designation}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td data-label="Email">
                          {row.email ? (
                            <a href={`mailto:${row.email}`} className="foh-email-link">
                              {row.email}
                            </a>
                          ) : (
                            <span className="foh-not-provided">Email not provided</span>
                          )}
                        </td>

                        <td data-label="Room">
                          {row.room_number ? (
                            <span className="foh-room-value">
                              <MapPin size={14} aria-hidden="true" />
                              <span>{row.room_number}</span>
                            </span>
                          ) : (
                            <span className="foh-not-provided">Room not provided.</span>
                          )}
                        </td>

                        <td data-label="Office Hours">
                          <OfficeHoursBadges
                            officeHours={row.office_hours}
                            isAvailable={row.is_available}
                          />
                        </td>

                        {showActionsColumn && (
                          <td data-label="Actions" className="foh-actions-cell">
                            <div className="foh-row-actions">
                              {effectiveIsAdmin ? (
                                <>
                                  <button
                                    type="button"
                                    className="foh-btn foh-btn-secondary foh-btn-sm"
                                    onClick={() => setModalState({ mode: 'admin-edit', data: row })}
                                    aria-label={`Edit ${row.name}`}
                                  >
                                    <Pencil size={14} aria-hidden="true" />
                                    <span>Edit</span>
                                  </button>
                                  {row.is_active ? (
                                    <button
                                      type="button"
                                      className="foh-btn foh-btn-danger-outline foh-btn-sm"
                                      onClick={() => setDeactivating(row)}
                                      aria-label={`Deactivate ${row.name}`}
                                    >
                                      <Trash2 size={14} aria-hidden="true" />
                                      <span>Deactivate</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="foh-btn foh-btn-secondary foh-btn-sm"
                                      onClick={() => handleReactivate(row)}
                                      aria-label={`Reactivate ${row.name}`}
                                    >
                                      <RotateCcw size={14} aria-hidden="true" />
                                      <span>Reactivate</span>
                                    </button>
                                  )}
                                </>
                              ) : isOwnRow ? (
                                <button
                                  type="button"
                                  className="foh-btn foh-btn-secondary foh-btn-sm"
                                  onClick={() => setModalState({ mode: 'self', data: row })}
                                  aria-label={`Edit my office hours (${row.name})`}
                                >
                                  <Pencil size={14} aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                              ) : (
                                <span className="foh-action-placeholder">—</span>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {modalState && (
          <FacultyFormModal
            mode={modalState.mode}
            initialData={modalState.data}
            departments={allAcademicDepartments.length ? allAcademicDepartments : departments}
            linkableUsers={linkableUsers}
            onClose={() => setModalState(null)}
            onSubmit={handleModalSubmit}
          />
        )}

        {deactivating && (
          <ConfirmDeactivateModal
            faculty={deactivating}
            onClose={() => setDeactivating(null)}
            onConfirm={handleDeactivateConfirm}
          />
        )}
      </div>
    </AppShell>
  );
}
