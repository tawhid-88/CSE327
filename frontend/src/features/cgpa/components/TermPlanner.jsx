import React, { useState } from 'react';
import { CalendarDays, Plus, TriangleAlert, X } from 'lucide-react';
import { deletePlanEntry, movePlanEntry, savePlanEntry } from '../cgpaApi';
import {
  PLANNED_TERM_LIMIT,
  TERM_OPTIONS,
  formatCredits,
  planTermLabel,
  termCredits,
} from '../cgpaUtils';

/**
 * Term-by-term planner: place courses in future terms, see the credit load per
 * term against the usual limit, and get a warning when the ordering does not
 * satisfy a prerequisite. All state lives on the server; every action returns
 * the recomputed plan so the numbers here are always authoritative.
 */
export default function TermPlanner({ plan, courses = [], onChanged, onError }) {
  const [courseCode, setCourseCode] = useState('');
  const [term, setTerm] = useState('');
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  const terms = Array.isArray(plan?.terms) ? plan.terms : [];
  const warnings = Array.isArray(plan?.warnings) ? plan.warnings : [];
  const limit = Number(plan?.credit_limit) || PLANNED_TERM_LIMIT;

  async function handleAdd(e) {
    e.preventDefault();
    setError('');
    const code = courseCode.trim().toUpperCase();
    if (!code) {
      setError('Choose a course to plan.');
      return;
    }
    if (!term.trim()) {
      setError('Choose a term.');
      return;
    }
    setSaving(true);
    try {
      const data = await savePlanEntry({ courseCode: code, term: term.trim() });
      setCourseCode('');
      onChanged?.(data);
    } catch (err) {
      setError(err.message || 'Could not add this course to the plan.');
      onError?.(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleMove(course, nextTerm) {
    if (!nextTerm || nextTerm === course.term) return;
    setError('');
    setBusy(course.code);
    try {
      const data = await movePlanEntry({ courseCode: course.code, term: nextTerm });
      onChanged?.(data);
    } catch (err) {
      setError(err.message || 'Could not move this course.');
    } finally {
      setBusy(null);
    }
  }

  async function handleRemove(course) {
    setError('');
    setBusy(course.code);
    try {
      const data = await deletePlanEntry({ courseCode: course.code });
      onChanged?.(data);
    } catch (err) {
      setError(err.message || 'Could not remove this course.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="cga-card cga-plan" aria-labelledby="cga-plan-title">
      <header className="cga-card-head">
        <div>
          <h2 className="cga-card-title" id="cga-plan-title">
            <CalendarDays size={18} aria-hidden="true" /> Term planner
          </h2>
          <p className="cga-card-sub">
            Map your remaining courses onto future terms. A prerequisite counts when it is
            completed, in progress, or scheduled in an earlier term. Each term usually holds up to{' '}
            {limit} credits.
          </p>
        </div>
      </header>

      <form className="cga-plan-add" onSubmit={handleAdd}>
        <div className="cga-field cga-plan-add-course">
          <label className="cga-label" htmlFor="cga-plan-course">
            Course
          </label>
          <input
            id="cga-plan-course"
            className="cga-input"
            list="cga-plan-course-options"
            value={courseCode}
            onChange={(e) => setCourseCode(e.target.value)}
            placeholder="e.g. CSE225"
            autoComplete="off"
            disabled={saving}
          />
          <datalist id="cga-plan-course-options">
            {courses.map((course) => (
              <option key={course.id} value={course.code}>
                {course.title}
              </option>
            ))}
          </datalist>
        </div>
        <div className="cga-field cga-plan-add-term">
          <label className="cga-label" htmlFor="cga-plan-term">
            Term
          </label>
          <input
            id="cga-plan-term"
            className="cga-input"
            list="cga-plan-term-options"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="e.g. Spring 2026"
            autoComplete="off"
            disabled={saving}
          />
          <datalist id="cga-plan-term-options">
            {TERM_OPTIONS.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        </div>
        <button type="submit" className="cga-btn cga-btn-primary" disabled={saving}>
          <Plus size={15} aria-hidden="true" /> {saving ? 'Adding…' : 'Add to plan'}
        </button>
      </form>

      {error && (
        <div className="cga-form-error" role="alert">
          {error}
        </div>
      )}

      {warnings.length > 0 && (
        <ul className="cga-plan-warnings" role="status">
          {warnings.map((warning) => (
            <li key={warning}>
              <TriangleAlert size={15} aria-hidden="true" />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
      )}

      {terms.length === 0 ? (
        <div className="cga-empty">
          <p className="cga-empty-title">Nothing planned yet</p>
          <p className="cga-empty-copy">
            Add a course above and assign it to a term. The planner will flag any prerequisite
            that would not be met by then.
          </p>
        </div>
      ) : (
        <div className="cga-plan-terms">
          {terms.map((group) => (
            <article
              key={group.term || 'unassigned'}
              className={`cga-plan-term ${group.over_limit ? 'cga-plan-term-over' : ''}`}
            >
              <header className="cga-plan-term-head">
                <h3 className="cga-plan-term-title">{planTermLabel(group)}</h3>
                <span
                  className={`cga-plan-term-credits ${
                    group.over_limit ? 'cga-plan-term-credits-over' : ''
                  }`}
                >
                  {formatCredits(termCredits(group))} / {limit} cr
                </span>
              </header>

              <ul className="cga-plan-courses">
                {group.courses.map((course) => {
                  const label = course.curriculum_label;
                  const missing = course.missing_prerequisites || [];
                  return (
                    <li key={course.id} className="cga-plan-course">
                      <div className="cga-plan-course-main">
                        <span className="cga-plan-course-code">{course.code}</span>
                        <span className="cga-plan-course-title">{course.title}</span>
                        <span className="cga-plan-course-credits">
                          {formatCredits(course.credits)} cr
                        </span>
                        {label && (
                          <span
                            className={`cga-chip ${
                              label.counts === false ? 'cga-chip-extra' : `cga-chip-${label.kind || 'other'}`
                            }`}
                            title={label.requirement_name || label.label}
                          >
                            {label.counts === false ? "Doesn't count" : label.label}
                          </span>
                        )}
                      </div>

                      {missing.length > 0 && (
                        <p className="cga-plan-missing">
                          <TriangleAlert size={13} aria-hidden="true" />
                          <span>
                            Needs {missing.join(', ')} in an earlier term or already completed.
                          </span>
                        </p>
                      )}

                      <div className="cga-plan-course-actions">
                        <select
                          className="cga-input cga-plan-move"
                          aria-label={`Move ${course.code} to another term`}
                          value={course.term}
                          onChange={(e) => handleMove(course, e.target.value)}
                          disabled={busy === course.code}
                        >
                          {(TERM_OPTIONS.includes(course.term)
                            ? TERM_OPTIONS
                            : [...TERM_OPTIONS, course.term]
                          ).map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="cga-plan-remove"
                          onClick={() => handleRemove(course)}
                          disabled={busy === course.code}
                          aria-label={`Remove ${course.code} from the plan`}
                        >
                          <X size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
