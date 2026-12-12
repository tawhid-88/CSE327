export const DIFFICULTY_LABELS = {
  comfortable: 'Comfortable',
  achievable: 'Achievable',
  challenging: 'Challenging but possible',
  very_hard: 'Very hard',
  impossible: 'Not reachable',
  done: 'Credits finished',
  invalid: 'Enter your credits',
};

export const STATUS_LABELS = {
  completed: 'Completed',
  in_progress: 'In progress',
  planned: 'Planned',
  next_semester: 'Next semester',
  not_taken: 'Not taken',
};

export const ELIGIBILITY_LABELS = {
  available: 'Available',
  enrolled: 'Enrolled',
  completed: 'Completed',
  needs_prerequisite: 'Needs a prerequisite',
};

export const DEFAULTS = {
  totalCredits: 130,
  maxGradePoint: 4,
};

export const BUCKET_KIND_LABELS = {
  core: 'Core',
  ged: 'GED',
  math_science: 'Math & Science',
  major_elective: 'Major Elective',
  capstone: 'Capstone',
  open_credit: 'Open Credit',
  other: 'Requirement',
};

export const BUCKET_STATUS_LABELS = {
  complete: 'Complete',
  in_progress: 'In progress',
  remaining: 'Remaining',
};

/**
 * Client mirror of the server's requirement status: complete when the completed
 * credits meet the requirement, in_progress when anything is underway, else
 * remaining.
 */
export function bucketStatus(bucket) {
  if (!bucket) return 'remaining';
  const required = Number(bucket.required_credits) || 0;
  const completed = Number(bucket.completed_credits) || 0;
  const inProgress = Number(bucket.in_progress_credits) || 0;
  const planned = Number(bucket.planned_credits) || 0;
  if (completed >= required && required > 0) return 'complete';
  if (completed + inProgress + planned > 0) return 'in_progress';
  return 'remaining';
}

/** "BSCSE · B.Sc. in Computer Science and Engineering" for a program payload. */
export function programLabel(program) {
  if (!program) return '';
  const code = (program.code || '').trim();
  const name = (program.name || '').trim();
  if (code && name) return `${code} · ${name}`;
  return code || name;
}

/**
 * The requirement bucket a course code belongs to in the student's curriculum.
 * Returns null when no program is declared, `{unmatched: true}` when the course
 * is not in the curriculum, else the bucket payload.
 */
export function curriculumBucketFor(progress, courseCode) {
  if (!progress?.program) return null;
  const code = String(courseCode || '').trim().toUpperCase();
  if (!code) return null;
  for (const bucket of progress.requirements || []) {
    const known =
      (bucket.courses || []).some((course) => course.code === code) ||
      (bucket.pending_courses || []).some((course) => course.code === code);
    if (known) return bucket;
  }
  return { unmatched: true };
}

/** Warning copy for credits that fall outside the curriculum, or '' when none. */
export function formatExtraCredits(progress) {
  const extra = Number(progress?.extra_credits) || 0;
  if (extra <= 0) return '';
  const credits = formatCredits(extra);
  return `${credits} ${extra === 1 ? 'credit' : 'credits'} from courses outside your curriculum ${
    extra === 1 ? 'does' : 'do'
  } not count toward graduation.`;
}

/** Round half up to two decimals, the way the server does. */
export function round2(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/** "3.5" -> "3.50"; null/blank -> an em dash. */
export function formatCgpa(value) {
  if (value === null || value === undefined || value === '') return '—';
  const number = Number(value);
  if (Number.isNaN(number)) return '—';
  return number.toFixed(2);
}

export function formatCredits(value) {
  const number = Number(value);
  if (value === null || value === undefined || value === '' || Number.isNaN(number)) return '0';
  return String(Math.round(number * 100) / 100);
}

/**
 * Client mirror of cgpa.services.target_gpa so the slider updates instantly.
 * The server response is still authoritative.
 */
export function computeTargetGpa({
  currentCgpa,
  creditsCompleted,
  totalCredits,
  targetCgpa,
  maxGradePoint = DEFAULTS.maxGradePoint,
}) {
  const current = Number(currentCgpa) || 0;
  const completed = Number(creditsCompleted) || 0;
  const total = Number(totalCredits) || 0;
  const target = Number(targetCgpa);

  if (Number.isNaN(target)) {
    return { requiredGpa: null, possible: false, difficulty: 'invalid', message: 'Enter a target CGPA.' };
  }
  if (total <= 0) {
    return {
      requiredGpa: null,
      possible: false,
      difficulty: 'invalid',
      message: 'Enter the total credits required for the degree.',
    };
  }
  if (target > maxGradePoint) {
    return {
      requiredGpa: null,
      possible: false,
      difficulty: 'impossible',
      message: `The highest grade point available is ${maxGradePoint.toFixed(2)}.`,
    };
  }

  const remaining = total - completed;
  if (remaining <= 0) {
    return {
      requiredGpa: null,
      possible: current >= target,
      difficulty: 'done',
      message: 'You have no credits left to change your CGPA.',
    };
  }

  const required = (target * total - current * completed) / remaining;
  if (required <= 0) {
    return {
      requiredGpa: 0,
      possible: true,
      difficulty: 'comfortable',
      message: 'You are already on track for this target.',
    };
  }
  if (required > maxGradePoint) {
    return {
      requiredGpa: round2(required),
      possible: false,
      difficulty: 'impossible',
      message: 'This target is not reachable with the credits you have left.',
    };
  }
  if (required > 3.7) {
    return {
      requiredGpa: round2(required),
      possible: true,
      difficulty: 'very_hard',
      message: 'You would need near-perfect grades in every remaining course.',
    };
  }
  if (required > 3.3) {
    return {
      requiredGpa: round2(required),
      possible: true,
      difficulty: 'challenging',
      message: 'Challenging but possible with consistent effort.',
    };
  }
  if (required > 2.5) {
    return {
      requiredGpa: round2(required),
      possible: true,
      difficulty: 'achievable',
      message: 'Achievable with steady effort.',
    };
  }
  return {
    requiredGpa: round2(required),
    possible: true,
    difficulty: 'comfortable',
    message: 'Comfortably within reach.',
  };
}

/** Bucket a prerequisite chain into display groups, preserving code order. */
export function groupPrerequisitesByStatus(chain) {
  const groups = { completed: [], in_progress: [], next_semester: [], not_taken: [] };
  if (!Array.isArray(chain)) return groups;
  for (const node of chain) {
    const key = groups[node?.status] ? node.status : 'not_taken';
    groups[key].push(node);
  }
  return groups;
}

/** "CSE115, CSE215" for a missing-prerequisite list. */
export function formatMissingPrerequisites(missing) {
  if (!Array.isArray(missing) || missing.length === 0) return '';
  return missing.join(', ');
}

/** 0..100 progress through the degree, clamped. */
export function progressPercent(creditsCompleted, totalCredits) {
  const completed = Number(creditsCompleted) || 0;
  const total = Number(totalCredits) || 0;
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((completed / total) * 100)));
}

/** A paste is JSON when it parses to an object; the admin form says so before submitting. */
export function looksLikeJson(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed.startsWith('{')) return false;
  try {
    return typeof JSON.parse(trimmed) === 'object';
  } catch {
    return false;
  }
}

/** The curriculum skeleton the admin panel offers as a starting point. */
export function curriculumTemplate() {
  return {
    source_url: '',
    program: {
      code: 'BSCSE',
      name: 'B.Sc. in Computer Science and Engineering',
      id_prefix: '42',
      degree_type: 'bsc',
      department: '',
      total_credits: 130,
      catalog_year: '2024',
    },
    requirements: [
      { name: 'Core Courses', kind: 'core', required_credits: 121, sort_order: 1 },
      { name: 'Open Credit', kind: 'open_credit', required_credits: 9, sort_order: 2 },
    ],
    courses: [{ code: 'CSE115', requirement: 'Core Courses', is_required: true }],
  };
}

/** Total credits per term that the planner flags as an overload. */
export const PLANNED_TERM_LIMIT = 18;

/** Course and total credits summed from one plan term payload. */
export function termCredits(term) {
  if (term && typeof term.credits === 'number') return term.credits;
  const courses = term?.courses || [];
  return courses.reduce((sum, course) => sum + (Number(course.credits) || 0), 0);
}

/** "Spring 2026 (12 cr)" for a plan term heading. */
export function planTermLabel(term) {
  const name = term?.term || 'Unassigned';
  return `${name} (${formatCredits(termCredits(term))} cr)`;
}

/** A short "3 counted · 2 extra" summary of a what-if result, or ''. */
export function formatSimulationDelta(result) {
  if (!result) return '';
  const counted = Number(result.credits_counted_added) || 0;
  const extra = Number(result.extra_credits_added) || 0;
  const parts = [];
  if (counted > 0) parts.push(`${formatCredits(counted)} counted`);
  if (extra > 0) parts.push(`${formatCredits(extra)} extra`);
  return parts.join(' · ');
}

export const TERM_OPTIONS = [
  'Spring 2026',
  'Summer 2026',
  'Fall 2026',
  'Spring 2027',
  'Summer 2027',
  'Fall 2027',
];