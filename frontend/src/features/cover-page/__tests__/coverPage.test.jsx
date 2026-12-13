import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PDFDocument, PDFName } from 'pdf-lib';

vi.mock('../../accounts', () => ({
  useAuth: () => ({
    user: { username: 'testuser', name: 'Riyad Hasan', student_id: '2211122042', is_admin: false },
    checking: false,
    logout: vi.fn(),
  }),
  AdminOnly: ({ children }) => children,
}));

import {
  buildCoverFilename,
  clearSavedCoverPrefs,
  formatCoverDate,
  isValidIsoDate,
  loadSavedCoverPrefs,
  saveCoverPrefs,
  validateCoverForm,
} from '../coverValidation';
import { generateCoverPdfBytes } from '../exportPdf';
import { COVER_TEMPLATES } from '../templates';
import { A4_HEIGHT } from '../templates/layoutHelpers';
import CoverPageGeneratorPage from '../pages/CoverPageGeneratorPage';

const ASSETS_DIR = path.resolve(__dirname, '../assets');

function readTestAssets() {
  return {
    logo: new Uint8Array(fs.readFileSync(path.join(ASSETS_DIR, 'nsu-logo.png'))),
    sansRegular: new Uint8Array(fs.readFileSync(path.join(ASSETS_DIR, 'fonts/carlito-regular.ttf'))),
    sansBold: new Uint8Array(fs.readFileSync(path.join(ASSETS_DIR, 'fonts/carlito-bold.ttf'))),
    serifRegular: new Uint8Array(fs.readFileSync(path.join(ASSETS_DIR, 'fonts/tinos-regular.ttf'))),
    serifBold: new Uint8Array(fs.readFileSync(path.join(ASSETS_DIR, 'fonts/tinos-bold.ttf'))),
  };
}

beforeEach(() => {
  const store = new Map();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    },
  });
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });
});

describe('Cover Page Validation & Helpers', () => {
  it('validates real calendar dates and rejects bad dates', () => {
    expect(isValidIsoDate('2026-12-13')).toBe(true);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('13-12-2026')).toBe(false);
    expect(formatCoverDate('2026-12-13')).toBe('December 13, 2026');
  });

  it('generates CourseCode_Type_Number_ID filenames cleanly', () => {
    expect(
      buildCoverFilename(COVER_TEMPLATES.assignment, {
        courseCode: 'CSE 327',
        assignmentNumber: '2',
        studentId: '2211234042',
      })
    ).toBe('CSE327_Assignment_2_2211234042.pdf');

    expect(
      buildCoverFilename(
        COVER_TEMPLATES.lab_report,
        {
          courseCode: 'CSE231L',
          experimentNumber: '04',
          members: [{ name: 'Student One', studentId: '2210001042' }],
        },
        'jpg'
      )
    ).toBe('CSE231L_LabReport_04_2210001042.jpg');
  });

  it('rejects missing required fields and submissionDate earlier than experimentDate', () => {
    const errors = validateCoverForm('lab_report', {
      department: '',
      courseCode: 'CSE231L',
      courseTitle: 'DLD Lab',
      section: '1',
      facultyName: 'Dr. Test',
      experimentNumber: '1',
      experimentTitle: 'Logic Gates',
      experimentDate: '2026-12-15',
      submissionDate: '2026-12-10',
      members: [{ name: '', studentId: '' }],
    });
    expect(errors.department).toBeTruthy();
    expect(errors.submissionDate).toContain('earlier');
    expect(errors.members).toBeTruthy();
  });

  it('treats courseTitle as optional on both templates', () => {
    const assignErrors = validateCoverForm('assignment', {
      department: 'Department of Electrical and Computer Engineering',
      courseCode: 'CSE327',
      courseTitle: '',
      section: '1',
      facultyName: 'Dr. Test',
      studentName: 'Student One',
      studentId: '2211234042',
      submissionDate: '2026-12-13',
    });
    expect(assignErrors).toEqual({});

    const labErrors = validateCoverForm('lab_report', {
      department: 'Department of Electrical & Computer Engineering',
      courseCode: 'CSE231L',
      courseTitle: '',
      section: '1',
      facultyName: 'Dr. Test',
      experimentNumber: '1',
      experimentTitle: 'Logic Gates',
      experimentDate: '2026-12-10',
      submissionDate: '2026-12-13',
      members: [{ name: 'Student One', studentId: '2211234042' }],
    });
    expect(labErrors).toEqual({});
  });

  it('saves and clears student preferences cleanly', () => {
    saveCoverPrefs({
      studentName: 'Ayesha Rahman',
      studentId: '2219988042',
      department: 'Department of Electrical & Computer Engineering',
    });
    expect(loadSavedCoverPrefs().studentId).toBe('2219988042');
    clearSavedCoverPrefs();
    expect(loadSavedCoverPrefs()).toEqual({});
  });
});

describe('Cover Page Layout & Real Embedded-Font PDF Export', () => {
  const assets = readTestAssets();

  it('generates 1-page Assignment PDF with embedded TrueType fonts and very long titles', async () => {
    const bytes = await generateCoverPdfBytes(
      COVER_TEMPLATES.assignment,
      {
        department: 'Department of Electrical and Computer Engineering',
        courseCode: 'CSE327',
        courseTitle:
          'Software Engineering and Enterprise Systems Architecture with Agile Quality Assurance',
        section: '03',
        semester: '',
        assignmentNumber: '2',
        assignmentTitle:
          'Comprehensive Requirement Analysis, Architectural Modeling, and Automated Verification Report for Smart Campus Platforms',
        facultyName: 'Dr. Sample Faculty Member',
        studentName: 'Test Student Name',
        studentId: '2211234042',
        submissionDate: '2026-12-13',
      },
      assets
    );

    const parsed = await PDFDocument.load(bytes);
    expect(parsed.getPageCount()).toBe(1);
    const { width, height } = parsed.getPage(0).getSize();
    expect(Math.round(width)).toBe(595);
    expect(Math.round(height)).toBe(842);

    const indirectEntries = parsed.context.enumerateIndirectObjects();
    const hasEmbeddedFontDescriptor = indirectEntries.some(
      ([, obj]) => obj?.dict?.get?.(PDFName.of('Type')) === PDFName.of('FontDescriptor') ||
        obj?.get?.(PDFName.of('Type')) === PDFName.of('FontDescriptor')
    );
    expect(hasEmbeddedFontDescriptor).toBe(true);
  });

  it('keeps Lab Report layout on 1 page for 1, 6, and 8 group members with long titles and empty optional fields', async () => {
    for (const count of [1, 6, 8]) {
      const members = Array.from({ length: count }, (_, i) => ({
        name: `Group Member Number ${i + 1}`,
        studentId: `221000${i + 1}042`,
      }));
      const longData = {
        department: 'Department of Electrical & Computer Engineering',
        courseCode: 'CSE231L',
        courseTitle: 'Digital Logic Design and Sequential Circuit Synthesis Laboratory',
        section: '01',
        semester: '',
        facultyName: 'Dr. Md Mansur ul Mulk [MSLK]',
        experimentNumber: '05',
        experimentTitle:
          'Design, Simulation, Hardware Implementation, and Timing Verification of a 4-Bit Synchronous Up/Down Binary Counter with Seven-Segment Display Decoder',
        experimentDate: '2026-12-01',
        submissionDate: '2026-12-13',
        groupNumber: '',
        submittedTo: '',
        members,
      };

      const bytes = await generateCoverPdfBytes(COVER_TEMPLATES.lab_report, longData, assets);
      const parsed = await PDFDocument.load(bytes);
      expect(parsed.getPageCount()).toBe(1);

      const layout = COVER_TEMPLATES.lab_report.buildLayout(
        {
          ...longData,
          formattedExperimentDate: 'December 1, 2026',
          formattedSubmissionDate: 'December 13, 2026',
        },
        (t, _f, sz) => String(t).length * sz * 0.48
      );
      const maxY = Math.max(
        ...layout.map((item) =>
          item.type === 'rect'
            ? item.y + item.height
            : item.type === 'line'
              ? Math.max(item.y1, item.y2)
              : item.y
        )
      );
      expect(maxY).toBeLessThanOrEqual(A4_HEIGHT - 10);
    }
  });
});

describe('CoverPageGeneratorPage UI Integration', () => {
  it('pre-fills user auth info, switches templates, adds/removes members, and clears saved info', () => {
    render(
      <MemoryRouter initialEntries={['/cover-page']}>
        <CoverPageGeneratorPage />
      </MemoryRouter>
    );

    expect(screen.getByDisplayValue('Riyad Hasan')).toBeInTheDocument();
    expect(screen.getByDisplayValue('2211122042')).toBeInTheDocument();

    // Switch to Lab Report
    fireEvent.click(screen.getByRole('button', { name: /Lab Report/i }));
    expect(screen.getByText(/Group Members \(4\)/i)).toBeInTheDocument();

    // Add to 6 members
    const addBtn = screen.getByRole('button', { name: /Add Member/i });
    fireEvent.click(addBtn);
    fireEvent.click(addBtn);
    expect(screen.getByText(/Group Members \(6\)/i)).toBeInTheDocument();

    // Remove down to 1 member
    const removeBtns = screen.getAllByRole('button', { name: /Remove group member/i });
    for (let i = 0; i < 5; i++) {
      fireEvent.click(removeBtns[0]);
    }
    expect(screen.getByText(/Group Members \(1\)/i)).toBeInTheDocument();

    // Clear saved info
    fireEvent.click(screen.getByRole('button', { name: /Clear saved info/i }));
    expect(loadSavedCoverPrefs()).toEqual({});
  });
});
