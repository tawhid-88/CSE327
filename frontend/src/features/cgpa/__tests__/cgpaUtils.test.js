import { describe, expect, it } from 'vitest';
import {
  bucketStatus,
  computeTargetGpa,
  curriculumBucketFor,
  formatCgpa,
  formatExtraCredits,
  groupPrerequisitesByStatus,
  programLabel,
  progressPercent,
  round2,
} from '../cgpaUtils';

describe('computeTargetGpa', () => {
  it('mirrors the server difficulty tiers', () => {
    const result = computeTargetGpa({
      currentCgpa: 3.0,
      creditsCompleted: 60,
      totalCredits: 130,
      targetCgpa: 3.5,
    });
    expect(result.possible).toBe(true);
    expect(result.requiredGpa).toBe(3.93);
    expect(result.difficulty).toBe('very_hard');
  });

  it('flags an unreachable target', () => {
    const result = computeTargetGpa({
      currentCgpa: 2.0,
      creditsCompleted: 60,
      totalCredits: 130,
      targetCgpa: 4.0,
    });
    expect(result.possible).toBe(false);
    expect(result.difficulty).toBe('impossible');
  });

  it('handles no remaining credits', () => {
    const result = computeTargetGpa({
      currentCgpa: 3.5,
      creditsCompleted: 130,
      totalCredits: 130,
      targetCgpa: 3.6,
    });
    expect(result.possible).toBe(false);
    expect(result.difficulty).toBe('done');
    expect(result.requiredGpa).toBeNull();
  });

  it('reports comfortable when already on track', () => {
    // (3.0*130 - 3.8*60) / 70 = 2.31, comfortably below 2.50
    const result = computeTargetGpa({
      currentCgpa: 3.8,
      creditsCompleted: 60,
      totalCredits: 130,
      targetCgpa: 3.0,
    });
    expect(result.possible).toBe(true);
    expect(result.difficulty).toBe('comfortable');
    expect(result.requiredGpa).toBe(2.31);
  });

  it('clamps a negative requirement to zero', () => {
    // (1.0*130 - 3.9*60) / 70 = -1.49
    const result = computeTargetGpa({
      currentCgpa: 3.9,
      creditsCompleted: 60,
      totalCredits: 130,
      targetCgpa: 1.0,
    });
    expect(result.possible).toBe(true);
    expect(result.difficulty).toBe('comfortable');
    expect(result.requiredGpa).toBe(0);
  });

  it('rejects a target above the grade ceiling', () => {
    const result = computeTargetGpa({
      currentCgpa: 3.0,
      creditsCompleted: 60,
      totalCredits: 130,
      targetCgpa: 4.5,
    });
    expect(result.possible).toBe(false);
    expect(result.difficulty).toBe('impossible');
  });
});

describe('formatting helpers', () => {
  it('formats CGPA to two places and blanks as an em dash', () => {
    expect(formatCgpa('3.5')).toBe('3.50');
    expect(formatCgpa(null)).toBe('—');
    expect(formatCgpa('')).toBe('—');
  });

  it('rounds half up', () => {
    expect(round2(3.925)).toBe(3.93);
    expect(round2(null)).toBeNull();
  });

  it('clamps progress between 0 and 100', () => {
    expect(progressPercent(65, 130)).toBe(50);
    expect(progressPercent(200, 130)).toBe(100);
    expect(progressPercent(0, 0)).toBe(0);
  });
});

describe('groupPrerequisitesByStatus', () => {
  it('buckets nodes and keeps unknown statuses as not_taken', () => {
    const groups = groupPrerequisitesByStatus([
      { code: 'CSE115', status: 'completed' },
      { code: 'CSE215', status: 'in_progress' },
      { code: 'CSE225', status: 'next_semester' },
      { code: 'CSE311', status: 'weird' },
    ]);
    expect(groups.completed.map((n) => n.code)).toEqual(['CSE115']);
    expect(groups.in_progress.map((n) => n.code)).toEqual(['CSE215']);
    expect(groups.next_semester.map((n) => n.code)).toEqual(['CSE225']);
    expect(groups.not_taken.map((n) => n.code)).toEqual(['CSE311']);
  });
});

describe('curriculum helpers', () => {
  it('mirrors the server requirement status', () => {
    expect(bucketStatus({ required_credits: 9, completed_credits: 9 })).toBe('complete');
    expect(bucketStatus({ required_credits: 9, completed_credits: 3, planned_credits: 3 })).toBe(
      'in_progress'
    );
    expect(bucketStatus({ required_credits: 9, completed_credits: 0 })).toBe('remaining');
    expect(bucketStatus(null)).toBe('remaining');
  });

  it('joins a program code and name', () => {
    expect(programLabel({ code: 'BSCSE', name: 'B.Sc. in CSE' })).toBe('BSCSE · B.Sc. in CSE');
    expect(programLabel({ code: 'BSCSE', name: '' })).toBe('BSCSE');
    expect(programLabel(null)).toBe('');
  });

  it('warns only when credits fall outside the curriculum', () => {
    expect(formatExtraCredits({ extra_credits: 3 })).toBe(
      '3 credits from courses outside your curriculum do not count toward graduation.'
    );
    expect(formatExtraCredits({ extra_credits: 1 })).toBe(
      '1 credit from courses outside your curriculum does not count toward graduation.'
    );
    expect(formatExtraCredits({ extra_credits: 0 })).toBe('');
    expect(formatExtraCredits(null)).toBe('');
  });

  it('finds the bucket for a course, or reports it as unmatched', () => {
    const progress = {
      program: { code: 'BSCSE' },
      requirements: [
        { id: 1, name: 'Core Courses', courses: [{ code: 'CSE115' }], pending_courses: [] },
        {
          id: 2,
          name: 'Open Credit',
          courses: [],
          pending_courses: [{ code: 'ECO101' }],
        },
      ],
    };
    expect(curriculumBucketFor(progress, 'cse115').name).toBe('Core Courses');
    expect(curriculumBucketFor(progress, 'ECO101').name).toBe('Open Credit');
    expect(curriculumBucketFor(progress, 'PHY999')).toEqual({ unmatched: true });
    expect(curriculumBucketFor({ program: null, requirements: [] }, 'CSE115')).toBeNull();
    expect(curriculumBucketFor(progress, '')).toBeNull();
  });
});