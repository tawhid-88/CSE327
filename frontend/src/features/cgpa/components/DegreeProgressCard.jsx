import React from 'react';
import { GraduationCap, TriangleAlert } from 'lucide-react';
import { formatCredits, formatExtraCredits, programLabel } from '../cgpaUtils';

/**
 * Overall progress through the declared curriculum: counted credits against the
 * graduation requirement, plus in-progress and non-counting credits.
 */
export default function DegreeProgressCard({ progress }) {
  if (!progress?.program) return null;

  const required = Number(progress.total_credits_required) || 0;
  const counted = Number(progress.credits_counted) || 0;
  const inProgress = Number(progress.credits_in_progress) || 0;
  const planned = Number(progress.credits_planned) || 0;
  const remaining = Number(progress.credits_remaining) || 0;
  const percent = Math.max(0, Math.min(100, Number(progress.percent) || 0));
  const warning = formatExtraCredits(progress);

  return (
    <section className="cga-card cga-degree" aria-labelledby="cga-degree-title">
      <header className="cga-card-head">
        <div>
          <h2 className="cga-card-title" id="cga-degree-title">
            <GraduationCap size={18} aria-hidden="true" /> {programLabel(progress.program)}
          </h2>
          <p className="cga-card-sub">
            {counted >= required
              ? 'All graduation credits are accounted for.'
              : `${formatCredits(remaining)} credits left to reach ${formatCredits(required)}.`}
          </p>
        </div>
      </header>

      <div className="cga-degree-stats">
        <div className="cga-degree-stat">
          <span className="cga-degree-label">Counted</span>
          <span className="cga-degree-value">
            {formatCredits(counted)}
            <span className="cga-degree-unit"> / {formatCredits(required)} cr</span>
          </span>
        </div>
        <div className="cga-degree-stat">
          <span className="cga-degree-label">In progress</span>
          <span className="cga-degree-value">{formatCredits(inProgress)}</span>
        </div>
        <div className="cga-degree-stat">
          <span className="cga-degree-label">Planned</span>
          <span className="cga-degree-value">{formatCredits(planned)}</span>
        </div>
        {Number(progress.extra_credits) > 0 && (
          <div className="cga-degree-stat">
            <span className="cga-degree-label">Not counted</span>
            <span className="cga-degree-value">{formatCredits(progress.extra_credits)}</span>
          </div>
        )}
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
        <span className="cga-progress-label">{percent}% of your degree complete</span>
      </div>

      {warning && (
        <p className="cga-extra-warning" role="status">
          <TriangleAlert size={16} aria-hidden="true" />
          <span>{warning}</span>
        </p>
      )}
    </section>
  );
}
