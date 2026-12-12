import React, { useState } from 'react';
import { FlaskConical, Plus, TriangleAlert, X } from 'lucide-react';
import { simulateTerm } from '../cgpaApi';
import {
  formatCgpa,
  formatCredits,
  formatSimulationDelta,
} from '../cgpaUtils';
import CurriculumChip from './CurriculumChip';

const EMPTY_ROW = { code: '', grade: '' };

/**
 * Non-destructive what-if: pick a set of courses (optionally with expected
 * grades) and see the resulting CGPA, degree percentage and Open Credit usage
 * before anything is recorded. Nothing is written to the server.
 */
export default function WhatIfSimulator({ gradeScale = [], courses = [] }) {
  const [rows, setRows] = useState([{ ...EMPTY_ROW }]);
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const grades = Array.isArray(gradeScale) ? gradeScale : [];

  function updateRow(index, patch) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addRow() {
    setRows((current) => [...current, { ...EMPTY_ROW }]);
  }

  function removeRow(index) {
    setRows((current) =>
      current.length === 1 ? [{ ...EMPTY_ROW }] : current.filter((_, i) => i !== index)
    );
  }

  async function handleRun(e) {
    e.preventDefault();
    const payload = rows
      .map((row) => ({ course_code: row.code.trim().toUpperCase(), grade: row.grade || undefined }))
      .filter((row) => row.course_code);
    if (payload.length === 0) {
      setError('Add at least one course code to simulate.');
      return;
    }
    setRunning(true);
    setError('');
    try {
      const data = await simulateTerm({ courses: payload });
      setResult(data);
    } catch (err) {
      setError(err.message || 'Could not run the simulation.');
      setResult(null);
    } finally {
      setRunning(false);
    }
  }

  const delta = formatSimulationDelta(result);
  const skipped = Array.isArray(result?.skipped) ? result.skipped : [];

  return (
    <section className="cga-card cga-whatif" aria-labelledby="cga-whatif-title">
      <header className="cga-card-head">
        <div>
          <h2 className="cga-card-title" id="cga-whatif-title">
            <FlaskConical size={18} aria-hidden="true" /> What-if simulation
          </h2>
          <p className="cga-card-sub">
            Try a set of courses and grades without saving anything. See how they move your CGPA
            and degree progress first.
          </p>
        </div>
      </header>

      <form onSubmit={handleRun}>
        <div className="cga-whatif-rows">
          {rows.map((row, index) => (
            <div className="cga-whatif-row" key={index}>
              <input
                className="cga-input"
                list="cga-whatif-course-options"
                value={row.code}
                onChange={(e) => updateRow(index, { code: e.target.value })}
                placeholder="Course code"
                aria-label={`Course ${index + 1}`}
                autoComplete="off"
                disabled={running}
              />
              <select
                className="cga-input"
                value={row.grade}
                onChange={(e) => updateRow(index, { grade: e.target.value })}
                aria-label={`Expected grade for course ${index + 1}`}
                disabled={running}
              >
                <option value="">No grade (in progress)</option>
                {grades.map((entry) => (
                  <option key={entry.grade} value={entry.grade}>
                    {entry.grade} ({Number(entry.grade_point).toFixed(2)})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="cga-plan-remove"
                onClick={() => removeRow(index)}
                aria-label={`Remove simulated course ${index + 1}`}
                disabled={running}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>

        <datalist id="cga-whatif-course-options">
          {courses.map((course) => (
            <option key={course.id} value={course.code}>
              {course.title}
            </option>
          ))}
        </datalist>

        <div className="cga-whatif-actions">
          <button
            type="button"
            className="cga-btn cga-btn-secondary cga-btn-sm"
            onClick={addRow}
            disabled={running}
          >
            <Plus size={14} aria-hidden="true" /> Add course
          </button>
          <button type="submit" className="cga-btn cga-btn-primary" disabled={running}>
            {running ? 'Simulating…' : 'Simulate'}
          </button>
        </div>
      </form>

      {error && (
        <div className="cga-form-error" role="alert">
          {error}
        </div>
      )}

      {result && (
        <div className="cga-whatif-result" role="status">
          <div className="cga-whatif-stats">
            <div className="cga-whatif-stat">
              <span className="cga-degree-label">CGPA</span>
              <span className="cga-whatif-value">
                {formatCgpa(result.cgpa_before)} → {formatCgpa(result.cgpa_after)}
              </span>
            </div>
            <div className="cga-whatif-stat">
              <span className="cga-degree-label">Degree</span>
              <span className="cga-whatif-value">
                {result.percent_before}% → {result.percent_after}%
              </span>
            </div>
            <div className="cga-whatif-stat">
              <span className="cga-degree-label">Credits left</span>
              <span className="cga-whatif-value">
                {formatCredits(result.credits_remaining_after)}
              </span>
            </div>
          </div>

          {delta && <p className="cga-whatif-delta">{delta}</p>}

          {Number(result.extra_credits_added) > 0 && (
            <p className="cga-extra-warning">
              <TriangleAlert size={15} aria-hidden="true" />
              <span>
                {formatCredits(result.extra_credits_added)} of these credits fall outside your
                curriculum and will not count toward graduation.
              </span>
            </p>
          )}

          {skipped.length > 0 && (
            <p className="cga-muted">
              Skipped {skipped.join(', ')} — already completed.
            </p>
          )}

          <ul className="cga-whatif-courses">
            {(result.courses || []).map((course) => (
              <li key={course.code} className="cga-whatif-course">
                <span className="cga-plan-course-code">{course.code}</span>
                <span className="cga-plan-course-title">{course.title}</span>
                <CurriculumChip label={course.curriculum_label} />
                <span className="cga-plan-course-credits">{formatCredits(course.credits)} cr</span>
                {course.grade && <span className="cga-bucket-course-grade">{course.grade}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
