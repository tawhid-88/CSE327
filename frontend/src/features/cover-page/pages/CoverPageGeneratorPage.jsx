import React, { useEffect, useMemo, useRef, useState } from 'react';
import '@fontsource/carlito/latin-400.css';
import '@fontsource/carlito/latin-700.css';
import '@fontsource/tinos/latin-400.css';
import '@fontsource/tinos/latin-700.css';
import {
  AlertCircle,
  BookmarkCheck,
  CheckCircle2,
  Download,
  Eraser,
  Eye,
  FileImage,
  FileText,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../accounts';
import { AppShell } from '../../shell';
import A4Preview from '../components/A4Preview';
import {
  buildCoverFilename,
  clearSavedCoverPrefs,
  loadSavedCoverPrefs,
  saveCoverPrefs,
  validateCoverForm,
} from '../coverValidation';
import { COVER_TEMPLATES, COVER_TEMPLATE_LIST } from '../templates';
import '../coverPage.css';

const NSU_DEPARTMENTS_SUGGESTIONS = [
  'Department of Electrical and Computer Engineering',
  'Department of Electrical & Computer Engineering',
  'Department of Civil & Environmental Engineering',
  'Department of Architecture',
  'Department of Mathematics & Physics',
  'Department of Environmental Science & Management',
  'Department of Accounting & Finance',
  'Department of Management',
  "Department of Marketing & Int'l Business",
  'Department of Economics',
  'Department of English and Modern Languages',
  'Department of Political Science & Sociology',
  'Department of Law',
  'Department of Public Health',
  'Department of Biochemistry and Biotechnology',
  'Department of Microbiology',
  'Department of Pharmaceutical Sciences',
];

const SEMESTER_SUGGESTIONS = ['Spring 2026', 'Summer 2026', 'Fall 2026', 'Spring 2027'];

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function CoverPageGeneratorPage() {
  const { user } = useAuth() || {};
  const previewCardRef = useRef(null);

  const [templateId, setTemplateId] = useState('assignment');
  const activeTemplate = COVER_TEMPLATES[templateId] || COVER_TEMPLATE_LIST[0];

  const [formsByTemplate, setFormsByTemplate] = useState(() => {
    const saved = loadSavedCoverPrefs();
    const today = todayIso();
    return {
      assignment: {
        ...COVER_TEMPLATES.assignment.getInitialData({
          department: saved.department || COVER_TEMPLATES.assignment.defaultDepartment,
        }),
        // null means "not edited or cleared yet; allow auth user fallback"
        studentName: saved.studentName ?? null,
        studentId: saved.studentId ?? null,
        submissionDate: today,
      },
      lab_report: {
        ...COVER_TEMPLATES.lab_report.getInitialData({
          department: saved.department || COVER_TEMPLATES.lab_report.defaultDepartment,
        }),
        members: [
          { name: saved.studentName ?? null, studentId: saved.studentId ?? null },
          { name: '', studentId: '' },
          { name: '', studentId: '' },
          { name: '', studentId: '' },
        ],
        experimentDate: today,
        submissionDate: today,
      },
    };
  });

  const [departmentSuggestions, setDepartmentSuggestions] = useState(NSU_DEPARTMENTS_SUGGESTIONS);
  const [facultySuggestions, setFacultySuggestions] = useState([]);
  const [errors, setErrors] = useState({});
  const [showErrors, setShowErrors] = useState(false);
  const [exporting, setExporting] = useState(''); // '' | 'pdf' | 'jpg'
  const [statusMessage, setStatusMessage] = useState('');
  const [prefsCleared, setPrefsCleared] = useState(false);

  // Gracefully fetch optional department/faculty autocomplete from existing backend apps
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/pabx/departments/', { credentials: 'include', signal: controller.signal })
      .then((res) => (res.ok ? res.json() : []))
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) {
          const merged = new Set([
            ...NSU_DEPARTMENTS_SUGGESTIONS,
            ...rows.map((r) => r.name).filter(Boolean),
          ]);
          setDepartmentSuggestions([...merged]);
        }
      })
      .catch(() => {});

    fetch('/api/faculty-hours/', { credentials: 'include', signal: controller.signal })
      .then((res) => (res.ok ? res.json() : []))
      .then((rows) => {
        const list = Array.isArray(rows) ? rows : rows?.results || [];
        if (list.length > 0) {
          const names = list
            .map((f) => (f.initial ? `${f.name} [${f.initial}]` : f.name))
            .filter(Boolean);
          setFacultySuggestions([...new Set(names)]);
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  // Resolve effective form values (explicit user input -> saved pref -> auth profile fallback)
  const rawForm = formsByTemplate[templateId];
  const currentForm = useMemo(() => {
    const uName = user?.name || '';
    const uId = user?.student_id || '';
    if (templateId === 'assignment') {
      return {
        ...rawForm,
        studentName: rawForm.studentName ?? uName,
        studentId: rawForm.studentId ?? uId,
      };
    }
    return {
      ...rawForm,
      members: rawForm.members.map((m, idx) =>
        idx === 0
          ? {
              name: m.name ?? uName,
              studentId: m.studentId ?? uId,
            }
          : m
      ),
    };
  }, [rawForm, templateId, user]);

  const savedStudentName =
    templateId === 'assignment' ? currentForm.studentName : currentForm.members?.[0]?.name || '';
  const savedStudentId =
    templateId === 'assignment' ? currentForm.studentId : currentForm.members?.[0]?.studentId || '';
  const hasSavedPrefs =
    !prefsCleared && Boolean(savedStudentName || savedStudentId || currentForm.department);

  // Sync studentName, studentId, and department to browser localStorage
  useEffect(() => {
    if (prefsCleared) return;
    if (savedStudentName || savedStudentId || currentForm.department) {
      saveCoverPrefs({
        studentName: savedStudentName,
        studentId: savedStudentId,
        department: currentForm.department,
      });
    }
  }, [prefsCleared, savedStudentName, savedStudentId, currentForm.department]);

  const previewFilename = useMemo(
    () => buildCoverFilename(activeTemplate, currentForm, 'pdf'),
    [activeTemplate, currentForm]
  );

  function updateField(field, value) {
    setPrefsCleared(false);
    setFormsByTemplate((prev) => ({
      ...prev,
      [templateId]: {
        ...prev[templateId],
        [field]: value,
      },
    }));
    if (showErrors) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
  }

  function updateMember(index, key, value) {
    setPrefsCleared(false);
    setFormsByTemplate((prev) => {
      const members = [...prev.lab_report.members];
      members[index] = { ...members[index], [key]: value };
      return {
        ...prev,
        lab_report: {
          ...prev.lab_report,
          members,
        },
      };
    });
    if (showErrors) {
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy.members;
        return copy;
      });
    }
  }

  function addMemberRow() {
    setFormsByTemplate((prev) => {
      if (prev.lab_report.members.length >= 8) return prev;
      return {
        ...prev,
        lab_report: {
          ...prev.lab_report,
          members: [...prev.lab_report.members, { name: '', studentId: '' }],
        },
      };
    });
  }

  function removeMemberRow(index) {
    setFormsByTemplate((prev) => {
      if (prev.lab_report.members.length <= 1) return prev;
      return {
        ...prev,
        lab_report: {
          ...prev.lab_report,
          members: prev.lab_report.members.filter((_, idx) => idx !== index),
        },
      };
    });
  }

  function handleSwitchTemplate(nextId) {
    setTemplateId(nextId);
    setErrors({});
    setShowErrors(false);
    setStatusMessage('');
  }

  function handleClearSavedInfo() {
    clearSavedCoverPrefs();
    setPrefsCleared(true);
    setFormsByTemplate((prev) => ({
      assignment: {
        ...prev.assignment,
        studentName: '',
        studentId: '',
        department: COVER_TEMPLATES.assignment.defaultDepartment,
      },
      lab_report: {
        ...prev.lab_report,
        department: COVER_TEMPLATES.lab_report.defaultDepartment,
        members: prev.lab_report.members.map((m, idx) =>
          idx === 0 ? { name: '', studentId: '' } : m
        ),
      },
    }));
    setStatusMessage('Cleared saved student name, ID, and department.');
  }

  async function handleDownload(format) {
    const validationErrors = validateCoverForm(templateId, currentForm);
    setErrors(validationErrors);
    setShowErrors(true);
    setStatusMessage('');

    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    const filename = buildCoverFilename(activeTemplate, currentForm, format);
    setExporting(format);
    try {
      if (format === 'pdf') {
        const { downloadCoverPdf } = await import('../exportPdf');
        await downloadCoverPdf(activeTemplate, currentForm, filename);
        setStatusMessage(`Downloaded ${filename} (A4 vector PDF with selectable text).`);
      } else {
        const { downloadCoverJpg } = await import('../exportJpg');
        await downloadCoverJpg(activeTemplate, currentForm, filename);
        setStatusMessage(`Downloaded ${filename} (High-DPI A4 JPG image).`);
      }
    } catch (err) {
      setErrors({ export: err.message || 'Export failed. Please try again.' });
    } finally {
      setExporting('');
    }
  }

  const errorList = Object.values(errors);

  return (
    <AppShell>
      <div className="cover-page">
        <header className="cover-header">
          <div className="cover-header-copy">
            <span className="cover-eyebrow">North South University · Document Studio</span>
            <h1 className="cover-title">Cover Page Generator</h1>
            <p className="cover-subtitle">
              Choose an official NSU template, fill in your course details, inspect the live A4 sheet, and export as selectable-text PDF or high-resolution JPG.
            </p>
          </div>
          <div className="cover-header-actions">
            {hasSavedPrefs && (
              <span className="cover-saved-badge" title="Saved automatically in browser storage">
                <BookmarkCheck size={15} aria-hidden="true" />
                <span>Saved info active</span>
              </span>
            )}
            <button
              type="button"
              className="cover-clear-btn"
              onClick={handleClearSavedInfo}
              title="Clear remembered student name, ID, and department"
            >
              <Eraser size={15} aria-hidden="true" />
              <span>Clear saved info</span>
            </button>
          </div>
        </header>

        {/* Step 1: Template Selector */}
        <section className="cover-template-bar" aria-label="Choose cover page template">
          {COVER_TEMPLATE_LIST.map((tpl) => {
            const selected = tpl.id === templateId;
            return (
              <button
                key={tpl.id}
                type="button"
                className={`cover-template-card ${selected ? 'cover-active' : ''}`}
                onClick={() => handleSwitchTemplate(tpl.id)}
                aria-pressed={selected}
              >
                <div className="cover-template-icon">
                  <FileText size={20} aria-hidden="true" />
                </div>
                <div className="cover-template-copy">
                  <span className="cover-template-name">{tpl.name}</span>
                  <span className="cover-template-desc">{tpl.description}</span>
                </div>
              </button>
            );
          })}
        </section>

        {/* Responsive Workspace: Form Left + Live A4 Preview Right */}
        <div className="cover-workspace">
          <form
            className="cover-form-card"
            onSubmit={(e) => {
              e.preventDefault();
              handleDownload('pdf');
            }}
            noValidate
          >
            <div className="cover-card-head">
              <h2 className="cover-card-title">{activeTemplate.name} Details</h2>
              <button
                type="button"
                className="cover-mobile-jump"
                onClick={() => previewCardRef.current?.scrollIntoView({ behavior: 'smooth' })}
              >
                <Eye size={15} aria-hidden="true" />
                <span>Jump to Preview</span>
              </button>
            </div>

            {showErrors && errorList.length > 0 && (
              <div className="cover-alert cover-alert-error" role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <div>
                  <strong>Please fix the highlighted fields:</strong>
                  <ul className="cover-error-list">
                    {errorList.map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {statusMessage && (
              <div className="cover-alert cover-alert-success" role="status">
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>{statusMessage}</span>
              </div>
            )}

            {/* Common Academic Details */}
            <div className="cover-section-label">Department &amp; Course Information</div>
            <div className="cover-field-grid">
              <div className="cover-field cover-span-2">
                <label className="cover-label" htmlFor="cover-department">
                  Department <span className="cover-req">*</span>
                </label>
                <input
                  id="cover-department"
                  list="cover-dept-options"
                  className={`cover-input ${errors.department ? 'cover-input-err' : ''}`}
                  value={currentForm.department}
                  onChange={(e) => updateField('department', e.target.value)}
                  placeholder="Department of Electrical & Computer Engineering"
                />
              </div>

              <div className="cover-field">
                <label className="cover-label" htmlFor="cover-course-code">
                  Course Code <span className="cover-req">*</span>
                </label>
                <input
                  id="cover-course-code"
                  className={`cover-input ${errors.courseCode ? 'cover-input-err' : ''}`}
                  value={currentForm.courseCode}
                  onChange={(e) => updateField('courseCode', e.target.value)}
                  placeholder={templateId === 'lab_report' ? 'CSE231L' : 'CSE327'}
                />
              </div>

              <div className="cover-field">
                <label className="cover-label" htmlFor="cover-section">
                  Section <span className="cover-req">*</span>
                </label>
                <input
                  id="cover-section"
                  className={`cover-input ${errors.section ? 'cover-input-err' : ''}`}
                  value={currentForm.section}
                  onChange={(e) => updateField('section', e.target.value)}
                  placeholder="e.g., 1"
                />
              </div>

              <div className="cover-field cover-span-2">
                <label className="cover-label" htmlFor="cover-course-title">
                  Course Title <span className="cover-opt">(Optional)</span>
                </label>
                <input
                  id="cover-course-title"
                  className="cover-input"
                  value={currentForm.courseTitle}
                  onChange={(e) => updateField('courseTitle', e.target.value)}
                  placeholder={
                    templateId === 'lab_report'
                      ? 'Digital Logic Design Lab'
                      : 'Software Engineering'
                  }
                />
              </div>

              <div className="cover-field">
                <label className="cover-label" htmlFor="cover-faculty">
                  {templateId === 'lab_report' ? 'Faculty Name' : 'Submitted To (Faculty)'}{' '}
                  <span className="cover-req">*</span>
                </label>
                <input
                  id="cover-faculty"
                  list="cover-faculty-options"
                  className={`cover-input ${errors.facultyName ? 'cover-input-err' : ''}`}
                  value={currentForm.facultyName}
                  onChange={(e) => updateField('facultyName', e.target.value)}
                  placeholder="Dr. / Faculty Name"
                />
              </div>

              <div className="cover-field">
                <label className="cover-label" htmlFor="cover-semester">
                  Semester <span className="cover-opt">(Optional)</span>
                </label>
                <input
                  id="cover-semester"
                  list="cover-semester-options"
                  className="cover-input"
                  value={currentForm.semester}
                  onChange={(e) => updateField('semester', e.target.value)}
                  placeholder="e.g., Fall 2026"
                />
              </div>
            </div>

            {templateId === 'assignment' ? (
              <>
                <div className="cover-section-label">Assignment &amp; Student Details</div>
                <div className="cover-field-grid">
                  <div className="cover-field">
                    <label className="cover-label" htmlFor="cover-student-name">
                      Student Name <span className="cover-req">*</span>
                    </label>
                    <input
                      id="cover-student-name"
                      className={`cover-input ${errors.studentName ? 'cover-input-err' : ''}`}
                      value={currentForm.studentName}
                      onChange={(e) => updateField('studentName', e.target.value)}
                      placeholder="Full Name"
                    />
                  </div>

                  <div className="cover-field">
                    <label className="cover-label" htmlFor="cover-student-id">
                      Student ID <span className="cover-req">*</span>
                    </label>
                    <input
                      id="cover-student-id"
                      className={`cover-input ${errors.studentId ? 'cover-input-err' : ''}`}
                      value={currentForm.studentId}
                      onChange={(e) => updateField('studentId', e.target.value)}
                      placeholder="e.g., 2211234042"
                    />
                  </div>

                  <div className="cover-field">
                    <label className="cover-label" htmlFor="cover-assignment-number">
                      Assignment Number <span className="cover-opt">(Optional)</span>
                    </label>
                    <input
                      id="cover-assignment-number"
                      className="cover-input"
                      value={currentForm.assignmentNumber}
                      onChange={(e) => updateField('assignmentNumber', e.target.value)}
                      placeholder="e.g., 1"
                    />
                  </div>

                  <div className="cover-field">
                    <label className="cover-label" htmlFor="cover-submission-date">
                      Submission Date <span className="cover-req">*</span>
                    </label>
                    <input
                      id="cover-submission-date"
                      type="date"
                      className={`cover-input ${errors.submissionDate ? 'cover-input-err' : ''}`}
                      value={currentForm.submissionDate}
                      onChange={(e) => updateField('submissionDate', e.target.value)}
                    />
                  </div>

                  <div className="cover-field cover-span-2">
                    <label className="cover-label" htmlFor="cover-assignment-title">
                      Assignment Title <span className="cover-opt">(Optional)</span>
                    </label>
                    <input
                      id="cover-assignment-title"
                      className="cover-input"
                      value={currentForm.assignmentTitle}
                      onChange={(e) => updateField('assignmentTitle', e.target.value)}
                      placeholder="Leave blank to show standard ASSIGNMENT heading"
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="cover-section-label">Experiment &amp; Submission Details</div>
                <div className="cover-field-grid">
                  <div className="cover-field">
                    <label className="cover-label" htmlFor="cover-exp-number">
                      Experiment Number <span className="cover-req">*</span>
                    </label>
                    <input
                      id="cover-exp-number"
                      className={`cover-input ${errors.experimentNumber ? 'cover-input-err' : ''}`}
                      value={currentForm.experimentNumber}
                      onChange={(e) => updateField('experimentNumber', e.target.value)}
                      placeholder="e.g., 01"
                    />
                  </div>

                  <div className="cover-field">
                    <label className="cover-label" htmlFor="cover-group-number">
                      Group Number <span className="cover-opt">(Optional)</span>
                    </label>
                    <input
                      id="cover-group-number"
                      className="cover-input"
                      value={currentForm.groupNumber}
                      onChange={(e) => updateField('groupNumber', e.target.value)}
                      placeholder="e.g., 03"
                    />
                  </div>

                  <div className="cover-field cover-span-2">
                    <label className="cover-label" htmlFor="cover-exp-title">
                      Experiment Name <span className="cover-req">*</span>
                    </label>
                    <textarea
                      id="cover-exp-title"
                      rows={2}
                      className={`cover-input cover-textarea ${errors.experimentTitle ? 'cover-input-err' : ''}`}
                      value={currentForm.experimentTitle}
                      onChange={(e) => updateField('experimentTitle', e.target.value)}
                      placeholder="e.g., Study and Verification of Basic Logic Gates Using ICs"
                    />
                  </div>

                  <div className="cover-field">
                    <label className="cover-label" htmlFor="cover-exp-date">
                      Experiment Date <span className="cover-req">*</span>
                    </label>
                    <input
                      id="cover-exp-date"
                      type="date"
                      className={`cover-input ${errors.experimentDate ? 'cover-input-err' : ''}`}
                      value={currentForm.experimentDate}
                      onChange={(e) => updateField('experimentDate', e.target.value)}
                    />
                  </div>

                  <div className="cover-field">
                    <label className="cover-label" htmlFor="cover-lab-submission-date">
                      Date of Submission <span className="cover-req">*</span>
                    </label>
                    <input
                      id="cover-lab-submission-date"
                      type="date"
                      className={`cover-input ${errors.submissionDate ? 'cover-input-err' : ''}`}
                      value={currentForm.submissionDate}
                      onChange={(e) => updateField('submissionDate', e.target.value)}
                    />
                  </div>

                  <div className="cover-field cover-span-2">
                    <label className="cover-label" htmlFor="cover-submitted-to">
                      Submitted To (Lab Instructor / TA) <span className="cover-opt">(Optional)</span>
                    </label>
                    <input
                      id="cover-submitted-to"
                      list="cover-faculty-options"
                      className="cover-input"
                      value={currentForm.submittedTo}
                      onChange={(e) => updateField('submittedTo', e.target.value)}
                      placeholder="Lab Instructor or TA Name"
                    />
                  </div>
                </div>

                <div className="cover-members-head">
                  <span className="cover-section-label">
                    Group Members ({currentForm.members.length}) <span className="cover-req">*</span>
                  </span>
                  <button
                    type="button"
                    className="cover-add-member-btn"
                    onClick={addMemberRow}
                    disabled={currentForm.members.length >= 8}
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>Add Member</span>
                  </button>
                </div>

                <div className="cover-members-list">
                  {currentForm.members.map((member, idx) => (
                    <div key={idx} className="cover-member-row">
                      <span className="cover-member-serial">{idx + 1}.</span>
                      <input
                        type="text"
                        className={`cover-input ${errors.members ? 'cover-input-err' : ''}`}
                        value={member.name}
                        onChange={(e) => updateMember(idx, 'name', e.target.value)}
                        placeholder={`Member ${idx + 1} Name`}
                        aria-label={`Group member ${idx + 1} name`}
                      />
                      <input
                        type="text"
                        className={`cover-input ${errors.members ? 'cover-input-err' : ''}`}
                        value={member.studentId}
                        onChange={(e) => updateMember(idx, 'studentId', e.target.value)}
                        placeholder="Student ID"
                        aria-label={`Group member ${idx + 1} student ID`}
                      />
                      <button
                        type="button"
                        className="cover-remove-member-btn"
                        onClick={() => removeMemberRow(idx)}
                        disabled={currentForm.members.length <= 1}
                        aria-label={`Remove group member ${idx + 1}`}
                        title="Remove row"
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="cover-export-footer">
              <div className="cover-filename-chip" title={previewFilename}>
                Output file: <code>{previewFilename}</code>
              </div>
              <div className="cover-download-btns">
                <button
                  type="submit"
                  className="cover-btn cover-btn-primary"
                  disabled={Boolean(exporting)}
                >
                  <Download size={16} aria-hidden="true" />
                  <span>{exporting === 'pdf' ? 'Generating PDF...' : 'Download PDF'}</span>
                </button>
                <button
                  type="button"
                  className="cover-btn cover-btn-secondary"
                  disabled={Boolean(exporting)}
                  onClick={() => handleDownload('jpg')}
                >
                  <FileImage size={16} aria-hidden="true" />
                  <span>{exporting === 'jpg' ? 'Generating JPG...' : 'Download JPG'}</span>
                </button>
              </div>
            </div>

            <datalist id="cover-dept-options">
              {departmentSuggestions.map((dept) => (
                <option key={dept} value={dept} />
              ))}
            </datalist>
            <datalist id="cover-faculty-options">
              {facultySuggestions.map((fac) => (
                <option key={fac} value={fac} />
              ))}
            </datalist>
            <datalist id="cover-semester-options">
              {SEMESTER_SUGGESTIONS.map((sem) => (
                <option key={sem} value={sem} />
              ))}
            </datalist>
          </form>

          {/* Live A4 Preview Column */}
          <aside className="cover-preview-column" ref={previewCardRef}>
            <div className="cover-preview-card">
              <div className="cover-preview-bar">
                <div>
                  <span className="cover-preview-badge">Live A4 Preview</span>
                  <span className="cover-preview-dim">210 × 297 mm · 1 Page</span>
                </div>
                <div className="cover-preview-quick-btns">
                  <button
                    type="button"
                    className="cover-quick-btn"
                    disabled={Boolean(exporting)}
                    onClick={() => handleDownload('pdf')}
                    title="Download A4 PDF"
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    className="cover-quick-btn"
                    disabled={Boolean(exporting)}
                    onClick={() => handleDownload('jpg')}
                    title="Download High-DPI JPG"
                  >
                    <FileImage size={14} aria-hidden="true" />
                    <span>JPG</span>
                  </button>
                </div>
              </div>

              <A4Preview template={activeTemplate} formData={currentForm} />
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
