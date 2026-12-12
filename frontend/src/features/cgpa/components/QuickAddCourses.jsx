import React, { useMemo, useState } from 'react';
import { CheckSquare, Search, X } from 'lucide-react';
import { BUCKET_KIND_LABELS, STATUS_LABELS, curriculumBucketFor } from '../cgpaUtils';

const STATUS_OPTIONS = ['completed', 'in_progress', 'planned'];

function chipLabel(progress, code) {
  const bucket = curriculumBucketFor(progress, code);
  if (!bucket) return null;
  if (bucket.unmatched) {
    const openBucket = (progress?.requirements || []).find((item) => item.kind === 'open_credit');
    if (openBucket && Number(openBucket.remaining_credits) > 0) return 'Open Credit';
    return "Doesn't count";
  }
  return BUCKET_KIND_LABELS[bucket.kind] || bucket.name;
}

/**
 * Bulk entry for courses a student has already taken: tick the ones that apply
 * and give each a status (and a grade when completed), instead of adding them
 * one at a time through the modal.
 */
export default function QuickAddCourses({
  courses,
  records,
  gradeScale,
  progress = null,
  onAdded,
}) {
  const [search, setSearch] = useState('');
  const [selections, setSelections] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const recordedCodes = useMemo(
    () => new Set((records || []).map((record) => String(record.course_code).toUpperCase())),
    [records]
  );

  const available = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (courses || [])
      .filter((course) => !recordedCodes.has(String(course.code).toUpperCase()))
      .filter(
        (course) =>
          !query ||
          String(course.code).toLowerCase().includes(query) ||
          String(course.title).toLowerCase().includes(query)
      )
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [courses, recordedCodes, search]);

  const selectedCodes = Object.keys(selections);
  const selectedCount = selectedCodes.length;

  function toggle(course) {
    setError('');
    setSelections((current) => {
      const next = { ...current };
      if (next[course.code]) {
        delete next[course.code];
      } else {
        next[course.code] = { status: 'completed', grade: '', term: '' };
      }
      return next;
    });
  }

  function updateSelection(code, patch) {
    setSelections((current) => ({ ...current, [code]: { ...current[code], ...patch } }));
  }

  async function handleAdd() {
    setError('');
    const payloads = [];
    for (const code of selectedCodes) {
      const choice = selections[code];
      if (choice.status === 'completed' && !choice.grade) {
        setError(`Choose a grade for ${code}.`);
        return;
      }
      payloads.push({
        course_code: code,
        status: choice.status,
        grade: choice.status === 'completed' ? choice.grade : '',
        term: choice.term.trim(),
      });
    }

    setSaving(true);
    try {
      const addedCodes = (await onAdded(payloads)) || [];
      setSelections((current) => {
        const next = { ...current };
        for (const code of addedCodes) delete next[code];
        return next;
      });
    } catch (err) {
      setError(err.message || 'Could not add the selected courses.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="cga-quickadd">
      <div className="cga-quickadd-head">
        <div>
          <h3 className="cga-quickadd-title">
            <CheckSquare size={16} aria-hidden="true" /> Add completed courses
          </h3>
          <p className="cga-card-sub">
            Tick every course you have already finished, then add them in one go. Courses you
            have recorded are hidden.
          </p>
        </div>
      </div>

      <div className="cga-search-wrap">
        <Search size={17} className="cga-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="cga-search-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by course code or title"
          aria-label="Search courses to add"
        />
        {search && (
          <button
            type="button"
            className="cga-search-clear"
            onClick={() => setSearch('')}
            aria-label="Clear course search"
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>

      {available.length === 0 ? (
        <p className="cga-quickadd-empty">
          {recordedCodes.size > 0
            ? 'Every matching course is already recorded.'
            : 'No courses match your search.'}
        </p>
      ) : (
        <ul className="cga-quickadd-list">
          {available.map((course) => {
            const choice = selections[course.code];
            const chip = chipLabel(progress, course.code);
            const inputId = `cga-quick-${course.id}`;
            return (
              <li
                key={course.id}
                className={`cga-quickadd-row ${choice ? 'cga-quickadd-row-selected' : ''}`}
              >
                <div className="cga-quickadd-main">
                  <input
                    id={inputId}
                    type="checkbox"
                    className="cga-quickadd-check"
                    checked={Boolean(choice)}
                    onChange={() => toggle(course)}
                    disabled={saving}
                  />
                  <label htmlFor={inputId} className="cga-quickadd-label">
                    <span className="cga-course-code">{course.code}</span>
                    <span className="cga-course-title">{course.title}</span>
                    <span className="cga-elig-credits">{course.credits} cr</span>
                    {chip && (
                      <span
                        className={`cga-chip ${chip === "Doesn't count" ? 'cga-chip-extra' : ''}`}
                      >
                        {chip}
                      </span>
                    )}
                  </label>
                </div>

                {choice && (
                  <div className="cga-quickadd-fields">
                    <label className="cga-quickadd-field">
                      <span className="cga-label">Status</span>
                      <select
                        className="cga-input cga-input-narrow"
                        value={choice.status}
                        onChange={(e) => {
                          const status = e.target.value;
                          updateSelection(course.code, {
                            status,
                            grade: status === 'completed' ? choice.grade : '',
                          });
                        }}
                        aria-label={`Status for ${course.code}`}
                        disabled={saving}
                      >
                        {STATUS_OPTIONS.map((value) => (
                          <option key={value} value={value}>
                            {STATUS_LABELS[value]}
                          </option>
                        ))}
                      </select>
                    </label>

                    {choice.status === 'completed' && (
                      <label className="cga-quickadd-field">
                        <span className="cga-label">Grade</span>
                        <select
                          className="cga-input cga-input-narrow"
                          value={choice.grade}
                          onChange={(e) => updateSelection(course.code, { grade: e.target.value })}
                          aria-label={`Grade for ${course.code}`}
                          disabled={saving}
                        >
                          <option value="">Grade</option>
                          {(gradeScale || []).map((entry) => (
                            <option key={entry.grade} value={entry.grade}>
                              {entry.grade} ({Number(entry.grade_point).toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    <label className="cga-quickadd-field">
                      <span className="cga-label">Term</span>
                      <input
                        className="cga-input cga-input-narrow"
                        value={choice.term}
                        onChange={(e) => updateSelection(course.code, { term: e.target.value })}
                        placeholder="Optional"
                        aria-label={`Term for ${course.code}`}
                        disabled={saving}
                      />
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p className="cga-form-error" role="alert">
          {error}
        </p>
      )}

      <div className="cga-quickadd-actions">
        <span className="cga-quickadd-count">
          {selectedCount === 0
            ? 'No courses selected'
            : `${selectedCount} ${selectedCount === 1 ? 'course' : 'courses'} selected`}
        </span>
        <button
          type="button"
          className="cga-btn cga-btn-primary cga-btn-sm"
          onClick={handleAdd}
          disabled={saving || selectedCount === 0}
        >
          {saving
            ? 'Adding…'
            : `Add ${selectedCount || ''} ${selectedCount === 1 ? 'course' : 'courses'}`.trim()}
        </button>
      </div>
    </div>
  );
}
