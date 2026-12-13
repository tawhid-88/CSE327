import React from 'react';
import { BUCKET_KIND_LABELS } from '../cgpaUtils';

/**
 * Small badge showing how a course relates to the student's curriculum.
 * `label` is the API's curriculum_label payload ({kind, label, counts}).
 */
export default function CurriculumChip({ label }) {
  if (!label) return null;

  if (label.counts === false) {
    return (
      <span className="cga-chip cga-chip-extra" title="This course does not count toward your degree">
        Doesn&apos;t count
      </span>
    );
  }

  const kindLabel = BUCKET_KIND_LABELS[label.kind] || label.label || 'In curriculum';
  return (
    <span
      className={`cga-chip cga-chip-${label.kind || 'other'}`}
      title={label.requirement_name || kindLabel}
    >
      {kindLabel}
    </span>
  );
}
