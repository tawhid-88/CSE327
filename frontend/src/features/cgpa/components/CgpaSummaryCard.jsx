import React from 'react';
import { Award, BookOpen, Target } from 'lucide-react';
import { formatCgpa, formatCredits, progressPercent } from '../cgpaUtils';

export default function CgpaSummaryCard({ summary }) {
  const cgpa = summary?.cgpa ?? null;
  const completed = summary?.credits_completed ?? 0;
  const inProgress = summary?.credits_in_progress ?? 0;
  const remaining = summary?.credits_remaining ?? 0;
  const total = summary?.total_credits_required ?? 130;
  const percent = progressPercent(completed, total);
  const programCode = summary?.program?.code || '';

  return (
    <section className="cga-card cga-summary" aria-labelledby="cga-summary-title">
      <div className="cga-summary-main">
        <div className="cga-stat cga-stat-hero">
          <span className="cga-stat-icon" aria-hidden="true">
            <Award size={20} />
          </span>
          <div>
            <p className="cga-stat-label">Current CGPA</p>
            <p className="cga-stat-value" id="cga-summary-title">
              {cgpa === null ? '—' : formatCgpa(cgpa)}
            </p>
            <p className="cga-stat-hint">
              {cgpa === null
                ? 'Add a completed course to see your CGPA.'
                : `out of ${formatCgpa(summary?.max_grade_point)}`}
            </p>
          </div>
        </div>

        <div className="cga-stat">
          <span className="cga-stat-icon" aria-hidden="true">
            <BookOpen size={18} />
          </span>
          <div>
            <p className="cga-stat-label">Credits completed</p>
            <p className="cga-stat-value">
              {formatCredits(completed)}
              <span className="cga-stat-unit"> / {formatCredits(total)}</span>
            </p>
            <p className="cga-stat-hint">
              {formatCredits(remaining)} credits remaining
              {programCode ? ` of your ${programCode} requirement` : ''}
            </p>
          </div>
        </div>

        <div className="cga-stat">
          <span className="cga-stat-icon" aria-hidden="true">
            <Target size={18} />
          </span>
          <div>
            <p className="cga-stat-label">In progress</p>
            <p className="cga-stat-value">{formatCredits(inProgress)}</p>
            <p className="cga-stat-hint">
              {formatCredits(summary?.credits_planned)} credits planned
            </p>
          </div>
        </div>
      </div>

      <div className="cga-progress-wrap">
        <div
          className="cga-progress-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label="Degree progress"
        >
          <div className="cga-progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <span className="cga-progress-label">{percent}% of the degree complete</span>
      </div>
    </section>
  );
}