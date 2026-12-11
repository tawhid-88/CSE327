export const WEEKDAYS = [
  { value: 0, label: 'Sunday', short: 'Sun' },
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
];

const WEEKDAY_BY_VALUE = new Map(WEEKDAYS.map((w) => [w.value, w]));

export function getWeekdayInfo(value) {
  return WEEKDAY_BY_VALUE.get(Number(value)) || { value: 0, label: 'Sunday', short: 'Sun' };
}

export function getInitials(name) {
  const parts = String(name || '')
    .replace(/^(dr\.|prof\.|mr\.|ms\.|mrs\.)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatTime12h(hhmm) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || '').trim());
  if (!match) return String(hhmm || '');
  const hour24 = Number(match[1]);
  const minute = match[2];
  if (Number.isNaN(hour24) || hour24 < 0 || hour24 > 23) return String(hhmm || '');
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${minute} ${period}`;
}

export function groupOfficeHoursForDisplay(officeHours) {
  if (!Array.isArray(officeHours) || officeHours.length === 0) return [];

  const sorted = [...officeHours].sort((a, b) => {
    if (a.weekday !== b.weekday) return a.weekday - b.weekday;
    return String(a.start_time).localeCompare(String(b.start_time));
  });

  const groups = [];
  const byWindow = new Map();

  for (const slot of sorted) {
    const start = String(slot.start_time || '').slice(0, 5);
    const end = String(slot.end_time || '').slice(0, 5);
    const key = `${start}-${end}`;
    const dayShort = slot.weekday_short || getWeekdayInfo(slot.weekday).short;

    if (!byWindow.has(key)) {
      const entry = {
        key,
        days: [dayShort],
        start,
        end,
        label24: `${start}–${end}`,
        label12: `${formatTime12h(start)} – ${formatTime12h(end)}`,
      };
      byWindow.set(key, entry);
      groups.push(entry);
    } else {
      const existing = byWindow.get(key);
      if (!existing.days.includes(dayShort)) {
        existing.days.push(dayShort);
      }
    }
  }

  return groups.map((g) => ({
    ...g,
    text: `${g.days.join(', ')} · ${g.label12}`,
    title: `${g.days.join(', ')} (${g.label24})`,
  }));
}

export function validateOfficeHourSessions(sessions) {
  if (!Array.isArray(sessions)) return 'Office hours must be a list.';

  const byDay = new Map();
  for (let i = 0; i < sessions.length; i += 1) {
    const s = sessions[i];
    const weekday = Number(s.weekday);
    const dayInfo = getWeekdayInfo(weekday);
    const start = String(s.start_time || '').slice(0, 5);
    const end = String(s.end_time || '').slice(0, 5);

    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
      return `Session ${i + 1} (${dayInfo.label}): please enter valid start and end times.`;
    }
    if (end <= start) {
      return `${dayInfo.label}: end time must be later than start time.`;
    }

    const dayList = byDay.get(weekday) || [];
    for (const prev of dayList) {
      if (start === prev.start && end === prev.end) {
        return `Duplicate session on ${dayInfo.label} (${formatTime12h(start)} – ${formatTime12h(end)}).`;
      }
      if (start < prev.end && prev.start < end) {
        return `Overlapping sessions on ${dayInfo.label}.`;
      }
    }
    dayList.push({ start, end });
    byDay.set(weekday, dayList);
  }
  return '';
}

export function validateRoomInput(room) {
  const trimmed = String(room || '').trim();
  if (!trimmed) return '';
  if (trimmed.length < 2 || trimmed.length > 50) {
    return 'Room number must be between 2 and 50 characters.';
  }
  if (!/^[A-Za-z0-9\s\-./#,()]+$/.test(trimmed)) {
    return 'Room number contains unsupported characters.';
  }
  return '';
}
