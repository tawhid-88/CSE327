import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../accounts', () => ({
  useAuth: vi.fn(() => ({
    user: { id: 1, username: 'student1', name: 'Student One', is_admin: false },
    checking: false,
    isAdmin: false,
    logout: vi.fn(),
  })),
  AdminOnly: ({ children }) => children,
}));

vi.mock('../cgpaApi');

import * as api from '../cgpaApi';
import * as accounts from '../../accounts';
import CgpaPage from '../pages/CgpaPage';

const SUMMARY = {
  cgpa: '3.50',
  credits_completed: 60,
  credits_in_progress: 6,
  credits_planned: 3,
  quality_points: 210,
  total_credits_required: 130,
  credits_remaining: 70,
  max_grade_point: '4.00',
  grade_scale: [
    { grade: 'A', grade_point: '4.00', is_passing: true, sort_order: 1 },
    { grade: 'A-', grade_point: '3.70', is_passing: true, sort_order: 2 },
    { grade: 'F', grade_point: '0.00', is_passing: false, sort_order: 11 },
  ],
};

const RECORDS = [
  {
    id: 1,
    course_code: 'CSE115',
    course_title: 'Programming I',
    credits: 3,
    status: 'completed',
    status_label: 'Completed',
    grade: 'A-',
    grade_point: '3.70',
    term: 'Spring 2025',
  },
  {
    id: 2,
    course_code: 'CSE215',
    course_title: 'Programming II',
    credits: 3,
    status: 'in_progress',
    status_label: 'In progress',
    grade: '',
    grade_point: null,
    term: 'Spring 2026',
  },
];

const COURSES = [
  { id: 10, code: 'CSE115', title: 'Programming I', credits: 3, prerequisites: [] },
  { id: 11, code: 'CSE215', title: 'Programming II', credits: 3, prerequisites: ['CSE115'] },
  { id: 12, code: 'CSE225', title: 'Data Structures', credits: 3, prerequisites: ['CSE215'] },
];

const ELIGIBILITY = [
  {
    id: 11,
    code: 'CSE215',
    title: 'Programming II',
    credits: 3,
    eligibility: 'enrolled',
    missing_prerequisites: [],
    curriculum_label: { kind: 'core', requirement: 'Core Courses', counts_toward_degree: true },
  },
  {
    id: 12,
    code: 'CSE225',
    title: 'Data Structures',
    credits: 3,
    eligibility: 'needs_prerequisite',
    missing_prerequisites: ['CSE215'],
    curriculum_label: { kind: 'core', requirement: 'Core Courses', counts_toward_degree: true },
  },
];

const CHAIN = [
  { code: 'CSE115', title: 'Programming I', credits: 3, status: 'completed' },
  { code: 'CSE215', title: 'Programming II', credits: 3, status: 'in_progress' },
  { code: 'CSE225', title: 'Data Structures', credits: 3, status: 'not_taken' },
];

const PROGRAMS = [
  {
    id: 1,
    code: 'BSCSE',
    name: 'B.Sc. in Computer Science and Engineering',
    total_credits: 130,
    catalog_year: '2024',
    curriculum_course_count: 25,
    is_active: true,
  },
];

const PROGRESS = {
  program: {
    id: 1,
    code: 'BSCSE',
    name: 'B.Sc. in Computer Science and Engineering',
    total_credits: 130,
    catalog_year: '2024',
  },
  declared_at: '2026-01-10T10:00:00Z',
  total_credits_required: 130,
  credits_counted: 63,
  credits_in_progress: 3,
  credits_planned: 0,
  credits_remaining: 67,
  percent: 48,
  extra_credits: 0,
  requirements: [
    {
      id: 1,
      name: 'Core Courses',
      kind: 'core',
      required_credits: 62,
      completed_credits: 60,
      in_progress_credits: 3,
      planned_credits: 0,
      remaining_credits: 2,
      status: 'in_progress',
      courses: [
        {
          id: 1,
          code: 'CSE115',
          title: 'Programming I',
          credits: 3,
          status: 'completed',
          grade: 'A-',
          is_required: true,
          counts: true,
        },
      ],
      pending_courses: [],
    },
    {
      id: 2,
      name: 'Open Credit',
      kind: 'open_credit',
      required_credits: 9,
      completed_credits: 3,
      in_progress_credits: 0,
      planned_credits: 0,
      remaining_credits: 6,
      status: 'in_progress',
      courses: [
        {
          id: 2,
          code: 'ECO101',
          title: 'Principles of Economics',
          credits: 3,
          status: 'completed',
          grade: 'A',
          is_required: false,
          counts: true,
        },
      ],
      pending_courses: [],
    },
  ],
  extra_courses: [],
  unmapped_courses: [],
};

const UNDECLARED_PROGRESS = {
  ...PROGRESS,
  program: null,
  declared_at: null,
  total_credits_required: 130,
  credits_counted: 0,
  extra_credits: 0,
  requirements: [],
  extra_courses: [],
  unmapped_courses: [],
};

const PROGRESS_WITH_EXTRA = {
  ...PROGRESS,
  extra_credits: 3,
  extra_courses: [
    { code: 'ECO102', title: 'Macroeconomics', credits: 3, status: 'completed', term: 'Fall 2025' },
  ],
};

const PLAN_EMPTY = {
  program: PROGRESS.program,
  terms: [],
  total_credits: 0,
  credit_limit: 18,
  warnings: [],
};

const PLAN_ONE_TERM = {
  program: PROGRESS.program,
  terms: [
    {
      term: 'Spring 2026',
      credits: 3,
      over_limit: false,
      courses: [
        {
          id: 1,
          course_id: 11,
          code: 'CSE215',
          title: 'Programming II',
          credits: 3,
          term: 'Spring 2026',
          eligible: true,
          missing_prerequisites: [],
          satisfied_by_plan: [],
          curriculum_label: { kind: 'core', label: 'Core', requirement_name: 'Core Courses', counts: true },
          counts_toward_degree: true,
        },
      ],
    },
  ],
  total_credits: 3,
  credit_limit: 18,
  warnings: [],
};

const SIMULATION = {
  courses: [
    {
      code: 'CSE225',
      title: 'Data Structures',
      credits: 3,
      grade: 'A',
      counts_toward_degree: true,
      curriculum_label: { kind: 'core', label: 'Core', requirement_name: 'Core Courses', counts: true },
    },
  ],
  skipped: [],
  hypothetical_credits: 3,
  credits_counted_added: 3,
  extra_credits_added: 0,
  cgpa_before: '3.50',
  cgpa_after: '3.60',
  credits_completed_after: 63,
  credits_counted_after: 66,
  credits_remaining_after: 64,
  percent_before: 48,
  percent_after: 51,
  total_credits_required: 130,
  open_credit_remaining_after: 6,
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/cgpa']}>
      <CgpaPage />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  accounts.useAuth.mockReturnValue({
    user: { id: 1, username: 'student1', name: 'Student One', is_admin: false },
    checking: false,
    isAdmin: false,
    logout: vi.fn(),
  });
  api.fetchCgpaSummary.mockResolvedValue(SUMMARY);
  api.fetchCourseRecords.mockResolvedValue({ results: RECORDS, count: RECORDS.length });
  api.fetchCourses.mockResolvedValue({ results: COURSES, count: COURSES.length });
  api.fetchEligibility.mockResolvedValue({ results: ELIGIBILITY, count: ELIGIBILITY.length });
  api.fetchTargetGpa.mockResolvedValue({
    target: 3.5,
    required_gpa: '3.93',
    possible: true,
    difficulty: 'very_hard',
    message: 'You would need near-perfect grades in every remaining course.',
  });
  api.fetchCourseDetail.mockResolvedValue({
    ...COURSES[2],
    prerequisite_chain: CHAIN,
  });
  api.createCourseRecord.mockResolvedValue({ id: 3 });
  api.updateCourseRecord.mockResolvedValue({ id: 1 });
  api.deleteCourseRecord.mockResolvedValue({ detail: 'removed' });
  api.fetchProgress.mockResolvedValue(PROGRESS);
  api.fetchPlan.mockResolvedValue(PLAN_EMPTY);
  api.savePlanEntry.mockResolvedValue(PLAN_ONE_TERM);
  api.movePlanEntry.mockResolvedValue({
    ...PLAN_ONE_TERM,
    terms: [{ ...PLAN_ONE_TERM.terms[0], term: 'Fall 2026' }],
  });
  api.deletePlanEntry.mockResolvedValue(PLAN_EMPTY);
  api.simulateTerm.mockResolvedValue(SIMULATION);
  api.fetchBaseline.mockResolvedValue({ credits_completed: 0, cgpa: null, updated_at: null });
  api.saveBaseline.mockResolvedValue({ credits_completed: 60, cgpa: '3.50' });
  api.clearBaseline.mockResolvedValue({ detail: 'cleared' });
  api.fetchPrograms.mockResolvedValue({ results: PROGRAMS, count: PROGRAMS.length });
  api.fetchProgramProfile.mockResolvedValue({ program: PROGRESS.program, declared_at: PROGRESS.declared_at });
  api.saveProgramProfile.mockResolvedValue({ program: PROGRESS.program, declared_at: PROGRESS.declared_at });
  api.clearProgramProfile.mockResolvedValue({ detail: 'cleared' });
  api.updateProgram.mockResolvedValue({ ...PROGRAMS[0], is_active: false });
  api.deleteProgram.mockResolvedValue({ detail: 'BSCSE deleted.' });
  api.fetchProgramCurriculum.mockResolvedValue({
    source_url: 'https://www.northsouth.edu/curriculum',
    program: { code: 'BSCSE', name: 'B.Sc. in Computer Science and Engineering' },
    requirements: [{ name: 'Core Courses', kind: 'core', required_credits: 121 }],
    courses: [{ code: 'CSE115', requirement: 'Core Courses' }],
  });
  api.importCurriculum.mockResolvedValue({
    detail: 'BSCSE curriculum saved.',
    valid: true,
    imported: false,
    summary: {
      program: { code: 'BSCSE', name: 'B.Sc. in Computer Science and Engineering', total_credits: 130 },
      course_count: 1,
      new_courses: [],
      existing_program: false,
      requirements: [{ name: 'Core Courses', kind: 'core', required_credits: 121 }],
      source_url: 'https://www.northsouth.edu/curriculum',
    },
  });
});

describe('CgpaPage', () => {
  it('shows the summary card with CGPA and progress', async () => {
    renderPage();
    expect(await screen.findByText('3.50')).toBeInTheDocument();
    expect(screen.getByText('Current CGPA')).toBeInTheDocument();
    expect(screen.getByText(/46% of the degree complete/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Degree progress' })).toHaveAttribute(
      'aria-valuenow',
      '46'
    );
  });

  it('calculates the target GPA and shows the difficulty badge', async () => {
    renderPage();
    await screen.findByText('Current CGPA');
    expect(await screen.findByText('Very hard')).toBeInTheDocument();
    await waitFor(() => {
      expect(api.fetchTargetGpa).toHaveBeenCalledWith(
        expect.objectContaining({ target: 3.5, totalCredits: 130 })
      );
    });
  });

  it('lists my courses and removes one', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'My Courses' }));

    expect(screen.getByText('CSE115')).toBeInTheDocument();
    expect(screen.getByText('A-')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Remove CSE115' }));
    await waitFor(() => {
      expect(api.deleteCourseRecord).toHaveBeenCalledWith(1);
    });
    expect(await screen.findByText('Removed CSE115.')).toBeInTheDocument();
  });

  it('adds a course through the modal', async () => {
    renderPage();
    await screen.findByText('Current CGPA');

    await userEvent.click(screen.getByRole('button', { name: 'Add Course' }));
    const dialog = await screen.findByRole('dialog');

    const courseInput = within(dialog).getByLabelText('Course');
    await userEvent.type(courseInput, 'cse225');
    await userEvent.selectOptions(within(dialog).getByLabelText('Grade'), 'A');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add course' }));

    await waitFor(() => {
      expect(api.createCourseRecord).toHaveBeenCalledWith(
        expect.objectContaining({ course_code: 'CSE225', status: 'completed', grade: 'A' })
      );
    });
  });

  it('validates that a completed course needs a grade', async () => {
    renderPage();
    await screen.findByText('Current CGPA');

    await userEvent.click(screen.getByRole('button', { name: 'Add Course' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Course'), 'CSE225');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add course' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'A completed course needs a grade.'
    );
    expect(api.createCourseRecord).not.toHaveBeenCalled();
  });

  it('shows eligibility labels and the prerequisite chain', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Course Guide' }));

    expect(screen.getByText('Enrolled')).toBeInTheDocument();
    expect(screen.getByText('Needs a prerequisite')).toBeInTheDocument();
    expect(screen.getByText('Needs CSE215 first')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'View prerequisite chain for CSE225' }));

    const chain = await screen.findByRole('list', { name: 'Prerequisite chain' });
    const items = within(chain).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(chain).getByText('CSE115')).toBeInTheDocument();
    expect(within(chain).getByText('Completed')).toBeInTheDocument();
    expect(within(chain).getByText('In progress')).toBeInTheDocument();
    expect(within(chain).getByText('Not taken')).toBeInTheDocument();
  });

  it('surfaces a load error with a retry action', async () => {
    api.fetchCgpaSummary.mockRejectedValueOnce(new Error('Server offline'));
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Server offline');

    api.fetchCgpaSummary.mockResolvedValue(SUMMARY);
    await userEvent.click(within(alert).getByRole('button', { name: /Try again/ }));
    expect(await screen.findByText('Current CGPA')).toBeInTheDocument();
  });

  it('prompts an undeclared student to choose a degree and saves the choice', async () => {
    api.fetchProgress.mockResolvedValue(UNDECLARED_PROGRESS);
    renderPage();
    await screen.findByText('Current CGPA');

    expect(
      screen.getByText(/Choose your degree to see curriculum progress/)
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Choose your degree' }));
    expect(
      await screen.findByRole('heading', { name: /Choose your degree/ })
    ).toBeInTheDocument();

    await userEvent.click(await screen.findByRole('radio', { name: /BSCSE/ }));
    api.fetchProgress.mockResolvedValue(PROGRESS);
    await userEvent.click(screen.getByRole('button', { name: 'Save my degree' }));

    await waitFor(() => {
      expect(api.saveProgramProfile).toHaveBeenCalledWith({ programCode: 'BSCSE' });
    });
    expect(await screen.findByText(/Your degree is now set to BSCSE/)).toBeInTheDocument();
  });

  it('renders curriculum buckets and the extra-credit warning on the Degree Plan tab', async () => {
    api.fetchProgress.mockResolvedValue(PROGRESS_WITH_EXTRA);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Degree Plan' }));

    expect(await screen.findByText('Curriculum requirements')).toBeInTheDocument();
    expect(screen.getAllByText('Core Courses').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Open Credit').length).toBeGreaterThan(0);
    expect(screen.getByText('60 / 62 cr')).toBeInTheDocument();
    expect(
      screen.getByText(/3 credits from courses outside your curriculum do not count/)
    ).toBeInTheDocument();
  });

  it('shows the curriculum chip in the Course Guide', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Course Guide' }));

    expect((await screen.findAllByText('Core')).length).toBe(ELIGIBILITY.length);
    expect(screen.getByLabelText('Only courses in my curriculum')).toBeInTheDocument();
  });

  it('picks completed courses in bulk and adds them', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'My Courses' }));

    await userEvent.click(screen.getByRole('button', { name: 'Pick completed courses' }));

    // CSE115 and CSE215 are already recorded, so only CSE225 is offered.
    expect(screen.queryByRole('checkbox', { name: /CSE115/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: /CSE225/ }));
    await userEvent.selectOptions(screen.getByLabelText('Grade for CSE225'), 'A');
    await userEvent.click(screen.getByRole('button', { name: 'Add 1 course' }));

    await waitFor(() => {
      expect(api.createCourseRecord).toHaveBeenCalledWith(
        expect.objectContaining({ course_code: 'CSE225', status: 'completed', grade: 'A' })
      );
    });
    expect(await screen.findByText(/Added 1 course: CSE225/)).toBeInTheDocument();
  });

  it('filters my courses by status', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'My Courses' }));

    await userEvent.click(screen.getByRole('button', { name: /^Completed/ }));
    expect(screen.getByText('CSE115')).toBeInTheDocument();
    expect(screen.queryByText('CSE215')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^In progress/ }));
    expect(screen.getByText('CSE215')).toBeInTheDocument();
    expect(screen.queryByText('CSE115')).not.toBeInTheDocument();
  });

  it('saves prior credits entered as totals', async () => {
    renderPage();
    await screen.findByText('Current CGPA');

    const card = screen
      .getByRole('heading', { name: /Already completed courses/ })
      .closest('section');
    const credits = within(card).getByLabelText('Credits completed');
    const cgpa = within(card).getByLabelText('CGPA');
    await userEvent.type(credits, '60');
    await userEvent.type(cgpa, '3.50');
    await userEvent.click(within(card).getByRole('button', { name: 'Save totals' }));

    await waitFor(() => {
      expect(api.saveBaseline).toHaveBeenCalledWith({ creditsCompleted: 60, cgpa: 3.5 });
    });
    expect(await screen.findByText(/Saved 60 prior credits/)).toBeInTheDocument();
  });

  it('asks for a CGPA when credits are entered without one', async () => {
    renderPage();
    await screen.findByText('Current CGPA');

    const card = screen
      .getByRole('heading', { name: /Already completed courses/ })
      .closest('section');
    await userEvent.type(within(card).getByLabelText('Credits completed'), '60');
    await userEvent.click(within(card).getByRole('button', { name: 'Save totals' }));

    expect(
      await within(card).findByText(/Enter the CGPA that goes with those credits/)
    ).toBeInTheDocument();
    expect(api.saveBaseline).not.toHaveBeenCalled();
  });

  it('explains that requirement buckets are unmapped in summary mode', async () => {
    api.fetchProgress.mockResolvedValue({
      ...PROGRESS,
      mode: 'summary',
      prior_credits: 60,
      credits_counted: 60,
      requirements: [],
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Degree Plan' }));

    expect(await screen.findByText('Requirements are not mapped yet')).toBeInTheDocument();
    expect(screen.queryByText('Curriculum requirements')).not.toBeInTheDocument();
  });

  it('hides the curriculum admin panel from students', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Degree Plan' }));
    await screen.findByText('Curriculum requirements');

    expect(screen.queryByText('Curriculum admin')).not.toBeInTheDocument();
  });

  it('gives admins the curriculum console instead of a degree plan', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();

    // No degree plan tab, no picker and no "choose your degree" prompt. The
    // console is the landing tab, so the curriculum form is already open.
    expect(await screen.findByRole('button', { name: 'Curriculum Admin' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Degree Plan' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Choose your degree/)).not.toBeInTheDocument();
    expect(screen.queryByText('Curriculum requirements')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Overview' })).not.toBeInTheDocument();
    // The console is the landing tab, so its card is already on screen.
    expect(await screen.findByRole('heading', { name: /Curriculum admin/ })).toBeInTheDocument();
  });

  it('lets an admin change the department code of a program', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    const input = await screen.findByLabelText('Department code for BSCSE');
    await userEvent.clear(input);
    await userEvent.type(input, '41');
    await userEvent.click(within(input.closest('li')).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(api.updateProgram).toHaveBeenCalledWith('BSCSE', { id_prefix: '41' });
    });
    expect(
      await screen.findByText('Students whose NSU ID ends in 41 now get BSCSE.')
    ).toBeInTheDocument();
  });

  it('lets an admin build a curriculum in the guided form and save it', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));

    expect(await screen.findByText('Curriculum admin')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    await userEvent.type(screen.getByLabelText('Program code'), 'BSCSE');
    await userEvent.type(
      screen.getByLabelText('Program name'),
      'B.Sc. in Computer Science and Engineering'
    );
    await userEvent.type(screen.getByLabelText('Bucket 1 credits'), '121');
    await userEvent.type(screen.getByLabelText('Courses in Core Courses'), 'CSE115, CSE215');
    await userEvent.type(screen.getByLabelText('Bucket 2 credits'), '9');

    await userEvent.click(screen.getByRole('button', { name: 'Validate' }));
    await waitFor(() => {
      expect(api.importCurriculum).toHaveBeenCalledWith(
        expect.objectContaining({
          dryRun: true,
          curriculum: expect.objectContaining({
            program: expect.objectContaining({ code: 'BSCSE', total_credits: 130 }),
            requirements: [
              expect.objectContaining({
                name: 'Core Courses',
                kind: 'core',
                required_credits: 121,
                courses: ['CSE115', 'CSE215'],
              }),
              expect.objectContaining({
                name: 'Open Credit',
                kind: 'open_credit',
                required_credits: 9,
                courses: [],
              }),
            ],
          }),
        })
      );
    });
    expect(await screen.findByText('Curriculum is valid — new program')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Save curriculum/ }));
    await waitFor(() => {
      expect(api.importCurriculum).toHaveBeenLastCalledWith(
        expect.objectContaining({ dryRun: false })
      );
    });
  });

  it('loads an existing program into the guided form', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    await waitFor(() => expect(api.fetchPrograms).toHaveBeenCalled());
    await userEvent.selectOptions(screen.getByLabelText(/Load existing/), 'BSCSE');

    await waitFor(() => expect(api.fetchProgramCurriculum).toHaveBeenCalledWith('BSCSE'));
    expect(await screen.findByDisplayValue('Core Courses')).toBeInTheDocument();
    expect(screen.getByDisplayValue('CSE115')).toBeInTheDocument();
  });

  it('warns how many catalog courses a curriculum will add', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    api.importCurriculum.mockResolvedValueOnce({
      detail: 'Curriculum is valid.',
      valid: true,
      imported: false,
      summary: {
        program: { code: 'BSCSE', name: 'B.Sc. in CSE', total_credits: 130 },
        course_count: 2,
        new_courses: ['NOPE101', 'NOPE102'],
        existing_program: false,
        requirements: [{ name: 'Core Courses', kind: 'core', required_credits: 130 }],
        source_url: '',
      },
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    await userEvent.type(screen.getByLabelText('Program code'), 'BSCSE');
    await userEvent.type(screen.getByLabelText('Program name'), 'B.Sc. in CSE');
    await userEvent.type(screen.getByLabelText('Bucket 1 credits'), '130');
    await userEvent.type(screen.getByLabelText('Courses in Core Courses'), 'NOPE101 NOPE102');
    await userEvent.click(screen.getByRole('button', { name: 'Validate' }));

    expect(
      await screen.findByText((content, element) =>
        element?.textContent ===
        '2 new courses will be added to the catalog: NOPE101, NOPE102'
      )
    ).toBeInTheDocument();
  });

  it('lets an admin paste JSON instead of using the form', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));

    expect(await screen.findByText('Curriculum admin')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await userEvent.click(screen.getByRole('button', { name: 'Paste JSON' }));

    const textarea = screen.getByLabelText(/Curriculum JSON/);
    await userEvent.click(textarea);
    await userEvent.paste('{"program": {"code": "BSCSE"}}');
    expect(screen.getByText('Looks like valid JSON')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Validate' }));
    await waitFor(() => {
      expect(api.importCurriculum).toHaveBeenCalledWith(
        expect.objectContaining({ dryRun: true, curriculum: '{"program": {"code": "BSCSE"}}' })
      );
    });
    expect(await screen.findByText('Curriculum is valid — new program')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Save curriculum/ }));
    await waitFor(() => {
      expect(api.importCurriculum).toHaveBeenLastCalledWith(
        expect.objectContaining({ dryRun: false })
      );
    });
  });

  it('records the official link as the curriculum source', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    await userEvent.type(screen.getByLabelText('Program code'), 'BSCSE');
    await userEvent.type(screen.getByLabelText('Program name'), 'B.Sc. in CSE');
    await userEvent.type(screen.getByLabelText('Bucket 1 credits'), '130');
    await userEvent.type(screen.getByLabelText('Courses in Core Courses'), 'CSE115');
    await userEvent.type(
      screen.getByLabelText(/Official curriculum link/),
      'https://www.northsouth.edu/cse'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Validate' }));

    await waitFor(() => {
      expect(api.importCurriculum).toHaveBeenCalledWith(
        expect.objectContaining({ sourceUrl: 'https://www.northsouth.edu/cse' })
      );
    });
  });

  it('lets an admin paste plain curriculum text', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    api.importCurriculum.mockResolvedValueOnce({
      detail: 'Curriculum is valid.',
      valid: true,
      imported: false,
      summary: {
        program: { code: 'BSCSE', name: 'B.Sc. in CSE', total_credits: 6 },
        course_count: 2,
        new_courses: [],
        existing_program: false,
        warnings: ['No total credits line found — the bucket credits will be added up instead.'],
        requirements: [{ name: 'Core Courses', kind: 'core', required_credits: 6 }],
        source_url: '',
      },
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await userEvent.click(screen.getByRole('button', { name: 'Paste text' }));

    const textarea = screen.getByLabelText(/Curriculum text/);
    await userEvent.click(textarea);
    await userEvent.paste(
      'B.Sc. in Computer Science and Engineering\n' +
        'Core Courses (6 credits)\n' +
        'CSE115 Programming I 3\n' +
        'CSE215 Programming II 3'
    );

    await userEvent.click(screen.getByRole('button', { name: 'Validate' }));
    await waitFor(() => {
      expect(api.importCurriculum).toHaveBeenCalledWith(
        expect.objectContaining({
          dryRun: true,
          text: expect.stringContaining('CSE115'),
        })
      );
    });
    expect(await screen.findByText('Curriculum is valid — new program')).toBeInTheDocument();
    expect(
      await screen.findByText(/No total credits line found/)
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /Save curriculum/ }));
    await waitFor(() => {
      expect(api.importCurriculum).toHaveBeenLastCalledWith(
        expect.objectContaining({
          dryRun: false,
          text: expect.stringContaining('CSE115'),
        })
      );
    });
  });

  it('flags pasted text that is not JSON', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }));

    await userEvent.click(screen.getByRole('button', { name: 'Paste JSON' }));
    await userEvent.type(screen.getByLabelText(/Curriculum JSON/), 'not json');
    expect(screen.getByText('This is not valid JSON yet')).toBeInTheDocument();
  });

  it('lists existing programs with edit and delete actions', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }));

    const heading = await screen.findByText('Existing programs');
    // The code also appears in the department-code editor above, so scope the
    // assertions to the existing-programs list.
    const existing = within(heading.closest('.cga-admin-programs'));
    expect(existing.getByText('BSCSE')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Edit/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Deactivate' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete/ })).toBeInTheDocument();
  });

  it('loads a program into the form when Edit is clicked', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }));
    await userEvent.click(await screen.findByRole('button', { name: /Edit/ }));

    await waitFor(() => {
      expect(api.fetchProgramCurriculum).toHaveBeenCalledWith('BSCSE');
    });
    expect(await screen.findByLabelText('Program code')).toHaveValue('BSCSE');
  });

  it('deactivates a program without deleting it', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Deactivate' }));

    await waitFor(() => {
      expect(api.updateProgram).toHaveBeenCalledWith('BSCSE', { is_active: false });
    });
    expect(await screen.findByText('BSCSE deactivated.')).toBeInTheDocument();
  });

  it('asks for confirmation before deleting a program', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Delete$/ }));
    expect(api.deleteProgram).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /Delete permanently/ }));
    await waitFor(() => {
      expect(api.deleteProgram).toHaveBeenCalledWith('BSCSE');
    });
    expect(await screen.findByText('BSCSE deleted.')).toBeInTheDocument();
  });

  it('explains that a declared program must be deactivated instead of deleted', async () => {
    accounts.useAuth.mockReturnValue({ isAdmin: true, checking: false, user: {}, logout: vi.fn() });
    api.deleteProgram.mockRejectedValueOnce(
      new Error('1 student has declared BSCSE. Deactivate it instead so their progress is kept.')
    );
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Curriculum Admin' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open' }));
    await userEvent.click(await screen.findByRole('button', { name: /^Delete$/ }));
    await userEvent.click(screen.getByRole('button', { name: /Delete permanently/ }));

    expect(
      await screen.findByText(/Deactivate it instead/)
    ).toBeInTheDocument();
  });

  it('shows the term planner on the Degree Plan tab and adds a course to a term', async () => {
    // The page reloads the plan after each change, so return the saved plan
    // once the entry exists.
    api.fetchPlan.mockResolvedValueOnce(PLAN_EMPTY).mockResolvedValue(PLAN_ONE_TERM);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Degree Plan' }));

    const planner = (await screen.findByRole('heading', { name: /Term planner/ })).closest('section');
    expect(within(planner).getByText('Nothing planned yet')).toBeInTheDocument();

    await userEvent.type(within(planner).getByLabelText('Course'), 'cse215');
    await userEvent.type(within(planner).getByLabelText('Term'), 'Spring 2026');
    await userEvent.click(within(planner).getByRole('button', { name: /Add to plan/ }));

    await waitFor(() => {
      expect(api.savePlanEntry).toHaveBeenCalledWith({ courseCode: 'CSE215', term: 'Spring 2026' });
    });
    expect(await within(planner).findByText('Spring 2026 (3 cr)')).toBeInTheDocument();
  });

  it('moves and removes a planned course', async () => {
    api.fetchPlan.mockResolvedValue(PLAN_ONE_TERM);
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Degree Plan' }));

    const planner = (await screen.findByRole('heading', { name: /Term planner/ })).closest('section');
    await userEvent.selectOptions(
      within(planner).getByLabelText('Move CSE215 to another term'),
      'Fall 2026'
    );
    await waitFor(() => {
      expect(api.movePlanEntry).toHaveBeenCalledWith({ courseCode: 'CSE215', term: 'Fall 2026' });
    });

    await userEvent.click(within(planner).getByLabelText('Remove CSE215 from the plan'));
    await waitFor(() => {
      expect(api.deletePlanEntry).toHaveBeenCalledWith({ courseCode: 'CSE215' });
    });
  });

  it('shows a sequencing warning from the planner', async () => {
    api.fetchPlan.mockResolvedValue({
      ...PLAN_ONE_TERM,
      warnings: ['CSE225 in Spring 2026 still needs CSE215.'],
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Degree Plan' }));

    expect(
      await screen.findByText('CSE225 in Spring 2026 still needs CSE215.')
    ).toBeInTheDocument();
  });

  it('runs a what-if simulation and shows the CGPA change', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Degree Plan' }));

    const simulator = (
      await screen.findByRole('heading', { name: /What-if simulation/ })
    ).closest('section');
    await userEvent.type(within(simulator).getByLabelText('Course 1'), 'cse225');
    await userEvent.selectOptions(within(simulator).getByLabelText('Expected grade for course 1'), 'A');
    await userEvent.click(within(simulator).getByRole('button', { name: 'Simulate' }));

    await waitFor(() => {
      expect(api.simulateTerm).toHaveBeenCalledWith({
        courses: [{ course_code: 'CSE225', grade: 'A' }],
      });
    });
    expect(await within(simulator).findByText('3.50 → 3.60')).toBeInTheDocument();
    expect(within(simulator).getByText('48% → 51%')).toBeInTheDocument();
  });

  it('warns in the simulator when simulated credits will not count', async () => {
    api.simulateTerm.mockResolvedValue({
      ...SIMULATION,
      extra_credits_added: 3,
      courses: [{ ...SIMULATION.courses[0], counts_toward_degree: false }],
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Degree Plan' }));

    const simulator = (
      await screen.findByRole('heading', { name: /What-if simulation/ })
    ).closest('section');
    await userEvent.type(within(simulator).getByLabelText('Course 1'), 'ECO102');
    await userEvent.click(within(simulator).getByRole('button', { name: 'Simulate' }));

    expect(
      await within(simulator).findByText(/will not count toward graduation/)
    ).toBeInTheDocument();
  });

  it('asks before recording a course that cannot count', async () => {
    // Open Credit bucket is full, so an outside course cannot count.
    api.fetchProgress.mockResolvedValue({
      ...PROGRESS,
      requirements: PROGRESS.requirements.map((bucket) =>
        bucket.kind === 'open_credit' ? { ...bucket, remaining_credits: 0 } : bucket
      ),
    });
    renderPage();
    await screen.findByText('Current CGPA');

    await userEvent.click(screen.getByRole('button', { name: 'Add Course' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Course'), 'ECO102');

    expect(
      within(dialog).getByText(/Open Credit is full — this will not count/)
    ).toBeInTheDocument();

    await userEvent.selectOptions(within(dialog).getByLabelText('Grade'), 'A');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add course' }));

    // First click must not save; it asks for confirmation.
    expect(api.createCourseRecord).not.toHaveBeenCalled();
    expect(
      await within(dialog).findByText(/These credits will not count toward your degree/)
    ).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add anyway' }));
    await waitFor(() => {
      expect(api.createCourseRecord).toHaveBeenCalledWith(
        expect.objectContaining({ course_code: 'ECO102', status: 'completed', grade: 'A' })
      );
    });
  });

  it('does not ask for confirmation when a course counts toward the curriculum', async () => {
    renderPage();
    await screen.findByText('Current CGPA');

    await userEvent.click(screen.getByRole('button', { name: 'Add Course' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Course'), 'CSE115');

    expect(within(dialog).getByText('Counts toward Core Courses.')).toBeInTheDocument();
    await userEvent.selectOptions(within(dialog).getByLabelText('Grade'), 'A');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add course' }));

    await waitFor(() => {
      expect(api.createCourseRecord).toHaveBeenCalled();
    });
  });
});
