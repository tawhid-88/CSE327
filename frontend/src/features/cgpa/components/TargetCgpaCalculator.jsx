import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, TrendingUp } from 'lucide-react';
import { fetchTargetGpa } from '../cgpaApi';
import { computeTargetGpa, DIFFICULTY_LABELS, formatCgpa, round2 } from '../cgpaUtils';

export default function TargetCgpaCalculator({ summary, onError }) {
  const [target, setTarget] = useState(3.5);
  const [totalCredits, setTotalCredits] = useState(
    String(summary?.total_credits_required ?? 130)
  );
  const [serverResult, setServerResult] = useState(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (summary?.total_credits_required) {
      setTotalCredits(String(summary.total_credits_required));
    }
  }, [summary?.total_credits_required]);

  const currentCgpa = summary?.cgpa ?? 0;
  const creditsCompleted = summary?.credits_completed ?? 0;
  const maxGradePoint = Number(summary?.max_grade_point) || 4;

  // Instant local estimate so the slider feels responsive.
  const localResult = useMemo(
    () =>
      computeTargetGpa({
        currentCgpa,
        creditsCompleted,
        totalCredits,
        targetCgpa: target,
        maxGradePoint,
      }),
    [currentCgpa, creditsCompleted, totalCredits, target, maxGradePoint]
  );

  // The server result is authoritative; refetch after the inputs settle.
  useEffect(() => {
    const numericTotal = Number(totalCredits);
    if (!Number.isFinite(numericTotal) || numericTotal <= 0) {
      setServerResult(null);
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setChecking(true);
      fetchTargetGpa({
        target,
        totalCredits: numericTotal,
        signal: controller.signal,
      })
        .then((data) => {
          setServerResult(data);
          setChecking(false);
        })
        .catch((err) => {
          if (err?.name === 'AbortError') return;
          setChecking(false);
          if (onError) onError(err.message || 'Could not calculate the target GPA.');
        });
    }, 260);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [target, totalCredits, onError]);

  const result = serverResult || localResult;
  const difficulty = result?.difficulty || 'invalid';
  const required = result?.required_gpa;
  const possible = result?.possible;

  return (
    <section className="cga-card cga-calc" aria-labelledby="cga-calc-title">
      <header className="cga-card-head">
        <div>
          <h2 className="cga-card-title" id="cga-calc-title">
            Target CGPA Calculator
          </h2>
          <p className="cga-card-sub">
            See the average GPA you need over your remaining credits.
          </p>
        </div>
        {checking && (
          <span className="cga-calc-checking" role="status">
            <Loader2 size={14} className="cga-spin" aria-hidden="true" />
            <span>Checking</span>
          </span>
        )}
      </header>

      <div className="cga-calc-grid">
        <div className="cga-field">
          <label className="cga-label" htmlFor="cga-target-input">
            Target CGPA
          </label>
          <div className="cga-target-row">
            <input
              id="cga-target-input"
              type="range"
              min="0"
              max={maxGradePoint}
              step="0.05"
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
              className="cga-range"
              aria-label="Target CGPA"
            />
            <input
              type="number"
              className="cga-input cga-input-narrow"
              min="0"
              max={maxGradePoint}
              step="0.01"
              value={target}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isNaN(next)) return;
                setTarget(Math.max(0, Math.min(maxGradePoint, next)));
              }}
              aria-label="Target CGPA value"
            />
          </div>
        </div>

        <div className="cga-field">
          <label className="cga-label" htmlFor="cga-total-credits">
            Total credits required
          </label>
          <input
            id="cga-total-credits"
            type="number"
            className="cga-input"
            min="1"
            step="1"
            value={totalCredits}
            onChange={(e) => setTotalCredits(e.target.value)}
          />
        </div>
      </div>

      <div
        className={`cga-result cga-result-${possible ? difficulty : 'impossible'}`}
        role="status"
        aria-live="polite"
      >
        <div className="cga-result-value-wrap">
          <span className="cga-result-icon" aria-hidden="true">
            <TrendingUp size={20} />
          </span>
          <div>
            <p className="cga-result-label">Average GPA needed</p>
            <p className="cga-result-value">
              {required === null || required === undefined ? '—' : formatCgpa(required)}
            </p>
          </div>
        </div>

        <div className="cga-result-copy">
          <span className="cga-difficulty-badge">
            {DIFFICULTY_LABELS[difficulty] || difficulty}
          </span>
          <p className="cga-result-message">{result?.message}</p>
          {required !== null && required !== undefined && (
            <p className="cga-result-hint">
              Based on a current CGPA of {formatCgpa(currentCgpa)} with{' '}
              {round2(creditsCompleted)} credits completed.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}