import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  FileJson,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  deleteProgram,
  fetchProgramCurriculum,
  fetchPrograms,
  importCurriculum,
  updateProgram,
} from '../cgpaApi';
import { curriculumTemplate, formatCredits, looksLikeJson } from '../cgpaUtils';

const KIND_OPTIONS = [
  ['core', 'Core'],
  ['ged', 'GED'],
  ['math_science', 'Math & Science'],
  ['major_elective', 'Major elective'],
  ['capstone', 'Capstone'],
  ['open_credit', 'Open credit'],
  ['other', 'Other'],
];

const DEGREE_TYPES = [
  ['bsc', 'B.Sc.'],
  ['bba', 'B.B.A.'],
  ['ba', 'B.A.'],
  ['bss', 'B.S.S.'],
  ['pharmd', 'Pharm.D.'],
  ['other', 'Other'],
];

/** Codes typed into a box: split on commas / whitespace / newlines. */
function parseCodes(text) {
  return String(text || '')
    .split(/[\s,;]+/)
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);
}

function emptyForm() {
  return {
    code: '',
    name: '',
    id_prefix: '',
    degree_type: 'bsc',
    total_credits: '',
    catalog_year: '',
    department: '',
    source_url: '',
    notes: '',
    is_active: true,
    requirements: [
      { name: 'Core Courses', kind: 'core', required_credits: '', courses: '' },
      { name: 'Open Credit', kind: 'open_credit', required_credits: '', courses: '' },
    ],
  };
}

function formFromPayload(payload) {
  const program = payload?.program || {};
  const coursesByBucket = {};
  for (const course of payload?.courses || []) {
    const bucket = course.requirement || '';
    coursesByBucket[bucket] = coursesByBucket[bucket] || [];
    coursesByBucket[bucket].push(course.code);
  }
  return {
    code: program.code || '',
    name: program.name || '',
    id_prefix: program.id_prefix || '',
    degree_type: program.degree_type || 'bsc',
    total_credits: program.total_credits ?? '',
    catalog_year: program.catalog_year || '',
    department: program.department || '',
    source_url: payload?.source_url || '',
    notes: program.notes || '',
    is_active: program.is_active !== false,
    requirements: (payload?.requirements || []).map((row) => ({
      name: row.name || '',
      kind: row.kind || 'other',
      required_credits: row.required_credits ?? '',
      courses: (coursesByBucket[row.name] || []).join(', '),
    })),
  };
}

function buildPayload(form, sourceUrl) {
  const requirements = form.requirements
    .filter((row) => row.name.trim())
    .map((row, index) => ({
      name: row.name.trim(),
      kind: row.kind,
      required_credits: Number(row.required_credits) || 0,
      sort_order: index + 1,
      courses: parseCodes(row.courses),
    }));
  const creditsTotal = requirements.reduce((sum, row) => sum + row.required_credits, 0);
  return {
    source_url: sourceUrl || form.source_url || '',
    program: {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      id_prefix: String(form.id_prefix || '').trim(),
      degree_type: form.degree_type,
      total_credits: Number(form.total_credits) || creditsTotal,
      catalog_year: form.catalog_year.trim(),
      department: form.department.trim(),
    },
    requirements,
  };
}

/**
 * Admin-only: add or replace a degree program's curriculum.
 *
 * Three ways in:
 *  - the guided form (default): program details, one row per requirement
 *    bucket, and a comma-separated course-code box per bucket. Unknown codes
 *    are created in the catalog automatically, so a full curriculum does not
 *    need to be entered into Django admin first.
 *  - plain text: paste the curriculum copied from the university website and
 *    the server reads the sections and course codes out of it.
 *  - the JSON tab: paste the whole document, for bulk edits or a file that
 *    already exists.
 *
 * Validation happens server-side and is reported before anything is written.
 */
export default function CurriculumAdminPanel({ onImported }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('form'); // 'form' | 'text' | 'json'
  const [programs, setPrograms] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [plainText, setPlainText] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [loadedCode, setLoadedCode] = useState('');
  const [confirmDelete, setConfirmDelete] = useState('');
  const [listBusy, setListBusy] = useState('');
  const [prefixDrafts, setPrefixDrafts] = useState({});
  const [prefixBusy, setPrefixBusy] = useState('');
  const [notice, setNotice] = useState('');

  const loadPrograms = useCallback((signal) => {
    return fetchPrograms({ signal })
      .then((data) => setPrograms(Array.isArray(data?.results) ? data.results : []))
      .catch(() => setPrograms([]));
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    loadPrograms(controller.signal);
    return () => controller.abort();
  }, [open, loadPrograms]);

  const pasteState = useMemo(() => {
    if (!jsonText.trim()) return 'empty';
    return looksLikeJson(jsonText) ? 'json' : 'invalid';
  }, [jsonText]);

  const creditTotal = useMemo(
    () =>
      form.requirements.reduce(
        (sum, row) => sum + (Number(row.required_credits) || 0),
        0
      ),
    [form.requirements]
  );

  const courseTotal = useMemo(
    () => form.requirements.reduce((sum, row) => sum + parseCodes(row.courses).length, 0),
    [form.requirements]
  );

  function reset() {
    setForm(emptyForm());
    setPlainText('');
    setJsonText('');
    setError('');
    setNotice('');
    setResult(null);
    setLoadedCode('');
    setConfirmDelete(false);
  }

  function updateForm(patch) {
    setForm((current) => ({ ...current, ...patch }));
    setResult(null);
  }

  function updateRequirement(index, patch) {
    setForm((current) => ({
      ...current,
      requirements: current.requirements.map((row, i) =>
        i === index ? { ...row, ...patch } : row
      ),
    }));
    setResult(null);
  }

  function addRequirement() {
    setForm((current) => ({
      ...current,
      requirements: [
        ...current.requirements,
        { name: '', kind: 'core', required_credits: '', courses: '' },
      ],
    }));
    setResult(null);
  }

  function removeRequirement(index) {
    setForm((current) => ({
      ...current,
      requirements: current.requirements.filter((_, i) => i !== index),
    }));
    setResult(null);
  }

  function currentPayload() {
    if (mode === 'json') {
      return { curriculum: jsonText, sourceUrl: form.source_url };
    }
    if (mode === 'text') {
      return { text: plainText, sourceUrl: form.source_url };
    }
    return { curriculum: buildPayload(form, form.source_url), sourceUrl: form.source_url };
  }

  const canSubmit =
    mode === 'json'
      ? Boolean(jsonText.trim() || form.source_url.trim())
      : mode === 'text'
        ? Boolean(plainText.trim() || form.source_url.trim())
        : Boolean(form.code.trim() && form.name.trim() && courseTotal > 0);

  async function handleValidate() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const { curriculum, text, sourceUrl } = currentPayload();
      const data = await importCurriculum({ sourceUrl, curriculum, text, dryRun: true });
      setResult({ ...data, confirmed: false });
    } catch (err) {
      setError(err.message || 'Could not validate this curriculum.');
    } finally {
      setBusy(false);
    }
  }

  async function handleImport() {
    setBusy(true);
    setError('');
    try {
      const { curriculum, text, sourceUrl } = currentPayload();
      const data = await importCurriculum({ sourceUrl, curriculum, text, dryRun: false });
      setResult({ ...data, confirmed: true });
      onImported?.(data);
    } catch (err) {
      setError(err.message || 'Could not save this curriculum.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLoad(code) {
    setLoadedCode(code);
    setConfirmDelete(false);
    setNotice('');
    if (!code) return;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const payload = await fetchProgramCurriculum(code);
      setForm(formFromPayload(payload));
      setJsonText(JSON.stringify(payload, null, 2));
    } catch (err) {
      setError(err.message || 'Could not load that curriculum.');
    } finally {
      setBusy(false);
    }
  }

  async function handleEdit(code) {
    setMode('form');
    await handleLoad(code);
    document.getElementById('cga-admin-code')?.focus();
  }

  async function handleDelete(program) {
    setListBusy(program.code);
    setError('');
    setNotice('');
    try {
      const data = await deleteProgram(program.code);
      setNotice(data?.detail || `${program.code} deleted.`);
      if (loadedCode === program.code) reset();
      await loadPrograms();
      onImported?.();
    } catch (err) {
      setError(err.message || 'Could not delete that program.');
    } finally {
      setListBusy('');
      setConfirmDelete('');
    }
  }

  async function handleToggleActive(program) {
    setListBusy(program.code);
    setError('');
    setNotice('');
    try {
      await updateProgram(program.code, { is_active: !program.is_active });
      setNotice(
        `${program.code} ${program.is_active ? 'deactivated' : 'reactivated'}.`
      );
      await loadPrograms();
    } catch (err) {
      setError(err.message || 'Could not change that program.');
    } finally {
      setListBusy('');
    }
  }

  /** The department code (last two NSU ID digits) of one program. */
  function codeFor(program) {
    return prefixDrafts[program.code] ?? program.id_prefix ?? '';
  }

  function updateCode(program, value) {
    setPrefixDrafts((current) => ({ ...current, [program.code]: value }));
    setNotice('');
  }

  async function handleSaveCode(program) {
    const value = String(codeFor(program) || '').trim();
    setPrefixBusy(program.code);
    setError('');
    setNotice('');
    try {
      await updateProgram(program.code, { id_prefix: value });
      setPrefixDrafts((current) => {
        const next = { ...current };
        delete next[program.code];
        return next;
      });
      setNotice(
        value
          ? `Students whose NSU ID ends in ${value} now get ${program.code}.`
          : `Automatic assignment turned off for ${program.code}.`
      );
      await loadPrograms();
      onImported?.();
    } catch (err) {
      setError(err.message || 'Could not change that department code.');
    } finally {
      setPrefixBusy('');
    }
  }

  return (
    <section className="cga-card cga-admin" aria-labelledby="cga-admin-title">
      <header className="cga-card-head">
        <div>
          <h2 className="cga-card-title" id="cga-admin-title">
            <FileJson size={18} aria-hidden="true" /> Curriculum admin
          </h2>
          <p className="cga-card-sub">
            Add a degree program, or replace the curriculum of an existing one. Students see the
            change immediately.
          </p>
        </div>
        <button
          type="button"
          className="cga-btn cga-btn-secondary cga-btn-sm"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="cga-admin-body"
        >
          {open ? 'Hide' : 'Open'}
        </button>
      </header>

      {open && (
        <div className="cga-admin-body" id="cga-admin-body">
          <div className="cga-admin-tools">
            <div className="cga-admin-modes" role="group" aria-label="Input method">
              <button
                type="button"
                className={`cga-admin-mode ${mode === 'form' ? 'cga-admin-mode-active' : ''}`}
                aria-pressed={mode === 'form'}
                onClick={() => setMode('form')}
              >
                Guided form
              </button>
              <button
                type="button"
                className={`cga-admin-mode ${mode === 'text' ? 'cga-admin-mode-active' : ''}`}
                aria-pressed={mode === 'text'}
                onClick={() => setMode('text')}
              >
                Paste text
              </button>
              <button
                type="button"
                className={`cga-admin-mode ${mode === 'json' ? 'cga-admin-mode-active' : ''}`}
                aria-pressed={mode === 'json'}
                onClick={() => setMode('json')}
              >
                Paste JSON
              </button>
            </div>
            <div className="cga-field cga-admin-load">
              <label className="cga-label" htmlFor="cga-admin-link">
                <Link2 size={14} aria-hidden="true" /> Official curriculum link
              </label>
              <input
                id="cga-admin-link"
                type="url"
                className="cga-input"
                value={form.source_url}
                onChange={(event) => updateForm({ source_url: event.target.value })}
                placeholder="https://www.northsouth.edu/…"
                disabled={busy}
              />
            </div>
            <div className="cga-field cga-admin-load">
              <label className="cga-label" htmlFor="cga-admin-existing">
                <ClipboardPaste size={14} aria-hidden="true" /> Load existing
              </label>
              <select
                id="cga-admin-existing"
                className="cga-input"
                value={loadedCode}
                onChange={(event) => handleLoad(event.target.value)}
                disabled={busy}
              >
                <option value="">New curriculum</option>
                {programs.map((program) => (
                  <option key={program.id} value={program.code}>
                    {program.code} — {program.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {programs.length > 0 && (
            <div className="cga-admin-programs cga-admin-codes">
              <div className="cga-admin-buckets-head">
                <h3 className="cga-admin-buckets-title">Department codes</h3>
                <span className="cga-muted">Last two digits of the NSU student ID</span>
              </div>
              <p className="cga-label-hint">
                A student whose ID ends in one of these codes is assigned that program and its
                department automatically. Change a code here to point those students at a different
                department. Each code can belong to only one program.
              </p>
              <ul className="cga-admin-code-list">
                {programs.map((program) => (
                  <li className="cga-admin-code-row" key={`code-${program.id}`}>
                    <div className="cga-admin-code-main">
                      <span className="cga-admin-program-code">{program.code}</span>
                      <span className="cga-admin-program-name">
                        {program.department_name || program.name}
                      </span>
                      {!program.is_active && (
                        <span className="cga-admin-program-meta">inactive</span>
                      )}
                    </div>
                    <input
                      className="cga-input cga-admin-code-input"
                      aria-label={`Department code for ${program.code}`}
                      inputMode="numeric"
                      maxLength={2}
                      value={codeFor(program)}
                      onChange={(event) => updateCode(program, event.target.value)}
                      placeholder="—"
                      disabled={busy || Boolean(prefixBusy)}
                    />
                    <button
                      type="button"
                      className="cga-btn cga-btn-secondary cga-btn-sm"
                      onClick={() => handleSaveCode(program)}
                      disabled={
                        busy ||
                        Boolean(prefixBusy) ||
                        codeFor(program).trim() === (program.id_prefix || '')
                      }
                    >
                      {prefixBusy === program.code ? 'Saving…' : 'Save'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {programs.length > 0 && (
            <div className="cga-admin-programs">
              <div className="cga-admin-buckets-head">
                <h3 className="cga-admin-buckets-title">Existing programs</h3>
                <span className="cga-muted">{programs.length} program{programs.length === 1 ? '' : 's'}</span>
              </div>
              <ul className="cga-admin-program-list">
                {programs.map((program) => (
                  <li
                    className={`cga-admin-program ${program.is_active ? '' : 'cga-admin-program-off'}`}
                    key={program.id}
                  >
                    <div className="cga-admin-program-main">
                      <span className="cga-admin-program-code">{program.code}</span>
                      <span className="cga-admin-program-name">{program.name}</span>
                      <span className="cga-admin-program-meta">
                        {formatCredits(program.total_credits)} cr ·{' '}
                        {program.curriculum_course_count} course
                        {program.curriculum_course_count === 1 ? '' : 's'}
                        {program.is_active ? '' : ' · inactive'}
                      </span>
                    </div>
                    <div className="cga-admin-program-actions">
                      <button
                        type="button"
                        className="cga-btn cga-btn-ghost cga-btn-sm"
                        onClick={() => handleEdit(program.code)}
                        disabled={busy || Boolean(listBusy)}
                      >
                        <Pencil size={14} aria-hidden="true" /> Edit
                      </button>
                      <button
                        type="button"
                        className="cga-btn cga-btn-ghost cga-btn-sm"
                        onClick={() => handleToggleActive(program)}
                        disabled={busy || Boolean(listBusy)}
                      >
                        {listBusy === program.code
                          ? 'Saving…'
                          : program.is_active
                            ? 'Deactivate'
                            : 'Reactivate'}
                      </button>
                      {confirmDelete === program.code ? (
                        <>
                          <button
                            type="button"
                            className="cga-btn cga-btn-danger cga-btn-sm"
                            onClick={() => handleDelete(program)}
                            disabled={busy || Boolean(listBusy)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            {listBusy === program.code ? 'Deleting…' : 'Delete permanently'}
                          </button>
                          <button
                            type="button"
                            className="cga-btn cga-btn-ghost cga-btn-sm"
                            onClick={() => setConfirmDelete('')}
                            disabled={busy || Boolean(listBusy)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="cga-btn cga-btn-ghost cga-btn-sm"
                          onClick={() => setConfirmDelete(program.code)}
                          disabled={busy || Boolean(listBusy)}
                        >
                          <Trash2 size={14} aria-hidden="true" /> Delete
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              <p className="cga-label-hint">
                Edit loads a program into the form below. Delete removes the program and its
                curriculum; programs students have declared must be deactivated instead.
              </p>
            </div>
          )}

          {mode === 'form' ? (
            <div className="cga-admin-form">
              <div className="cga-admin-grid cga-admin-grid-3">
                <div className="cga-field">
                  <label className="cga-label" htmlFor="cga-admin-code">
                    Program code
                  </label>
                  <input
                    id="cga-admin-code"
                    className="cga-input"
                    value={form.code}
                    onChange={(event) => updateForm({ code: event.target.value })}
                    placeholder="BSCSE"
                    disabled={busy}
                  />
                </div>
                <div className="cga-field">
                  <label className="cga-label" htmlFor="cga-admin-id-prefix">
                    Department code
                  </label>
                  <input
                    id="cga-admin-id-prefix"
                    className="cga-input"
                    inputMode="numeric"
                    maxLength={2}
                    value={form.id_prefix}
                    onChange={(event) => updateForm({ id_prefix: event.target.value })}
                    placeholder="42"
                    disabled={busy}
                  />
                  <span className="cga-label-hint">
                    The last two digits of an NSU student ID. Students whose ID ends in these
                    digits are assigned this program and department automatically, e.g. 42 selects
                    BSCSE. Leave blank to turn the automatic assignment off.
                  </span>
                </div>
                <div className="cga-field">
                  <label className="cga-label" htmlFor="cga-admin-degree">
                    Degree type
                  </label>
                  <select
                    id="cga-admin-degree"
                    className="cga-input"
                    value={form.degree_type}
                    onChange={(event) => updateForm({ degree_type: event.target.value })}
                    disabled={busy}
                  >
                    {DEGREE_TYPES.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cga-field">
                <label className="cga-label" htmlFor="cga-admin-name">
                  Program name
                </label>
                <input
                  id="cga-admin-name"
                  className="cga-input"
                  value={form.name}
                  onChange={(event) => updateForm({ name: event.target.value })}
                  placeholder="B.Sc. in Computer Science and Engineering"
                  disabled={busy}
                />
              </div>

              <div className="cga-admin-grid cga-admin-grid-3">
                <div className="cga-field">
                  <label className="cga-label" htmlFor="cga-admin-credits">
                    Total credits
                  </label>
                  <input
                    id="cga-admin-credits"
                    type="number"
                    min="1"
                    className="cga-input"
                    value={form.total_credits}
                    onChange={(event) => updateForm({ total_credits: event.target.value })}
                    placeholder={creditTotal ? String(creditTotal) : '130'}
                    disabled={busy}
                  />
                  <span className="cga-label-hint">
                    Leave blank to use the bucket total ({formatCredits(creditTotal)})
                  </span>
                </div>
                <div className="cga-field">
                  <label className="cga-label" htmlFor="cga-admin-year">
                    Catalog year
                  </label>
                  <input
                    id="cga-admin-year"
                    className="cga-input"
                    value={form.catalog_year}
                    onChange={(event) => updateForm({ catalog_year: event.target.value })}
                    placeholder="2024"
                    disabled={busy}
                  />
                </div>
                <div className="cga-field">
                  <label className="cga-label" htmlFor="cga-admin-dept">
                    Department
                  </label>
                  <input
                    id="cga-admin-dept"
                    className="cga-input"
                    value={form.department}
                    onChange={(event) => updateForm({ department: event.target.value })}
                    placeholder="Department of ECE"
                    disabled={busy}
                  />
                </div>
              </div>

              <div className="cga-admin-buckets">
                <div className="cga-admin-buckets-head">
                  <h3 className="cga-admin-buckets-title">Requirement buckets</h3>
                  <span className="cga-muted">
                    {formatCredits(creditTotal)} credits · {courseTotal} courses
                  </span>
                </div>

                {form.requirements.map((row, index) => (
                  <div className="cga-admin-bucket" key={index}>
                    <div className="cga-admin-bucket-row">
                      <input
                        className="cga-input"
                        aria-label={`Bucket ${index + 1} name`}
                        value={row.name}
                        onChange={(event) =>
                          updateRequirement(index, { name: event.target.value })
                        }
                        placeholder="Core Courses"
                        disabled={busy}
                      />
                      <select
                        className="cga-input"
                        aria-label={`Bucket ${index + 1} kind`}
                        value={row.kind}
                        onChange={(event) =>
                          updateRequirement(index, { kind: event.target.value })
                        }
                        disabled={busy}
                      >
                        {KIND_OPTIONS.map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <input
                        className="cga-input cga-admin-credits"
                        type="number"
                        min="0"
                        aria-label={`Bucket ${index + 1} credits`}
                        value={row.required_credits}
                        onChange={(event) =>
                          updateRequirement(index, { required_credits: event.target.value })
                        }
                        placeholder="credits"
                        disabled={busy}
                      />
                      <button
                        type="button"
                        className="cga-btn cga-btn-ghost cga-btn-sm"
                        onClick={() => removeRequirement(index)}
                        aria-label={`Remove bucket ${index + 1}`}
                        disabled={busy || form.requirements.length === 1}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                    <textarea
                      className="cga-input cga-admin-codes"
                      aria-label={`Courses in ${row.name || `bucket ${index + 1}`}`}
                      value={row.courses}
                      onChange={(event) =>
                        updateRequirement(index, { courses: event.target.value })
                      }
                      placeholder="CSE115, CSE215, CSE225 …"
                      rows={2}
                      spellCheck={false}
                      disabled={busy}
                    />
                  </div>
                ))}

                <button
                  type="button"
                  className="cga-btn cga-btn-secondary cga-btn-sm"
                  onClick={addRequirement}
                  disabled={busy}
                >
                  <Plus size={15} aria-hidden="true" /> Add bucket
                </button>
              </div>
            </div>
          ) : mode === 'text' ? (
            <div className="cga-field">
              <label className="cga-label" htmlFor="cga-admin-text">
                <Type size={14} aria-hidden="true" /> Curriculum text
              </label>
              <textarea
                id="cga-admin-text"
                className="cga-input cga-admin-textarea cga-admin-plaintext"
                value={plainText}
                onChange={(event) => {
                  setPlainText(event.target.value);
                  setResult(null);
                }}
                placeholder={
                  'B.Sc. in Computer Science and Engineering\n' +
                  'Total Credits: 130\n\n' +
                  'Core Courses (62 credits)\n' +
                  'CSE115  Introduction to Programming   3\n' +
                  'CSE215  Programming Language II       3'
                }
                rows={12}
                spellCheck={false}
                disabled={busy}
              />
              <p className="cga-label-hint">
                Copy the curriculum from the university page and paste it here. Each course line
                should start with its code (for example CSE115); section headings become buckets.
                You can review what was read before saving.
              </p>
            </div>
          ) : (
            <div className="cga-field">
              <label className="cga-label" htmlFor="cga-admin-json">
                <FileJson size={14} aria-hidden="true" /> Curriculum JSON
              </label>
              <textarea
                id="cga-admin-json"
                className="cga-input cga-admin-textarea"
                value={jsonText}
                onChange={(event) => {
                  setJsonText(event.target.value);
                  setResult(null);
                }}
                placeholder='{"program": {"code": "BSCSE", "name": "…", "total_credits": 130}, …}'
                rows={12}
                spellCheck={false}
                disabled={busy}
              />
              <div className="cga-admin-tools">
                <span className={`cga-admin-paste cga-admin-paste-${pasteState}`}>
                  {pasteState === 'json' && 'Looks like valid JSON'}
                  {pasteState === 'invalid' && 'This is not valid JSON yet'}
                  {pasteState === 'empty' &&
                    'Paste JSON here, or leave blank to fetch it from the link'}
                </span>
                <button
                  type="button"
                  className="cga-btn cga-btn-ghost cga-btn-sm"
                  onClick={() => {
                    setJsonText(JSON.stringify(curriculumTemplate(), null, 2));
                    setResult(null);
                  }}
                  disabled={busy}
                >
                  Insert template
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="cga-form-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" /> {error}
            </div>
          )}

          {notice && (
            <p className="cga-admin-notice" role="status">
              <CheckCircle2 size={15} aria-hidden="true" /> {notice}
            </p>
          )}

          {result?.summary && (
            <div className="cga-admin-report" role="status">
              <p className="cga-admin-report-head">
                <CheckCircle2 size={16} aria-hidden="true" />
                {result.imported ? 'Curriculum saved' : 'Curriculum is valid'}
                {result.summary.existing_program
                  ? ' — replacing an existing program'
                  : ' — new program'}
              </p>
              <p className="cga-admin-report-line">
                <strong>{result.summary.program.code}</strong> · {result.summary.program.name} ·{' '}
                {formatCredits(result.summary.program.total_credits)} credits ·{' '}
                {result.summary.course_count} courses mapped
              </p>
              <ul className="cga-admin-report-list">
                {result.summary.requirements.map((row) => (
                  <li key={row.name}>
                    <span>{row.name}</span>
                    <span className="cga-admin-report-kind">
                      {KIND_OPTIONS.find(([value]) => value === row.kind)?.[1] || row.kind}
                    </span>
                    <span className="cga-admin-report-credits">
                      {formatCredits(row.required_credits)} cr
                    </span>
                  </li>
                ))}
              </ul>
              {result.summary.new_courses?.length > 0 && (
                <p className="cga-admin-report-line">
                  <strong>{result.summary.new_courses.length}</strong> new course
                  {result.summary.new_courses.length === 1 ? '' : 's'} will be added to the
                  catalog: {result.summary.new_courses.join(', ')}
                </p>
              )}
              {result.summary.warnings?.length > 0 && (
                <div className="cga-admin-warnings">
                  {result.summary.warnings.map((warning) => (
                    <p className="cga-admin-warning" key={warning}>
                      <AlertTriangle size={14} aria-hidden="true" /> {warning}
                    </p>
                  ))}
                </div>
              )}
              {result.summary.source_url && (
                <p className="cga-admin-report-source">Source: {result.summary.source_url}</p>
              )}
            </div>
          )}

          <div className="cga-admin-actions">
            <button
              type="button"
              className="cga-btn cga-btn-secondary"
              onClick={handleValidate}
              disabled={busy || !canSubmit}
            >
              {busy ? 'Checking…' : 'Validate'}
            </button>
            <button
              type="button"
              className="cga-btn cga-btn-primary"
              onClick={handleImport}
              disabled={busy || !result?.valid || result?.imported}
            >
              <Upload size={15} aria-hidden="true" />
              {result?.imported ? 'Saved' : 'Save curriculum'}
            </button>
            <button type="button" className="cga-btn cga-btn-ghost" onClick={reset} disabled={busy}>
              Clear
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
