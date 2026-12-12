import React from 'react';
import { Clock } from 'lucide-react';
import { groupOfficeHoursForDisplay } from '../facultyHoursUtils';

export default function OfficeHoursBadges({ officeHours, isAvailable = true }) {
  const groups = groupOfficeHoursForDisplay(officeHours);

  return (
    <div className="foh-hours-cell">
      {!isAvailable && (
        <span className="foh-status-pill foh-status-unavailable">
          Currently unavailable
        </span>
      )}
      {groups.length > 0 ? (
        <div className="foh-hours-badges">
          {groups.map((item) => (
            <span
              key={item.key}
              className={`foh-hour-badge ${!isAvailable ? 'foh-hour-badge-muted' : ''}`}
              title={item.title}
            >
              <Clock size={12} aria-hidden="true" />
              <span>{item.text}</span>
            </span>
          ))}
        </div>
      ) : (
        <span className="foh-not-provided">Office hours not provided.</span>
      )}
    </div>
  );
}
