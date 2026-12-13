import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, BookOpenCheck, GraduationCap, Plus, RefreshCw, Search, X } from 'lucide-react';
import { AppShell } from '../../shell';
import { useAuth } from '../../accounts';
import CgpaSummaryCard from '../components/CgpaSummaryCard';
import TargetCgpaCalculator from '../components/TargetCgpaCalculator';
import CourseRecordTable from '../components/CourseRecordTable';
import CourseRecordModal from '../components/CourseRecordModal';
import PrerequisiteChain from '../components/PrerequisiteChain';
import EligibilityList from '../components/EligibilityList';
import ProgramPicker from '../components/ProgramPicker';
import DegreeProgressCard from '../components/DegreeProgressCard';
import RequirementList from '../components/RequirementList';
import TermPlanner from '../components/TermPlanner';
import WhatIfSimulator from '../components/WhatIfSimulator';
import PriorCreditsCard from '../components/PriorCreditsCard';
import QuickAddCourses from '../components/QuickAddCourses';
import CurriculumAdminPanel from '../components/CurriculumAdminPanel';
import {
  clearBaseline,
  createCourseRecord,
  deleteCourseRecord,
  fetchBaseline,
  fetchCgpaSummary,
  fetchCourseDetail,
  fetchCourseRecords,
  fetchCourses,
  fetchEligibility,
  fetchPlan,
  fetchProgress,
  saveBaseline,
  updateCourseRecord,
} from '../cgpaApi';
import { formatCredits } from '../cgpaUtils';
import '../cgpa.css';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'degree', label: 'Degree Plan' },
  { id: 'records', label: 'My Courses' },
  { id: 'guide', label: 'Course Guide' },
];

// Administrators do not study a degree, so the student Overview and Degree
// Plan tabs (with the degree picker and CGPA tools) are replaced by the
// curriculum console, which is where an admin lands.
const ADMIN_TABS = [
  { id: 'admin', label: 'Curriculum Admin' },
  { id: 'records', label: 'My Courses' },
  { id: 'guide', label: 'Course Guide' },
];

export default function CgpaPage() {
  const { isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');
  const [summary, setSummary] = useState(null);
  const [progress, setProgress] = useState(null);
  const [plan, setPlan] = useState(null);
  const [baseline, setBaseline] = useState(null);
  const [records, setRecords] = useState([]);
  const [courses, setCourses] = useState([]);
  const [eligibility, setEligibility] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState(null);

  const [modalRecord, setModalRecord] = useState(null); // { record?: object } | null
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [chainLoading, setChainLoading] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [onlyCurriculum, setOnlyCurriculum] = useState(false);
  const [changingProgram, setChangingProgram] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [recordFilter, setRecordFilter] = useState('all');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);

    Promise.all([
      fetchCgpaSummary({ signal: controller.signal }),
      fetchCourseRecords({ signal: controller.signal }),
      fetchCourses({ signal: controller.signal }),
      fetchEligibility({ signal: controller.signal }),
      fetchProgress({ signal: controller.signal }),
      fetchPlan({ signal: controller.signal }),
      fetchBaseline({ signal: controller.signal }),
    ])
      .then(([summaryData, recordsData, coursesData, eligibilityData, progressData, planData, baselineData]) => {
        setSummary(summaryData);
        setProgress(progressData);
        setPlan(planData || null);
        setBaseline(baselineData || null);
        setRecords(Array.isArray(recordsData?.results) ? recordsData.results : []);
        setCourses(Array.isArray(coursesData?.results) ? coursesData.results : []);
        setEligibility(Array.isArray(eligibilityData?.results) ? eligibilityData.results : []);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setError(err.message || 'Could not load your CGPA data.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey]);

  const reload = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  const gradeScale = summary?.grade_scale || [];
  const declaredProgram = progress?.program || null;
  const programSource = progress?.program_source || null;
  // The program may be inferred from the student's NSU ID instead of chosen
  // explicitly; say so once, and let them override it.
  const programIsInferred = Boolean(declaredProgram) && programSource === 'student_id';

  const recordCounts = useMemo(() => {
    const counts = { all: records.length, completed: 0, in_progress: 0, planned: 0 };
    for (const record of records) {
      if (counts[record.status] !== undefined) counts[record.status] += 1;
    }
    return counts;
  }, [records]);

  const visibleRecords = useMemo(
    () =>
      recordFilter === 'all'
        ? records
        : records.filter((record) => record.status === recordFilter),
    [records, recordFilter]
  );

  const filteredEligibility = useMemo(() => {
    const query = searchInput.trim().toLowerCase();
    return eligibility.filter((row) => {
      if (onlyCurriculum && !row.curriculum_label) return false;
      if (!query) return true;
      return (
        row.code.toLowerCase().includes(query) || row.title.toLowerCase().includes(query)
      );
    });
  }, [eligibility, searchInput, onlyCurriculum]);

  async function handleSaveRecord(payload) {
    const editing = modalRecord?.record;
    if (editing) {
      await updateCourseRecord(editing.id, payload);
      setNotice(`Updated ${payload.course_code}.`);
    } else {
      await createCourseRecord(payload);
      setNotice(`Added ${payload.course_code}.`);
    }
    setModalRecord(null);
    reload();
  }

  async function handleQuickAdd(payloads) {
    const added = [];
    try {
      for (const payload of payloads) {
        await createCourseRecord(payload);
        added.push(payload.course_code);
      }
    } catch (err) {
      if (added.length > 0) {
        setNotice(
          `Added ${added.length} ${added.length === 1 ? 'course' : 'courses'}: ${added.join(', ')}.`,
        );
        reload();
      }
      throw err;
    }
    setNotice(
      `Added ${added.length} ${added.length === 1 ? 'course' : 'courses'}: ${added.join(', ')}.`,
    );
    reload();
    return added;
  }

  async function handleDeleteRecord(record) {
    setBusyId(record.id);
    try {
      await deleteCourseRecord(record.id);
      setNotice(`Removed ${record.course_code}.`);
      reload();
    } catch (err) {
      setError(err.message || 'Could not remove this course.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSelectCourse(row) {
    setChainLoading(true);
    setSelectedCourse({ code: row.code, title: row.title, chain: null });
    try {
      const detail = await fetchCourseDetail(row.id);
      setSelectedCourse({
        code: detail.code,
        title: detail.title,
        description: detail.description,
        chain: detail.prerequisite_chain,
      });
    } catch (err) {
      setError(err.message || 'Could not load the prerequisite chain.');
      setSelectedCourse(null);
    } finally {
      setChainLoading(false);
    }
  }

  function handleProgramSaved(profile) {
    setChangingProgram(false);
    setActiveTab('degree');
    const code = profile?.program?.code;
    setNotice(code ? `Your degree is now set to ${code}.` : 'Your degree program was updated.');
    reload();
  }

  function handleProgramCancelled() {
    setChangingProgram(false);
  }

  function handlePlanChanged(nextPlan, noticeText) {
    setPlan(nextPlan);
    if (noticeText) setNotice(noticeText);
    reload();
  }

  function handleCurriculumImported(data) {
    const code = data?.program?.code;
    setNotice(code ? `${code} curriculum saved.` : 'Curriculum saved.');
    reload();
  }

  async function handleSaveBaseline(payload) {
    const saved = await saveBaseline(payload);
    setBaseline(saved);
    setNotice(
      payload.creditsCompleted > 0
        ? `Saved ${payload.creditsCompleted} prior credits.`
        : 'Prior credits cleared.',
    );
    reload();
  }

  async function handleClearBaseline() {
    await clearBaseline();
    setBaseline(null);
    setNotice('Prior credits cleared.');
    reload();
  }

  const openPicker = !declaredProgram || changingProgram;

  // Admins never see the student tabs (or the degree picker). The fallback keeps
  // a valid tab selected if the role is only known after the first render.
  const tabs = isAdmin ? ADMIN_TABS : TABS;
  // `isAdmin` can become true only after the auth check finishes, so fall back
  // to the first tab that this account is allowed to see.
  const currentTab = tabs.some((tab) => tab.id === activeTab) ? activeTab : tabs[0].id;

  return (
    <AppShell>
      <div className="cga-page">
        <div className="cga-container">
          <header className="cga-header">
            <div>
              <h1 className="cga-title">Target CGPA &amp; Course Guide</h1>
              <p className="cga-subtitle">
                {isAdmin
                  ? 'Manage degree programs and their curricula. Students see changes immediately.'
                  : 'Plan your CGPA and see which courses you are eligible to take next semester.'}
              </p>
            </div>
            <button
              type="button"
              className="cga-btn cga-btn-primary"
              onClick={() => setModalRecord({ record: null })}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add Course</span>
            </button>
          </header>

          <p className="cga-disclaimer">
            Your course records are self-reported. Results here are an estimate, not an official
            transcript.
          </p>

          {notice && (
            <div className="cga-banner cga-banner-ok" role="status">
              <span>{notice}</span>
              <button
                type="button"
                className="cga-banner-close"
                onClick={() => setNotice('')}
                aria-label="Dismiss notification"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          )}

          {error && (
            <div className="cga-banner cga-banner-error" role="alert">
              <div className="cga-banner-body">
                <AlertCircle size={17} aria-hidden="true" />
                <span>{error}</span>
              </div>
              <button type="button" className="cga-btn cga-btn-secondary cga-btn-sm" onClick={reload}>
                <RefreshCw size={14} aria-hidden="true" />
                <span>Try again</span>
              </button>
            </div>
          )}

          <nav className="cga-tabs" aria-label="CGPA sections">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`cga-tab ${currentTab === tab.id ? 'cga-tab-active' : ''}`}
                aria-pressed={currentTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {loading ? (
            <div className="cga-card cga-loading" role="status" aria-busy="true">
              <div className="cga-skeleton" />
              <div className="cga-skeleton" />
              <div className="cga-skeleton" />
              <span className="cga-sr-only">Loading your CGPA...</span>
            </div>
          ) : (
            <>
              {currentTab === 'overview' && (
                <div className="cga-stack">
                  {!isAdmin && !declaredProgram && (
                    <div className="cga-banner cga-banner-info" role="status">
                      <div className="cga-banner-body">
                        <GraduationCap size={17} aria-hidden="true" />
                        <span>
                          Choose your degree to see curriculum progress and whether your courses
                          count toward graduation.
                        </span>
                      </div>
                      <button
                        type="button"
                        className="cga-btn cga-btn-primary cga-btn-sm"
                        onClick={() => setActiveTab('degree')}
                      >
                        Choose your degree
                      </button>
                    </div>
                  )}
                  {!isAdmin && programIsInferred && (
                    <div className="cga-banner cga-banner-info" role="status">
                      <div className="cga-banner-body">
                        <GraduationCap size={17} aria-hidden="true" />
                        <span>
                          We set your degree to {declaredProgram.code} from your NSU student ID.
                        </span>
                      </div>
                      <button
                        type="button"
                        className="cga-btn cga-btn-secondary cga-btn-sm"
                        onClick={() => {
                          setChangingProgram(true);
                          setActiveTab('degree');
                        }}
                      >
                        Change
                      </button>
                    </div>
                  )}
                  <CgpaSummaryCard summary={summary} />
                  <TargetCgpaCalculator summary={summary} onError={setError} />
                  <PriorCreditsCard
                    baseline={baseline}
                    mode={progress?.mode || 'detailed'}
                    onSaved={handleSaveBaseline}
                    onCleared={handleClearBaseline}
                  />
                </div>
              )}

              {currentTab === 'admin' && (
                <CurriculumAdminPanel onImported={handleCurriculumImported} />
              )}

              {currentTab === 'degree' && (
                <div className="cga-stack">
                  {openPicker ? (
                    <>
                      {declaredProgram && (
                        <p className="cga-muted">
                          Switching programs keeps your course records; progress is recalculated
                          against the new curriculum.
                        </p>
                      )}
                      <ProgramPicker
                        currentProgram={declaredProgram}
                        inferred={programIsInferred}
                        onSaved={handleProgramSaved}
                        onCancel={declaredProgram ? handleProgramCancelled : null}
                      />
                    </>
                  ) : (
                    <>
                      <DegreeProgressCard progress={progress} />
                      {progress?.mode === 'summary' ? (
                        <div className="cga-card cga-bucket-note">
                          <p className="cga-empty-title">Requirements are not mapped yet</p>
                          <p className="cga-muted">
                            You entered your standing as {formatCredits(progress.prior_credits)}{' '}
                            completed credits, so the overall total is accurate but we cannot tell
                            which requirement buckets they fill. Record individual courses on{' '}
                            <strong>My Courses</strong> (and clear the totals) for a per-bucket
                            breakdown.
                          </p>
                        </div>
                      ) : (
                        <RequirementList requirements={progress?.requirements} />
                      )}
                      <TermPlanner plan={plan} courses={courses} onChanged={handlePlanChanged} />
                      <WhatIfSimulator gradeScale={gradeScale} courses={courses} />
                      <div className="cga-degree-actions">
                        {programIsInferred && (
                          <p className="cga-muted cga-degree-source">
                            Set automatically from your NSU student ID (
                            {declaredProgram.code}).
                          </p>
                        )}
                        <button
                          type="button"
                          className="cga-btn cga-btn-secondary"
                          onClick={() => setChangingProgram(true)}
                        >
                          {programIsInferred ? 'Change my degree' : 'Change degree'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {currentTab === 'records' && (
                <section className="cga-card" aria-labelledby="cga-records-title">
                  <header className="cga-card-head">
                    <div>
                      <h2 className="cga-card-title" id="cga-records-title">
                        My Courses
                      </h2>
                      <p className="cga-card-sub">
                        {records.length} {records.length === 1 ? 'course' : 'courses'} recorded
                      </p>
                    </div>
                    <button
                      type="button"
                      className="cga-btn cga-btn-secondary cga-btn-sm"
                      onClick={() => setQuickAddOpen((open) => !open)}
                      aria-expanded={quickAddOpen}
                      aria-controls="cga-quickadd-panel"
                    >
                      {quickAddOpen ? 'Hide course picker' : 'Pick completed courses'}
                    </button>
                  </header>

                  {quickAddOpen && (
                    <div id="cga-quickadd-panel">
                      <QuickAddCourses
                        courses={courses}
                        records={records}
                        gradeScale={gradeScale}
                        progress={progress}
                        onAdded={handleQuickAdd}
                      />
                    </div>
                  )}

                  {records.length > 0 && (
                    <div className="cga-record-filters" role="group" aria-label="Filter courses">
                      {[
                        ['all', 'All'],
                        ['completed', 'Completed'],
                        ['in_progress', 'In progress'],
                        ['planned', 'Planned'],
                      ].map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={`cga-filter-btn ${
                            recordFilter === value ? 'cga-filter-btn-active' : ''
                          }`}
                          aria-pressed={recordFilter === value}
                          onClick={() => setRecordFilter(value)}
                        >
                          {label}
                          <span className="cga-filter-count">{recordCounts[value]}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  <CourseRecordTable
                    records={visibleRecords}
                    busyId={busyId}
                    onEdit={(record) => setModalRecord({ record })}
                    onDelete={handleDeleteRecord}
                    emptyTitle={
                      recordFilter === 'all' ? 'No courses added yet' : 'Nothing in this filter'
                    }
                    emptyCopy={
                      recordFilter === 'all'
                        ? 'Tick the courses you have already taken above, or add one at a time with Add Course.'
                        : 'No courses have this status. Switch back to All to see every record.'
                    }
                    emptyAction={
                      recordFilter === 'all' && !quickAddOpen ? (
                        <button
                          type="button"
                          className="cga-btn cga-btn-primary cga-btn-sm"
                          onClick={() => setQuickAddOpen(true)}
                        >
                          Pick completed courses
                        </button>
                      ) : null
                    }
                  />
                </section>
              )}

              {currentTab === 'guide' && (
                <div className="cga-stack">
                  <section className="cga-card" aria-labelledby="cga-guide-title">
                    <header className="cga-card-head">
                      <div>
                        <h2 className="cga-card-title" id="cga-guide-title">
                          Next Semester Plan
                        </h2>
                        <p className="cga-card-sub">
                          Courses you have not completed, with what unlocks them.
                        </p>
                      </div>
                    </header>

                    <div className="cga-search-wrap">
                      <Search size={17} className="cga-search-icon" aria-hidden="true" />
                      <input
                        type="search"
                        className="cga-search-input"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Search courses by code or title"
                        aria-label="Search courses by code or title"
                      />
                      {searchInput && (
                        <button
                          type="button"
                          className="cga-search-clear"
                          onClick={() => setSearchInput('')}
                          aria-label="Clear search"
                        >
                          <X size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {!isAdmin && declaredProgram && (
                      <label className="cga-filter-toggle">
                        <input
                          type="checkbox"
                          checked={onlyCurriculum}
                          onChange={(e) => setOnlyCurriculum(e.target.checked)}
                        />
                        <span>Only courses in my curriculum</span>
                      </label>
                    )}

                    <EligibilityList rows={filteredEligibility} onSelect={handleSelectCourse} />
                  </section>

                  {selectedCourse && (
                    <section className="cga-card" aria-labelledby="cga-chain-title">
                      <header className="cga-card-head">
                        <div>
                          <h2 className="cga-card-title" id="cga-chain-title">
                            <BookOpenCheck size={18} aria-hidden="true" />{' '}
                            {selectedCourse.code} · {selectedCourse.title}
                          </h2>
                          <p className="cga-card-sub">Prerequisite path</p>
                        </div>
                        <button
                          type="button"
                          className="cga-modal-close"
                          onClick={() => setSelectedCourse(null)}
                          aria-label="Close prerequisite path"
                        >
                          <X size={18} aria-hidden="true" />
                        </button>
                      </header>

                      {chainLoading ? (
                        <p className="cga-muted">Loading prerequisite chain…</p>
                      ) : (
                        <PrerequisiteChain chain={selectedCourse.chain} />
                      )}
                    </section>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {modalRecord && (
          <CourseRecordModal
            initialRecord={modalRecord.record}
            courses={courses}
            gradeScale={gradeScale}
            curriculum={progress}
            onClose={() => setModalRecord(null)}
            onSubmit={handleSaveRecord}
          />
        )}
      </div>
    </AppShell>
  );
}