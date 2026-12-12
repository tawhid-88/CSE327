import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { STATUS_LABELS, TERM_OPTIONS, curriculumBucketFor } from '../cgpaUtils';

const STATUS_OPTIONS = ['completed', 'in_progress', 'planned'];

export default function CourseRecordModal({
  initialRecord,
  courses,
  gradeScale,
  curriculum = null,
  onClose,
  onSubmit,
}) {
  const isEdit = Boolean(initialRecord);
  const [courseCode, setCourseCode] = useState(initialRecord?.course_code || '');
  const [status, setStatus] = useState(initialRecord?.status || 'completed');
  const [grade, setGrade] = useState(initialRecord?.grade || '');
  const [term, setTerm] = useState(initialRecord?.term || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmExtra, setConfirmExtra] = useState(false);

  const bucket = curriculumBucketFor(curriculum, courseCode);
  const openCreditBucket =
    bucket?.unmatched &&
    (curriculum?.requirements || []).find((item) => item.kind === 'open_credit');
  const openCreditHasRoom =
    openCreditBucket && Number(openCreditBucket.remaining_credits) > 0;
  // The course is outside the curriculum and Open Credit cannot absorb it, so
  // these credits will not count toward graduation.
  const willNotCount = Boolean(bucket?.unmatched && !openCreditHasRoom);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const passingGrades = Array.isArray(gradeScale) ? gradeScale : [];

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!courseCode.trim()) {
      setError('Choose a course.');
      return;
    }
    if (status === 'completed' && !grade) {
      setError('A completed course needs a grade.');
      return;
    }
    // A course outside the curriculum with no Open Credit capacity left is a
    // real loss of effort; make the student confirm the first time only.
    if (willNotCount && !confirmExtra) {
      setConfirmExtra(true);
      return;
    }

    setSaving(true);
    try {
      await onSubmit({
        course_code: courseCode.trim().toUpperCase(),
        status,
        grade: status === 'completed' ? grade : '',
        term: term.trim(),
      });
    } catch (err) {
      setError(err.message || 'Could not save this course.');
      setSaving(false);
    }
  }

  return (
    <div
      className="cga-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="cga-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cga-record-title"
      >
        <div className="cga-modal-head">
          <h2 id="cga-record-title">{isEdit ? 'Edit Course Record' : 'Add a Course'}</h2>
          <button
            type="button"
            className="cga-modal-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form className="cga-modal-body" onSubmit={handleSubmit}>
          <div className="cga-field">
            <label className="cga-label" htmlFor="cga-record-course">
              Course
            </label>
            <input
              id="cga-record-course"
              className="cga-input"
              list="cga-course-options"
              value={courseCode}
              onChange={(e) => {
                setCourseCode(e.target.value);
                setConfirmExtra(false);
              }}
              placeholder="e.g. CSE115"
              autoComplete="off"
              disabled={saving}
            />
            <datalist id="cga-course-options">
              {(courses || []).map((course) => (
                <option key={course.id} value={course.code}>
                  {course.title}
                </option>
              ))}
            </datalist>

            {bucket && (
              <p className={`cga-modal-hint ${willNotCount ? 'cga-modal-hint-warn' : ''}`}>
                {bucket.unmatched
                  ? openCreditHasRoom
                    ? `Not in your curriculum — counts as ${openCreditBucket.name} (${
                        openCreditBucket.remaining_credits
                      } cr still free).`
                    : 'Not in your curriculum, and your Open Credit is full — this will not count toward graduation.'
                  : `Counts toward ${bucket.name}.`}
              </p>
            )}
            {confirmExtra && (
              <div className="cga-modal-confirm" role="alert">
                <strong>These credits will not count toward your degree.</strong>
                <span>
                  Add {courseCode.trim().toUpperCase() || 'this course'} anyway? It stays on your
                  record and still affects your CGPA.
                </span>
              </div>
            )}
          </div>

          <div className="cga-field">
            <label className="cga-label" htmlFor="cga-record-status">
              Status
            </label>
            <select
              id="cga-record-status"
              className="cga-input"
              value={status}
              onChange={(e) => {
                const next = e.target.value;
                setStatus(next);
                if (next !== 'completed') setGrade('');
              }}
              disabled={saving}
            >
              {STATUS_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          {status === 'completed' && (
            <div className="cga-field">
              <label className="cga-label" htmlFor="cga-record-grade">
                Grade
              </label>
              <select
                id="cga-record-grade"
                className="cga-input"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                disabled={saving}
              >
                <option value="">Select a grade</option>
                {passingGrades.map((entry) => (
                  <option key={entry.grade} value={entry.grade}>
                    {entry.grade} ({Number(entry.grade_point).toFixed(2)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="cga-field">
            <label className="cga-label" htmlFor="cga-record-term">
              Term <span className="cga-label-hint">(optional)</span>
            </label>
            <input
              id="cga-record-term"
              className="cga-input"
              list="cga-term-options"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="e.g. Spring 2026"
              autoComplete="off"
              disabled={saving}
            />
            <datalist id="cga-term-options">
              {TERM_OPTIONS.map((option) => (
                <option key={option} value={option} />
              ))}
            </datalist>
          </div>

          {error && (
            <div className="cga-form-error" role="alert">
              {error}
            </div>
          )}

          <div className="cga-modal-foot">
            <button
              type="button"
              className="cga-btn cga-btn-secondary"
              onClick={confirmExtra ? () => setConfirmExtra(false) : onClose}
              disabled={saving}
            >
              {confirmExtra ? 'Choose another course' : 'Cancel'}
            </button>
            <button
              type="submit"
              className={`cga-btn ${
                confirmExtra ? 'cga-btn-danger' : 'cga-btn-primary'
              }`}
              disabled={saving}
            >
              {saving ? 'Saving…' : confirmExtra ? 'Add anyway' : isEdit ? 'Save changes' : 'Add course'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}