import React, { useEffect, useMemo, useState } from 'react';
import { GraduationCap, Search, X } from 'lucide-react';
import { fetchPrograms, saveProgramProfile } from '../cgpaApi';
import { formatCredits } from '../cgpaUtils';

/**
 * Choose the degree program whose curriculum progress should be measured.
 * Shown on the Degree Plan tab until a program is declared, and again when the
 * student wants to switch programs.
 */
export default function ProgramPicker({
  currentProgram = null,
  inferred = false,
  onSaved,
  onCancel = null,
}) {
  const [programs, setPrograms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCode, setSelectedCode] = useState(currentProgram?.code || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetchPrograms({ signal: controller.signal })
      .then((data) => {
        setPrograms(Array.isArray(data?.results) ? data.results : []);
        setLoadError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load degree programs.');
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return programs;
    return programs.filter(
      (program) =>
        String(program.code || '').toLowerCase().includes(query) ||
        String(program.name || '').toLowerCase().includes(query)
    );
  }, [programs, search]);

  async function handleSave() {
    if (!selectedCode) {
      setError('Choose a degree program first.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const profile = await saveProgramProfile({ programCode: selectedCode });
      onSaved?.(profile);
    } catch (err) {
      setError(err.message || 'Could not save your degree program.');
      setSaving(false);
    }
  }

  return (
    <section className="cga-card cga-picker" aria-labelledby="cga-picker-title">
      <header className="cga-card-head">
        <div>
          <h2 className="cga-card-title" id="cga-picker-title">
            <GraduationCap size={18} aria-hidden="true" /> Choose your degree
          </h2>
          <p className="cga-card-sub">
            {inferred
              ? 'We set this from your NSU student ID, whose last two digits identify your program. Change it below if that is not right.'
              : 'Your curriculum decides which courses count toward graduation. Pick the program you are enrolled in — you can change it later.'}
          </p>
        </div>
        {onCancel && (
          <button
            type="button"
            className="cga-modal-close"
            onClick={onCancel}
            disabled={saving}
            aria-label="Cancel changing degree"
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </header>

      {loading ? (
        <div className="cga-picker-loading" role="status" aria-busy="true">
          <div className="cga-skeleton" />
          <div className="cga-skeleton" />
          <span className="cga-sr-only">Loading degree programs…</span>
        </div>
      ) : loadError ? (
        <p className="cga-form-error" role="alert">
          {loadError}
        </p>
      ) : (
        <>
          <div className="cga-search-wrap">
            <Search size={17} className="cga-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="cga-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search programs by code or name"
              aria-label="Search degree programs"
            />
            {search && (
              <button
                type="button"
                className="cga-search-clear"
                onClick={() => setSearch('')}
                aria-label="Clear program search"
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="cga-picker-list" role="radiogroup" aria-label="Degree programs">
            {visible.length === 0 ? (
              <p className="cga-muted">No programs match “{search}”.</p>
            ) : (
              visible.map((program) => {
                const checked = selectedCode === program.code;
                return (
                  <label
                    key={program.id}
                    className={`cga-picker-option ${checked ? 'cga-picker-option-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="cga-program"
                      value={program.code}
                      checked={checked}
                      onChange={() => {
                        setSelectedCode(program.code);
                        setError('');
                      }}
                      disabled={saving}
                    />
                    <span className="cga-picker-body">
                      <span className="cga-picker-line">
                        <span className="cga-picker-code">{program.code}</span>
                        <span className="cga-picker-name">{program.name}</span>
                      </span>
                      <span className="cga-picker-meta">
                        {formatCredits(program.total_credits)} credits
                        {program.catalog_year ? ` · Catalog ${program.catalog_year}` : ''}
                        {program.curriculum_course_count
                          ? ` · ${program.curriculum_course_count} courses mapped`
                          : ' · Curriculum not added yet'}
                      </span>
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </>
      )}

      {error && (
        <div className="cga-form-error" role="alert">
          {error}
        </div>
      )}

      <div className="cga-picker-foot">
        <button
          type="button"
          className="cga-btn cga-btn-primary"
          onClick={handleSave}
          disabled={saving || loading || !selectedCode}
        >
          {saving ? 'Saving…' : 'Save my degree'}
        </button>
      </div>
    </section>
  );
}
