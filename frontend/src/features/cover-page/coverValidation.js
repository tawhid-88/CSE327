const STORAGE_KEY = 'campusconnect_cover_page_prefs';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function loadSavedCoverPrefs() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveCoverPrefs({ studentName, studentId, department }) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        studentName: String(studentName || ''),
        studentId: String(studentId || ''),
        department: String(department || ''),
      })
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearSavedCoverPrefs() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function isValidIsoDate(value) {
  const str = String(value || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function formatCoverDate(value) {
  const str = String(value || '').trim();
  if (!str) return '';
  if (!isValidIsoDate(str)) return str;
  const [year, month, day] = str.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}

export function validateCoverForm(templateId, data) {
  const errors = {};

  if (!String(data.department || '').trim()) {
    errors.department = 'Department is required.';
  }
  if (!String(data.courseCode || '').trim()) {
    errors.courseCode = 'Course code is required.';
  }
  if (!String(data.section || '').trim()) {
    errors.section = 'Section is required.';
  }
  if (!String(data.facultyName || '').trim()) {
    errors.facultyName = 'Faculty name is required.';
  }
  if (!String(data.submissionDate || '').trim()) {
    errors.submissionDate = 'Submission date is required.';
  } else if (!isValidIsoDate(data.submissionDate)) {
    errors.submissionDate = 'Use a valid date (YYYY-MM-DD).';
  }

  if (templateId === 'assignment') {
    if (!String(data.studentName || '').trim()) {
      errors.studentName = 'Student name is required.';
    }
    if (!String(data.studentId || '').trim()) {
      errors.studentId = 'Student ID is required.';
    }
  } else if (templateId === 'lab_report') {
    if (!String(data.experimentNumber || '').trim()) {
      errors.experimentNumber = 'Experiment number is required.';
    }
    if (!String(data.experimentTitle || '').trim()) {
      errors.experimentTitle = 'Experiment title is required.';
    }
    if (!String(data.experimentDate || '').trim()) {
      errors.experimentDate = 'Experiment date is required.';
    } else if (!isValidIsoDate(data.experimentDate)) {
      errors.experimentDate = 'Use a valid date (YYYY-MM-DD).';
    } else if (
      isValidIsoDate(data.submissionDate) &&
      data.submissionDate < data.experimentDate
    ) {
      errors.submissionDate = 'Submission date cannot be earlier than experiment date.';
    }

    const members = Array.isArray(data.members) ? data.members : [];
    const filledMembers = members.filter(
      (m) => String(m?.name || '').trim() || String(m?.studentId || '').trim()
    );
    if (filledMembers.length === 0) {
      errors.members = 'Add at least one group member (name and ID).';
    } else {
      const incomplete = filledMembers.some(
        (m) => !String(m?.name || '').trim() || !String(m?.studentId || '').trim()
      );
      if (incomplete) {
        errors.members = 'Each filled group member row must include both name and ID.';
      }
    }
  }

  return errors;
}

function cleanFilePart(val, fallback = '') {
  const cleaned = String(val || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[^A-Za-z0-9_-]/g, '');
  return cleaned || fallback;
}

/**
 * Builds file name matching CourseCode_Type_Number_ID.<ext>
 */
export function buildCoverFilename(template, data, extension = 'pdf') {
  const course = cleanFilePart(data.courseCode, 'Course');
  const type = cleanFilePart(template?.fileTypeSlug, 'CoverPage');
  const rawNumber =
    template?.id === 'lab_report' ? data.experimentNumber : data.assignmentNumber;
  const numPart = cleanFilePart(rawNumber, '1');
  const rawId =
    template?.id === 'lab_report'
      ? data.members?.find((m) => String(m?.studentId || '').trim())?.studentId
      : data.studentId;
  const idPart = cleanFilePart(rawId, 'StudentID');

  return `${course}_${type}_${numPart}_${idPart}.${extension}`;
}
