import { describe, expect, it } from 'vitest';
import {
  formatTime12h,
  getInitials,
  groupOfficeHoursForDisplay,
  validateOfficeHourSessions,
  validateRoomInput,
} from '../facultyHoursUtils';

describe('facultyHoursUtils', () => {
  it('formats 24-hour times to 12-hour strings', () => {
    expect(formatTime12h('11:00')).toBe('11:00 AM');
    expect(formatTime12h('13:30')).toBe('1:30 PM');
    expect(formatTime12h('00:15')).toBe('12:15 AM');
  });

  it('groups identical office hour windows across days', () => {
    const grouped = groupOfficeHoursForDisplay([
      { weekday: 2, weekday_short: 'Tue', start_time: '11:00', end_time: '13:00' },
      { weekday: 0, weekday_short: 'Sun', start_time: '11:00', end_time: '13:00' },
      { weekday: 4, weekday_short: 'Thu', start_time: '09:30', end_time: '10:30' },
    ]);
    expect(grouped).toHaveLength(2);
    expect(grouped[0].text).toBe('Sun, Tue · 11:00 AM – 1:00 PM');
    expect(grouped[1].text).toBe('Thu · 9:30 AM – 10:30 AM');
  });

  it('computes initials ignoring academic titles', () => {
    expect(getInitials('Dr. ASM Jahid Hasan')).toBe('AH');
    expect(getInitials('Dr. Nova Ahmed')).toBe('NA');
  });

  it('validates room numbers and overlapping/invalid sessions', () => {
    expect(validateRoomInput('')).toBe('');
    expect(validateRoomInput('SAC 1046A')).toBe('');
    expect(validateRoomInput('A')).not.toBe('');

    expect(validateOfficeHourSessions([])).toBe('');
    expect(
      validateOfficeHourSessions([{ weekday: 0, start_time: '14:00', end_time: '13:00' }])
    ).toMatch(/end time must be later/i);
    expect(
      validateOfficeHourSessions([
        { weekday: 1, start_time: '10:00', end_time: '12:00' },
        { weekday: 1, start_time: '11:30', end_time: '13:00' },
      ])
    ).toMatch(/Overlapping sessions/i);
  });
});
