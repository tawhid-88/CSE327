const BASE_URL = '/api/cgpa';

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'include',
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.error || 'Request failed. Please try again.');
  }
  return data;
}

export function fetchCgpaSummary({ totalCredits, signal } = {}) {
  const params = new URLSearchParams();
  if (totalCredits) params.set('total_credits', String(totalCredits));
  const query = params.toString();
  return requestJson(`${BASE_URL}/me/${query ? `?${query}` : ''}`, { signal });
}

export function fetchCourseRecords({ signal } = {}) {
  return requestJson(`${BASE_URL}/records/`, { signal });
}

export function createCourseRecord(payload) {
  return requestJson(`${BASE_URL}/records/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function updateCourseRecord(id, payload) {
  return requestJson(`${BASE_URL}/records/${id}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteCourseRecord(id) {
  return requestJson(`${BASE_URL}/records/${id}/`, { method: 'DELETE' });
}

export function fetchCourses({ search = '', signal } = {}) {
  const params = new URLSearchParams();
  if (search && search.trim()) params.set('search', search.trim());
  const query = params.toString();
  return requestJson(`${BASE_URL}/courses/${query ? `?${query}` : ''}`, { signal });
}

export function fetchCourseDetail(id, { signal } = {}) {
  return requestJson(`${BASE_URL}/courses/${id}/`, { signal });
}

export function fetchEligibility({ signal } = {}) {
  return requestJson(`${BASE_URL}/eligibility/`, { signal });
}

export function fetchPrograms({ search = '', includeInactive = false, signal } = {}) {
  const params = new URLSearchParams();
  if (search && search.trim()) params.set('search', search.trim());
  if (includeInactive) params.set('include_inactive', '1');
  const query = params.toString();
  return requestJson(`${BASE_URL}/programs/${query ? `?${query}` : ''}`, { signal });
}

export function fetchProgramProfile({ signal } = {}) {
  return requestJson(`${BASE_URL}/profile/`, { signal });
}

export function saveProgramProfile({ programCode }) {
  return requestJson(`${BASE_URL}/profile/`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ program_code: programCode }),
  });
}

export function clearProgramProfile() {
  return requestJson(`${BASE_URL}/profile/`, { method: 'DELETE' });
}

export function fetchProgress({ signal } = {}) {
  return requestJson(`${BASE_URL}/progress/`, { signal });
}

export function updateProgram(code, payload) {
  return requestJson(`${BASE_URL}/programs/${encodeURIComponent(code)}/manage/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteProgram(code) {
  return requestJson(`${BASE_URL}/programs/${encodeURIComponent(code)}/manage/`, {
    method: 'DELETE',
  });
}

export function fetchProgramCurriculum(code, { signal } = {}) {
  return requestJson(`${BASE_URL}/programs/${encodeURIComponent(code)}/curriculum/`, { signal });
}

export function importCurriculum({ sourceUrl, curriculum, text, dryRun = true }) {
  return requestJson(`${BASE_URL}/curriculum/import/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source_url: sourceUrl || '',
      curriculum: curriculum === '' || curriculum === undefined ? null : curriculum,
      text: text || '',
      dry_run: dryRun,
    }),
  });
}

export function fetchBaseline({ signal } = {}) {
  return requestJson(`${BASE_URL}/baseline/`, { signal });
}

export function saveBaseline({ creditsCompleted, cgpa }) {
  return requestJson(`${BASE_URL}/baseline/`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      credits_completed: creditsCompleted,
      cgpa: cgpa === '' || cgpa === null || cgpa === undefined ? null : cgpa,
    }),
  });
}

export function clearBaseline() {
  return requestJson(`${BASE_URL}/baseline/`, { method: 'DELETE' });
}

export function fetchPlan({ signal } = {}) {
  return requestJson(`${BASE_URL}/plan/`, { signal });
}

export function savePlanEntry({ courseCode, term }) {
  return requestJson(`${BASE_URL}/plan/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ course_code: courseCode, term }),
  });
}

export function movePlanEntry({ courseCode, term }) {
  return requestJson(`${BASE_URL}/plan/`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ course_code: courseCode, term }),
  });
}

export function deletePlanEntry({ courseCode } = {}) {
  const params = new URLSearchParams();
  if (courseCode) params.set('course_code', courseCode);
  const query = params.toString();
  return requestJson(`${BASE_URL}/plan/${query ? `?${query}` : ''}`, { method: 'DELETE' });
}

export function simulateTerm({ courses }) {
  return requestJson(`${BASE_URL}/simulate/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ courses }),
  });
}

export function fetchTargetGpa({ target, totalCredits, currentCgpa, signal } = {}) {
  const params = new URLSearchParams();
  if (target !== undefined && target !== null && target !== '') params.set('target', String(target));
  if (totalCredits) params.set('total_credits', String(totalCredits));
  if (currentCgpa !== undefined && currentCgpa !== null && currentCgpa !== '') {
    params.set('current_cgpa', String(currentCgpa));
  }
  const query = params.toString();
  return requestJson(`${BASE_URL}/target/${query ? `?${query}` : ''}`, { signal });
}
