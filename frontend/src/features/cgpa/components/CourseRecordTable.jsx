import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { formatCgpa, STATUS_LABELS } from '../cgpaUtils';

export default function CourseRecordTable({
  records,
  busyId,
  onEdit,
  onDelete,
  emptyTitle = 'No courses added yet',
  emptyCopy = 'Add the courses you have completed or are taking to build your CGPA and unlock the course guide.',
  emptyAction = null,
}) {
  if (!records || records.length === 0) {
    return (
      <div className="cga-empty">
        <p className="cga-empty-title">{emptyTitle}</p>
        <p className="cga-empty-copy">{emptyCopy}</p>
        {emptyAction}
      </div>
    );
  }

  return (
    <div className="cga-table-wrap">
      <table className="cga-table">
        <thead>
          <tr>
            <th scope="col">Course</th>
            <th scope="col">Credits</th>
            <th scope="col">Status</th>
            <th scope="col">Grade</th>
            <th scope="col">Term</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => {
            const busy = busyId === record.id;
            return (
              <tr key={record.id}>
                <td data-label="Course">
                  <div className="cga-course-cell">
                    <span className="cga-course-code">{record.course_code}</span>
                    <span className="cga-course-title">{record.course_title}</span>
                  </div>
                </td>
                <td data-label="Credits">{record.credits}</td>
                <td data-label="Status">
                  <span className={`cga-status cga-status-${record.status}`}>
                    {STATUS_LABELS[record.status] || record.status_label || record.status}
                  </span>
                </td>
                <td data-label="Grade">
                  {record.grade ? (
                    <span className="cga-grade">
                      {record.grade}
                      {record.grade_point !== null && record.grade_point !== undefined && (
                        <span className="cga-grade-point">({formatCgpa(record.grade_point)})</span>
                      )}
                    </span>
                  ) : (
                    <span className="cga-muted">—</span>
                  )}
                </td>
                <td data-label="Term">
                  {record.term ? record.term : <span className="cga-muted">—</span>}
                </td>
                <td data-label="Actions">
                  <div className="cga-row-actions">
                    <button
                      type="button"
                      className="cga-icon-btn"
                      onClick={() => onEdit(record)}
                      disabled={busy}
                      aria-label={`Edit ${record.course_code}`}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="cga-icon-btn cga-icon-btn-danger"
                      onClick={() => onDelete(record)}
                      disabled={busy}
                      aria-label={`Remove ${record.course_code}`}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}