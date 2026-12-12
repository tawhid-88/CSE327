import React from 'react';
import { Lock, CheckCircle2, BookOpen } from 'lucide-react';
import { ELIGIBILITY_LABELS, formatMissingPrerequisites } from '../cgpaUtils';
import CurriculumChip from './CurriculumChip';

const ICONS = {
  available: CheckCircle2,
  enrolled: BookOpen,
  needs_prerequisite: Lock,
};

export default function EligibilityList({ rows, onSelect }) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return (
      <div className="cga-empty">
        <p className="cga-empty-title">Nothing to plan yet</p>
        <p className="cga-empty-copy">
          Add your completed courses and the courses you can take next will appear here.
        </p>
      </div>
    );
  }

  return (
    <ul className="cga-eligibility-list">
      {rows.map((row) => {
        const Icon = ICONS[row.eligibility] || Lock;
        const missing = formatMissingPrerequisites(row.missing_prerequisites);
        return (
          <li key={row.id} className={`cga-eligibility-row cga-elig-${row.eligibility}`}>
            <div className="cga-elig-main">
              <span className="cga-elig-icon" aria-hidden="true">
                <Icon size={16} />
              </span>
              <div className="cga-elig-copy">
                <div className="cga-elig-title-line">
                  <span className="cga-elig-code">{row.code}</span>
                  <span className="cga-elig-title">{row.title}</span>
                </div>
                {missing && (
                  <p className="cga-elig-missing">
                    Needs {missing} first
                  </p>
                )}
              </div>
            </div>

            <div className="cga-elig-meta">
              <CurriculumChip label={row.curriculum_label} />
              <span className="cga-elig-credits">{row.credits} cr</span>
              <span className={`cga-badge cga-badge-${row.eligibility}`}>
                {ELIGIBILITY_LABELS[row.eligibility] || row.eligibility}
              </span>
              {onSelect && (
                <button
                  type="button"
                  className="cga-link-btn"
                  onClick={() => onSelect(row)}
                  aria-label={`View prerequisite chain for ${row.code}`}
                >
                  Details
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}