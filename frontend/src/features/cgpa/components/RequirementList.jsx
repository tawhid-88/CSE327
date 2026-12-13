import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  BUCKET_KIND_LABELS,
  BUCKET_STATUS_LABELS,
  bucketStatus,
  formatCredits,
  STATUS_LABELS,
} from '../cgpaUtils';

function BucketBar({ completed, inProgress, required }) {
  const total = Number(required) || 0;
  const done = Number(completed) || 0;
  const moving = Number(inProgress) || 0;
  const donePercent = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  const movingPercent = total > 0 ? Math.min(100 - donePercent, (moving / total) * 100) : 0;
  return (
    <div className="cga-bucket-bar" aria-hidden="true">
      <div className="cga-bucket-bar-done" style={{ width: `${donePercent}%` }} />
      <div className="cga-bucket-bar-progress" style={{ width: `${movingPercent}%` }} />
    </div>
  );
}

function CourseRows({ courses, emptyLabel }) {
  if (!courses || courses.length === 0) {
    return <p className="cga-bucket-empty">{emptyLabel}</p>;
  }
  return (
    <ul className="cga-bucket-courses">
      {courses.map((course) => (
        <li key={`${course.id}-${course.status}`} className="cga-bucket-course">
          <span className="cga-bucket-course-code">{course.code}</span>
          <span className="cga-bucket-course-title">{course.title}</span>
          <span className="cga-bucket-course-credits">{course.credits} cr</span>
          {course.grade && <span className="cga-bucket-course-grade">{course.grade}</span>}
          <span className={`cga-bucket-pill cga-bucket-pill-${course.status}`}>
            {STATUS_LABELS[course.status] || course.status}
          </span>
          {course.counts === false && (
            <span className="cga-bucket-pill cga-bucket-pill-extra">Doesn&apos;t count</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function PendingCourses({ courses }) {
  if (!courses || courses.length === 0) return null;
  return (
    <div className="cga-bucket-unmapped">
      <p className="cga-bucket-unmapped-label">Not yet recorded</p>
      <ul className="cga-bucket-unmapped-list">
        {courses.map((course) => (
          <li key={course.id} className="cga-bucket-unmapped-item">
            <span className="cga-bucket-course-code">{course.code}</span>
            <span>{course.title}</span>
            <span className="cga-bucket-course-credits">{course.credits} cr</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * One row per curriculum requirement bucket, with a bar, status pill and a
 * collapsible list of the courses the student has recorded in that bucket,
 * followed by the curriculum courses with no record yet ("not yet recorded").
 */
export default function RequirementList({ requirements }) {
  const [expanded, setExpanded] = useState({});

  if (!Array.isArray(requirements) || requirements.length === 0) {
    return (
      <div className="cga-empty">
        <p className="cga-empty-title">No curriculum loaded</p>
        <p className="cga-empty-copy">
          This degree program has no requirement buckets yet. An admin can add them from the
          curriculum JSON file.
        </p>
      </div>
    );
  }

  return (
    <section className="cga-card" aria-labelledby="cga-requirements-title">
      <header className="cga-card-head">
        <div>
          <h2 className="cga-card-title" id="cga-requirements-title">
            Curriculum requirements
          </h2>
          <p className="cga-card-sub">
            Each bucket is a part of your degree. Open Credit is where courses outside your
            curriculum can count.
          </p>
        </div>
      </header>

      <ul className="cga-bucket-list">
        {requirements.map((bucket) => {
          const status = bucketStatus(bucket);
          const isOpen = expanded[bucket.id] ?? false;
          const required = Number(bucket.required_credits) || 0;
          const completed = Number(bucket.completed_credits) || 0;
          const inProgress = Number(bucket.in_progress_credits) || 0;
          const isOpenCredit = bucket.kind === 'open_credit';
          const pending = Array.isArray(bucket.pending_courses) ? bucket.pending_courses : [];

          return (
            <li
              key={bucket.id}
              className={`cga-bucket ${isOpenCredit ? 'cga-bucket-open' : ''}`}
            >
              <div className="cga-bucket-head">
                <div className="cga-bucket-heading">
                  <span className="cga-bucket-name">{bucket.name}</span>
                  <span className="cga-bucket-kind">
                    {BUCKET_KIND_LABELS[bucket.kind] || BUCKET_KIND_LABELS.other}
                  </span>
                </div>
                <div className="cga-bucket-figures">
                  <span className="cga-bucket-credits">
                    {formatCredits(completed)} / {formatCredits(required)} cr
                  </span>
                  {isOpenCredit && (
                    <span className="cga-bucket-used">
                      {formatCredits(completed)} of {formatCredits(required)} used
                    </span>
                  )}
                  <span className={`cga-badge cga-badge-bucket-${status}`}>
                    {BUCKET_STATUS_LABELS[status]}
                  </span>
                </div>
              </div>

              <BucketBar completed={completed} inProgress={inProgress} required={required} />

              <div className="cga-bucket-foot">
                {Number(bucket.remaining_credits) > 0 ? (
                  <span className="cga-muted">
                    {formatCredits(bucket.remaining_credits)} cr remaining
                  </span>
                ) : (
                  <span className="cga-muted">Requirement met</span>
                )}
                <button
                  type="button"
                  className="cga-link-btn"
                  onClick={() =>
                    setExpanded((current) => ({ ...current, [bucket.id]: !isOpen }))
                  }
                  aria-expanded={isOpen}
                >
                  {isOpen ? (
                    <ChevronDown size={14} aria-hidden="true" />
                  ) : (
                    <ChevronRight size={14} aria-hidden="true" />
                  )}
                  <span>
                    {isOpen ? 'Hide courses' : 'Show courses'}
                    {Array.isArray(bucket.courses) && bucket.courses.length > 0
                      ? ` (${bucket.courses.length})`
                      : ''}
                  </span>
                </button>
              </div>

              {isOpen && (
                <div className="cga-bucket-detail">
                  <CourseRows
                    courses={bucket.courses}
                    emptyLabel="No courses recorded in this bucket yet."
                  />
                  <PendingCourses courses={pending} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
