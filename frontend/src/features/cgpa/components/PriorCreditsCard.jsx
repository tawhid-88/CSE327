import React, { useEffect, useState } from 'react';
import { Calculator, Pencil, Trash2 } from 'lucide-react';
import { formatCgpa, formatCredits } from '../cgpaUtils';

/**
 * Entry point for a student's existing transcript. They can either record each
 * course on the My Courses tab, or — if that is too much — enter just the total
 * completed credits and their CGPA. The two modes are exclusive.
 */
export default function PriorCreditsCard({ baseline, mode, onSaved, onCleared }) {
  const [editing, setEditing] = useState(!baseline?.credits_completed);
  const [credits, setCredits] = useState(baseline?.credits_completed ?? '');
  const [cgpa, setCgpa] = useState(baseline?.cgpa ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (baseline?.credits_completed) {
      setCredits(baseline.credits_completed);
      setCgpa(baseline.cgpa ?? '');
      setEditing(false);
    }
  }, [baseline?.credits_completed, baseline?.cgpa]);

  const hasBaseline = Boolean(baseline?.credits_completed);
  const detailed = mode === 'detailed';

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    const parsedCredits = Number(credits);
    if (!Number.isFinite(parsedCredits) || parsedCredits < 0) {
      setError('Enter the number of credits you have already completed.');
      return;
    }
    if (parsedCredits > 0 && String(cgpa).trim() === '') {
      setError('Enter the CGPA that goes with those credits.');
      return;
    }
    const parsedCgpa = Number(cgpa);
    if (parsedCredits > 0 && (Number.isNaN(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 4)) {
      setError('CGPA must be between 0.00 and 4.00.');
      return;
    }
    setBusy(true);
    try {
      await onSaved({ creditsCompleted: parsedCredits, cgpa: parsedCredits > 0 ? parsedCgpa : '' });
      setEditing(false);
    } catch (err) {
      setError(err.message || 'Could not save your prior credits.');
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    setBusy(true);
    setError('');
    try {
      await onCleared();
      setCredits('');
      setCgpa('');
      setEditing(true);
    } catch (err) {
      setError(err.message || 'Could not clear your prior credits.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cga-card cga-baseline" aria-labelledby="cga-baseline-title">
      <header className="cga-card-head">
        <div>
          <h2 className="cga-card-title" id="cga-baseline-title">
            <Calculator size={18} aria-hidden="true" /> Already completed courses?
          </h2>
          <p className="cga-card-sub">
            Record them one by one on <strong>My Courses</strong> for a full curriculum
            breakdown, or enter just your totals here — faster, but requirements stay unmapped.
          </p>
        </div>
      </header>

      {hasBaseline && !editing ? (
        <div className="cga-baseline-summary">
          <div>
            <p className="cga-baseline-figure">
              {formatCredits(baseline.credits_completed)} credits
              <span className="cga-baseline-at"> @ CGPA {formatCgpa(baseline.cgpa)}</span>
            </p>
            <p className="cga-muted">
              Entered as totals. Requirement buckets fill in once you record individual
              courses.
            </p>
          </div>
          <div className="cga-row-actions">
            <button
              type="button"
              className="cga-btn cga-btn-secondary cga-btn-sm"
              onClick={() => setEditing(true)}
              disabled={busy}
            >
              <Pencil size={14} aria-hidden="true" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              className="cga-btn cga-btn-secondary cga-btn-sm"
              onClick={handleClear}
              disabled={busy}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Clear</span>
            </button>
          </div>
        </div>
      ) : (
        <form className="cga-baseline-form" onSubmit={handleSubmit}>
          <div className="cga-baseline-fields">
            <label className="cga-field">
              <span className="cga-label">Credits completed</span>
              <input
                type="number"
                className="cga-input cga-input-narrow"
                min="0"
                max="300"
                step="1"
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                placeholder="60"
              />
            </label>
            <label className="cga-field">
              <span className="cga-label">CGPA</span>
              <input
                type="number"
                className="cga-input cga-input-narrow"
                min="0"
                max="4"
                step="0.01"
                value={cgpa}
                onChange={(e) => setCgpa(e.target.value)}
                placeholder="3.50"
              />
            </label>
          </div>
          {error && (
            <p className="cga-form-error" role="alert">
              {error}
            </p>
          )}
          {detailed && (
            <p className="cga-modal-hint-warn">
              Switching to totals hides your per-course curriculum breakdown. Your recorded
              courses are kept and come back if you clear these totals.
            </p>
          )}
          <div className="cga-baseline-actions">
            <button type="submit" className="cga-btn cga-btn-primary cga-btn-sm" disabled={busy}>
              {busy ? 'Saving…' : 'Save totals'}
            </button>
            {hasBaseline && (
              <button
                type="button"
                className="cga-btn cga-btn-secondary cga-btn-sm"
                onClick={() => setEditing(false)}
                disabled={busy}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
