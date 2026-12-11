import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../accounts', () => ({
  useAuth: vi.fn(),
  AdminOnly: ({ children, fallback = null }) => {
    const auth = useAuth();
    return auth?.isAdmin ? children : fallback;
  },
}));

vi.mock('../facultyHoursApi');

import { useAuth } from '../../accounts';
import * as api from '../facultyHoursApi';
import FacultyHoursPage from '../pages/FacultyHoursPage';

const DEPARTMENTS = [
  { id: 1, name: 'Department of Electrical & Computer Engineering (ECE)', short_name: 'ECE', category: 'Academic', faculty_count: 2 },
  { id: 2, name: 'Department of Law', short_name: 'LAW', category: 'Academic', faculty_count: 1 },
];

const FACULTY_LIST = [
  {
    id: 10,
    user_id: 100,
    department: 1,
    department_name: 'Department of Electrical & Computer Engineering (ECE)',
    department_short: 'ECE',
    name: 'Dr. ASM Jahid Hasan',
    initial: 'AJH',
    designation: 'Assistant Professor',
    email: 'jahid.hasan12@northsouth.edu',
    room_number: 'SAC 1046A',
    phone_ext: '',
    is_available: true,
    is_active: true,
    notes: '',
    office_hours: [
      { id: 1, weekday: 0, weekday_label: 'Sunday', weekday_short: 'Sun', start_time: '13:00', end_time: '14:30' },
      { id: 2, weekday: 2, weekday_label: 'Tuesday', weekday_short: 'Tue', start_time: '13:00', end_time: '14:30' },
    ],
  },
  {
    id: 11,
    user_id: 101,
    department: 2,
    department_name: 'Department of Law',
    department_short: 'LAW',
    name: 'Dr. Ishtiaque Ahmed',
    initial: 'IA',
    designation: 'Professor & Chair',
    email: 'ishtiaque@northsouth.edu',
    room_number: '',
    phone_ext: '',
    is_available: false,
    is_active: true,
    notes: '',
    office_hours: [],
  },
];

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/faculty-hours']}>
      <FacultyHoursPage />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  useAuth.mockReturnValue({
    user: { id: 50, username: 'student1', name: 'Student One', is_admin: false },
    checking: false,
    isAdmin: false,
    logout: vi.fn(),
  });
  api.fetchFacultyMe.mockResolvedValue({
    role: 'student',
    is_admin: false,
    is_faculty: false,
    faculty_profile: null,
  });
  api.fetchFacultyDepartments.mockResolvedValue(DEPARTMENTS);
  api.fetchFacultyDirectory.mockResolvedValue({ results: FACULTY_LIST, count: FACULTY_LIST.length });
  api.fetchLinkableUsers.mockResolvedValue([]);
});

describe('FacultyHoursPage directory and student view', () => {
  it('shows loading state, renders directory with badges, and hides edit controls for students', async () => {
    let resolveDir;
    api.fetchFacultyDirectory.mockReturnValueOnce(new Promise((r) => { resolveDir = r; }));
    renderPage();

    expect(screen.getByText('Loading faculty office hours...')).toBeInTheDocument();

    resolveDir({ results: FACULTY_LIST, count: FACULTY_LIST.length });

    expect(await screen.findByText('Dr. ASM Jahid Hasan')).toBeInTheDocument();
    expect(screen.getByText('jahid.hasan12@northsouth.edu')).toBeInTheDocument();
    expect(screen.getByText('SAC 1046A')).toBeInTheDocument();
    expect(screen.getByText('Sun, Tue · 1:00 PM – 2:30 PM')).toBeInTheDocument();

    expect(screen.getByText('Dr. Ishtiaque Ahmed')).toBeInTheDocument();
    expect(screen.getByText('Room not provided.')).toBeInTheDocument();
    expect(screen.getByText('Office hours not provided.')).toBeInTheDocument();
    expect(screen.getByText('Currently unavailable')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'Faculty Office Hours' })).toHaveAttribute('href', '/faculty-hours');

    expect(screen.queryByRole('button', { name: /Add Faculty/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Deactivate/i })).not.toBeInTheDocument();
  });

  it('supports live search and department filtering together', async () => {
    renderPage();
    await screen.findByText('Dr. ASM Jahid Hasan');

    const lawPill = screen.getByRole('button', { name: /LAW/i });
    await userEvent.click(lawPill);

    await waitFor(() => {
      expect(api.fetchFacultyDirectory).toHaveBeenLastCalledWith(
        expect.objectContaining({ department: '2' })
      );
    });

    const searchInput = screen.getByRole('searchbox', { name: /Search by faculty name/i });
    await userEvent.type(searchInput, 'ishtiaque');

    await waitFor(() => {
      expect(api.fetchFacultyDirectory).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: 'ishtiaque', department: '2' })
      );
    });

    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => {
      expect(api.fetchFacultyDirectory).toHaveBeenLastCalledWith(
        expect.objectContaining({ department: 'all' })
      );
    });
  });

  it('shows recoverable API error state and empty search state', async () => {
    api.fetchFacultyDirectory.mockRejectedValueOnce(new Error('Network offline'));
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Network offline');

    api.fetchFacultyDirectory.mockResolvedValueOnce({ results: [], count: 0 });
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No faculty records available yet')).toBeInTheDocument();
  });
});

describe('FacultyHoursPage faculty self-editing and validation', () => {
  beforeEach(() => {
    useAuth.mockReturnValue({
      user: { id: 100, username: 'jahid', name: 'Dr. ASM Jahid Hasan', is_admin: false },
      checking: false,
      isAdmin: false,
      logout: vi.fn(),
    });
    api.fetchFacultyMe.mockResolvedValue({
      role: 'faculty',
      is_admin: false,
      is_faculty: true,
      faculty_profile: FACULTY_LIST[0],
    });
  });

  it('validates invalid times and overlapping sessions, then saves own room and office hours', async () => {
    api.updateMyOfficeInfo.mockResolvedValue({
      ...FACULTY_LIST[0],
      room_number: 'SAC 1105',
      office_hours: [
        { id: 3, weekday: 1, weekday_label: 'Monday', weekday_short: 'Mon', start_time: '10:00', end_time: '12:00' },
      ],
    });

    renderPage();
    await screen.findByText('Dr. ASM Jahid Hasan');

    // Only own row has Edit button, not Dr. Ishtiaque Ahmed's row
    expect(screen.getByRole('button', { name: /Edit my office hours \(Dr\. ASM Jahid Hasan\)/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Dr. Ishtiaque Ahmed' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Edit My Office Hours' }));
    const dialog = await screen.findByRole('dialog');

    // Trigger invalid time (end <= start)
    const start1 = within(dialog).getByLabelText('Start time for session 1');
    const end1 = within(dialog).getByLabelText('End time for session 1');
    fireEvent.change(start1, { target: { value: '15:00' } });
    fireEvent.change(end1, { target: { value: '14:00' } });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/end time must be later than start time/i);
    expect(api.updateMyOfficeInfo).not.toHaveBeenCalled();

    // Trigger overlapping same-day sessions
    fireEvent.change(start1, { target: { value: '10:00' } });
    fireEvent.change(end1, { target: { value: '12:00' } });
    fireEvent.change(within(dialog).getByLabelText('Day for session 2'), { target: { value: '0' } });
    fireEvent.change(within(dialog).getByLabelText('Start time for session 2'), { target: { value: '11:00' } });
    fireEvent.change(within(dialog).getByLabelText('End time for session 2'), { target: { value: '13:00' } });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/Overlapping sessions on Sunday/i);
    expect(api.updateMyOfficeInfo).not.toHaveBeenCalled();

    // Fix session 1, remove session 2, update room, and save
    fireEvent.change(within(dialog).getByLabelText('Day for session 1'), { target: { value: '1' } });
    fireEvent.change(start1, { target: { value: '10:00' } });
    fireEvent.change(end1, { target: { value: '12:00' } });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove session 2' }));

    const roomInput = within(dialog).getByLabelText('Office room number');
    await userEvent.clear(roomInput);
    await userEvent.type(roomInput, 'SAC 1105');

    const updatedProfile = {
      ...FACULTY_LIST[0],
      room_number: 'SAC 1105',
      office_hours: [
        { id: 3, weekday: 1, weekday_label: 'Monday', weekday_short: 'Mon', start_time: '10:00', end_time: '12:00' },
      ],
    };
    api.fetchFacultyDirectory.mockResolvedValue({ results: [updatedProfile, FACULTY_LIST[1]], count: 2 });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => {
      expect(api.updateMyOfficeInfo).toHaveBeenCalledWith({
        room_number: 'SAC 1105',
        is_available: true,
        office_hours: [{ weekday: 1, start_time: '10:00', end_time: '12:00' }],
      });
    });

    expect(await screen.findByText('Your office hours and room number have been updated.')).toBeInTheDocument();
    expect(await screen.findByText('Mon · 10:00 AM – 12:00 PM')).toBeInTheDocument();
    expect(screen.getAllByText('SAC 1105').length).toBeGreaterThan(0);
  });
});

describe('FacultyHoursPage admin management', () => {
  beforeEach(() => {
    useAuth.mockReturnValue({
      user: { id: 1, username: 'tawhid', name: 'Admin User', is_admin: true },
      checking: false,
      isAdmin: true,
      logout: vi.fn(),
    });
    api.fetchFacultyMe.mockResolvedValue({
      role: 'admin',
      is_admin: true,
      is_faculty: false,
      faculty_profile: null,
    });
    api.fetchLinkableUsers.mockResolvedValue([
      { id: 200, username: 'new_prof', name: 'Dr. New Prof', email: 'new.prof@northsouth.edu', linked_faculty_id: null },
    ]);
  });

  it('allows admin to add, edit, and deactivate a faculty directory entry', async () => {
    api.createFacultyEntry.mockResolvedValue({
      id: 20,
      department: 1,
      department_short: 'ECE',
      name: 'Dr. New Prof',
      email: 'new.prof@northsouth.edu',
      room_number: 'SAC 900',
      is_available: true,
      is_active: true,
      office_hours: [],
    });
    api.deactivateFacultyEntry.mockResolvedValue({
      ...FACULTY_LIST[1],
      is_active: false,
    });

    renderPage();
    await screen.findByText('Dr. ASM Jahid Hasan');

    await userEvent.click(screen.getByRole('button', { name: /Add Faculty/i }));
    const dialog = await screen.findByRole('dialog');

    await userEvent.type(within(dialog).getByLabelText(/Full name/i), 'Dr. New Prof');
    await userEvent.type(within(dialog).getByLabelText(/Official email/i), 'new.prof@northsouth.edu');
    await userEvent.type(within(dialog).getByLabelText(/Office room number/i), 'SAC 900');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add Faculty' }));

    await waitFor(() => {
      expect(api.createFacultyEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Dr. New Prof',
          email: 'new.prof@northsouth.edu',
          room_number: 'SAC 900',
          department: 1,
        })
      );
    });
    expect(await screen.findByText('Added Dr. New Prof to the faculty directory.')).toBeInTheDocument();

    // Deactivate confirmation flow
    await userEvent.click(screen.getByRole('button', { name: 'Deactivate Dr. Ishtiaque Ahmed' }));
    const confirmDialog = await screen.findByRole('dialog');
    expect(within(confirmDialog).getByText(/Deactivate Directory Entry/i)).toBeInTheDocument();
    await userEvent.click(within(confirmDialog).getByRole('button', { name: 'Deactivate Entry' }));

    await waitFor(() => {
      expect(api.deactivateFacultyEntry).toHaveBeenCalledWith(11);
    });
    expect(await screen.findByText('Dr. Ishtiaque Ahmed has been deactivated from the directory.')).toBeInTheDocument();
  });
});
