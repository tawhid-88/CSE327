# Target CGPA Calculator & Course Registration Guide

## Overview

The **Target CGPA Calculator & Course Registration Guide** module (`cgpa` backend app + `features/cgpa` frontend feature) helps North South University students plan their degree. It lets a student record the courses they have completed, are taking, or plan to take; computes their CGPA on the fly; shows a visual prerequisite chain for any course; labels every course as available, enrolled, blocked by a prerequisite, or completed; and calculates the average GPA they need over their remaining credits to reach a target CGPA, with a difficulty indicator.

The module ships a representative NSU CSE/BSCSE catalog and the NSU grade-point scale as seed data. Both are ordinary database rows that administrators can correct in Django admin without a code deploy.

> **Note on accuracy:** Course records are self-reported by students. The portal has no registrar integration, so CGPA and eligibility results are estimates, not an official transcript.

## User Roles & Permissions

Authentication uses `accounts.authentication.SessionAuthNoCsrf` and `rest_framework_simplejwt.authentication.JWTAuthentication`; every view requires `accounts.permissions.IsAuthenticatedAndPasswordSet`.

| Operation | Student | Faculty | Admin |
| --- | --- | --- | --- |
| View the course catalog | Yes | Yes | Yes |
| View CGPA summary, eligibility and prerequisite chains | Yes | Yes | Yes |
| Add / edit / remove **own** course records | Yes | Yes | Yes |
| View another user's records or CGPA | No | No | No (records are personal) |
| Edit the grade scale, catalog or prerequisites | No | No | Yes (Django admin only) |
| Add or replace a degree program's curriculum | No | No | Yes (Degree Plan → Curriculum admin, or `seed_curriculum`) |

- Identity always comes from `request.user`; the request body never names a user. Record detail lookups are filtered by `user=request.user`, so a student editing another student's record receives `404`.
- The catalog is read-only through the API; it is maintained in Django admin (`CourseWriteSerializer` exists for future admin tooling but is not exposed).

## Database Design

New models in `backend/cgpa/models.py`:

- **`GradeScaleEntry`** — one row of the grade-point table: `grade` (unique, upper-cased in `save()`), `grade_point` (`DecimalField(3,2)`), `is_passing` (`F` is the only non-passing entry), `sort_order`, timestamps. Ordering is `["sort_order", "grade"]`.
- **`Course`** — `code` (unique, upper-cased and whitespace-stripped in `save()`), `title`, `credits`, optional `department` (`ForeignKey` to `pabx_directory.Department`, `PROTECT`), `description`, `is_active`, timestamps. Indexed on `("is_active", "code")`.
- **`CoursePrerequisite`** — a directed edge: `course` requires `prerequisite`. `UniqueConstraint` on the pair and a `CheckConstraint` preventing self-reference. Cycle prevention is enforced at the API boundary via `services.would_create_cycle`.
- **`StudentCourseRecord`** — `user`, `course`, `status` (`completed` / `in_progress` / `planned`), `grade`, `term`. `UniqueConstraint` on `(user, course, term)` so retakes in different terms coexist. `clean()` requires a grade for completed records and forbids one otherwise.

**CGPA is never stored.** It is computed from records and the grade scale on every read (`services.compute_cgpa`), so it cannot drift out of sync after an edit.

### Degree programs and curriculum

NSU is an open-credit university: students routinely take courses outside their curriculum, and without a per-program checklist they cannot tell whether a course counts toward graduation. Four more models describe a degree and the student's choice of one:

- **`DegreeProgram`** — `code` (unique, upper-cased in `save()`), `name`, `degree_type` (`bsc`, `bba`, `ba`, `bss`, `pharmd`, `other`), optional `department`, `total_credits` (the graduation requirement), `catalog_year`, `source_url`, `notes`, `id_prefix` (see below), `is_active`. Indexed on `("is_active", "code")`; ordered by `name`.
- **`ProgramRequirement`** — one bucket of a curriculum ("Core Courses", "GED Courses", "Open Credit"): `program`, `name`, `kind` (`core`, `ged`, `math_science`, `major_elective`, `capstone`, `open_credit`, `other`), `required_credits`, `sort_order`. `(program, name)` is unique. `clean()` rejects a second `open_credit` bucket — a partial unique constraint would be silently skipped on MySQL, so the rule lives in Python and is repeated by the seed command.
- **`CurriculumCourse`** — maps a catalog course into exactly one bucket of one program: `program`, `requirement`, `course`, `is_required` (must-take vs. eligible elective in that bucket), `note`. `(program, course)` is unique; `clean()` rejects a requirement that belongs to a different program.
- **`StudentProgram`** — the saved declaration: one row per user (`OneToOneField`), so a student has one program at a time. Re-declaring updates the row in place; deleting it clears the choice.

The four models are maintained through `manage.py seed_curriculum` (below) or Django admin; the API only reads programs and reads/writes the caller's own declaration.

### Selecting a program from the NSU ID

The last two digits of an NSU student ID encode the program (`42` = CSE). `DegreeProgram.id_prefix` stores those digits — the **department code** — and an administrator sets them in the curriculum admin panel's *Department codes* list (or the seed file). A code must be exactly two digits and can belong to only one active program: the PATCH serializer and the curriculum import both reject a code another active program already uses, and a code held only by an inactive program is free to take. Clearing a code (an empty string) turns automatic assignment off for that program.

`services.effective_program(user)` resolves a student's program in one place, returning `(program, declaration, source)`:

1. A `StudentProgram` declaration always wins (`source = "declared"`).
2. Otherwise, the last two digits of `user.student_id` are matched against an active program's `id_prefix` (`source = "student_id"`).
3. Otherwise there is no program (`source = None`) and the page behaves as before.

The student ID is read from `request.user.student_id` only — never from the browser — and nothing is written to `accounts`. Because the resolution is a read, a student whose ID matches a program sees their curriculum immediately without picking anything; **Change degree** still writes an explicit declaration, and clearing it (`DELETE /profile/`) falls back to the ID's program.

### Term planner and prerequisite sequencing

`PlannedCourse` holds a student's future courses one row per `(user, course)`: `user`, `course`, `term` (free text such as `Spring 2026`), timestamps. `term_plan(user)` groups the entries by term (chronological, unknown terms last), sums credits per term against `MAX_PLAN_CREDITS = 18` (`over_limit`), and marks each course:

- `eligible` — every prerequisite is completed, in progress, or scheduled in an **earlier** term of the plan;
- `missing_prerequisites` — the codes not yet satisfied;
- `satisfied_by_plan` — prerequisites satisfied only because the plan schedules them earlier (they are not completed yet).

A prerequisite in the **same** term does not count, so the UI can point at the ordering problem instead of letting it through. Each term and each unmet prerequisite adds a sentence to `warnings`.

### What-if simulation

`simulate_term(user, entries)` computes what a set of courses *would* do without writing anything: `hypothetical_credits`, `credits_counted_added`, `extra_credits_added`, `cgpa_before`/`cgpa_after`, `credits_completed_after`/`credits_counted_after`/`credits_remaining_after`, `percent_before`/`percent_after`, `open_credit_remaining_after`, plus a per-course row with `curriculum_label` and `counts_toward_degree`. Courses already recorded are returned in `skipped` rather than double-counted. A course is a *hypothetical credit* only when a grade is supplied; without one it still fills its curriculum or Open Credit bucket.

### Open Credit allocation

`services.allocate_records(user, program)` decides, for every record, whether it counts and where:

1. A record whose course is in the program's `CurriculumCourse` set always counts, in its own bucket — even if that bucket is already full.
2. Remaining **completed** records fill the single `open_credit` bucket up to its `required_credits`, in chronological order (`(_term_sort_key(term), course.code)`). Anything past the capacity is **extra**: it contributes nothing to the degree.
3. **In-progress** records then **planned** records are allocated the same way against whatever Open Credit capacity is left.

Chronological order is used because it matches how a registrar applies credits and because it is stable: a course that counted once keeps counting when a later record is added. The trade-off — adding an older outside course can re-order which credits count — is documented in the UI copy.

Records are de-duplicated first (`services._progress_records`): a retaken course is represented by its best passing attempt, so CGPA and degree progress agree and a retake is never counted twice.

### Prior credits: totals or per course

Students join with work already done, and not everyone wants to type 60 course records. `StudentAcademicBaseline` lets a student report their standing as **totals** instead:

- **`StudentAcademicBaseline`** — `user` (`OneToOneField`, so one row per student), `credits_completed`, `cgpa` (`DecimalField(3,2)`, nullable), `updated_at`. `clean()` requires a CGPA whenever credits are entered and rejects a CGPA outside 0.00–4.00. `quality_points` = `credits_completed × cgpa`.

This gives the feature two mutually exclusive modes, reported as `mode` on `/api/cgpa/progress/`:

| Mode | When | What it reports |
| --- | --- | --- |
| `detailed` | No baseline row | Per-course records, requirement buckets, Open Credit allocation, extra credits. `prior_credits` is `0`. |
| `summary` | A baseline row exists | Overall credits counted (= `credits_completed`), `credits_remaining`, `percent`, and `prior_credits`. `requirements`, `extra_courses` and `unmapped_courses` are empty because totals cannot be attributed to buckets. |

The modes do not mix: a baseline row makes `/progress/` return the summary payload, so prior credits are never counted twice. `compute_cgpa` always adds the baseline's credits and quality points on top of the per-course records, so `/me/` is correct in either mode. The page explains the trade-off — a student who entered totals sees "Requirements are not mapped yet" on **Degree Plan** until they record individual courses and clear the totals.

## API Endpoints (`/api/cgpa/`)

- `GET /api/cgpa/me/` — CGPA summary: `cgpa`, credits completed/in-progress/planned, quality points, total credits required (query param → declared program's `total_credits` → default 130, overridable with `?total_credits=`), credits remaining, max grade point, and the full `grade_scale`. When a program is declared it also returns `program` (`id`, `code`, `name`, `total_credits`), `credits_counted` and `extra_credits`.
- `GET /api/cgpa/programs/` — Active degree programs as `{results, count}`; `?search=` filters by code or name. Each row includes `curriculum_course_count` and `has_curriculum`. Staff may pass `?include_inactive=1` to also list deactivated programs; for anyone else the flag is ignored.
- `GET /api/cgpa/profile/` — The caller's program: `{program: {...}|null, program_source, declared_at}`. `program_source` is `"declared"`, `"student_id"` when inferred from the NSU ID, or `null`.
- `PUT /api/cgpa/profile/` — Declares a program. Body: `{program_code}` (case-insensitive). An unknown or inactive code returns `404`; a repeat call updates the existing row.
- `DELETE /api/cgpa/profile/` — Clears the declaration. The response is the newly effective profile: if the NSU ID matches a program, that program is used again (`program_source: "student_id"`); otherwise `program: null` and the page falls back to the default 130-credit view.
- `GET /api/cgpa/progress/` — Curriculum progress. With a program: `program`, `total_credits_required`, `credits_counted`/`in_progress`/`planned`/`remaining`, `percent`, `extra_credits`, one row per requirement (`completed_credits`, `remaining_credits`, `status`, `courses` with `counts`, plus `pending_courses` for catalog courses in that bucket with no record), `extra_courses` and `unmapped_courses`. Without a program: `program: null`, empty lists, and `total_credits_required` 130. `mode` is `detailed`, or `summary` when a baseline row exists (see above).
- `GET /api/cgpa/baseline/` — The caller's prior-credits entry as `{credits_completed, cgpa, updated_at}`; zeros and `null` when none is saved.
- `PUT /api/cgpa/baseline/` — Saves prior credits as totals. Body: `{credits_completed, cgpa}`. Entering credits without a CGPA returns `400`; a CGPA outside 0.00–4.00 returns `400`; `credits_completed: 0` clears the CGPA.
- `DELETE /api/cgpa/baseline/` — Clears the entry; `/progress/` returns to `detailed` mode.
- `GET /api/cgpa/records/` — Lists the caller's course records as `{results, count}`.
- `POST /api/cgpa/records/` — Adds a record. Body: `{course_code, status, grade?, term?}`.
- `PATCH / PUT /api/cgpa/records/<id>/` — Edits one of the caller's records.
- `DELETE /api/cgpa/records/<id>/` — Removes one of the caller's records.
- `GET /api/cgpa/courses/` — Course catalog; `?search=` filters by code or title. Returns `{results, count}`.
- `GET /api/cgpa/courses/<id>/` — One course plus `prerequisite_chain`, every upstream course annotated with the caller's status.
- `GET /api/cgpa/eligibility/` — Every active course the caller has not completed, each with an `eligibility` label (`available`, `enrolled`, `needs_prerequisite`), `missing_prerequisites`, a `curriculum_label` (`{kind, label, requirement_name, counts}` or `null` without a program) and `counts_toward_degree`.
- `GET /api/cgpa/target/?target=3.5&total_credits=130` — Required average GPA over the remaining credits, plus `possible`, `difficulty` and a human-readable `message`. `?current_cgpa=` overrides the computed CGPA; `total_credits` resolves like `/me/`.
- `GET /api/cgpa/plan/` — The caller's term plan: `{program, terms: [{term, credits, over_limit, courses: [...]}], total_credits, credit_limit, warnings}`. Each course row carries `id`, `code`, `title`, `credits`, `term`, `eligible`, `missing_prerequisites`, `satisfied_by_plan`, `curriculum_label` and `counts_toward_degree`.
- `POST /api/cgpa/plan/` — Schedules a course. Body: `{course_code, term}`. A course already completed (or already planned) is rejected with `400`; an unknown course returns `404`.
- `PUT /api/cgpa/plan/` — Moves a planned course to another term. Body: `{course_code, term}`; the existing row is updated in place. `404` when the course is not in the plan.
- `DELETE /api/cgpa/plan/?course_code=CSE225` (or `?id=`) — Removes one planned course. Missing both parameters is `400`; nothing removed is `404`.
- `POST /api/cgpa/simulate/` — What-if. Body: `{courses: [{course_code, grade?}]}` (at most 12). Writes nothing; returns the before/after CGPA, degree percent, credits counted/extra, Open Credit remaining and a per-course breakdown, with already-recorded courses listed in `skipped`.

## Validation Rules

- A `completed` record must have a grade that exists in `GradeScaleEntry`; `in_progress` and `planned` records must have a blank grade.
- Course codes are normalized (upper-case, no internal whitespace) on both model save and serializer validation.
- A course cannot be its own prerequisite; prerequisite cycles are rejected with `400` by `services.would_create_cycle`.
- `(user, course, term)` is unique; a duplicate returns `400` with a clear message.
- Target-calculator guards: invalid total credits, a target above the grade ceiling, and zero remaining credits each return a specific `difficulty` (`invalid`, `impossible`, `done`) instead of dividing by zero.

### Difficulty tiers

| Required GPA over remaining credits | `difficulty` | Wording |
| --- | --- | --- |
| ≤ 0 | `comfortable` | You are already on track for this target. |
| ≤ 2.50 | `comfortable` | Comfortably within reach. |
| ≤ 3.30 | `achievable` | Achievable with steady effort. |
| ≤ 3.70 | `challenging` | Challenging but possible with consistent effort. |
| ≤ 4.00 | `very_hard` | You would need near-perfect grades in every remaining course. |
| > 4.00 | `impossible` | This target is not reachable with the credits you have left. |

## How Students Use It

1. Open **CGPA & Courses** in the sidebar (`/cgpa`).
2. **Your degree is picked for you.** The last two digits of the NSU student ID select the program (e.g. `42` → BSCSE) if an administrator has set that program's `id_prefix`; the page notes "Set automatically from your NSU student ID". When no program is inferred, the **Degree Plan** tab (and the prompt on **Overview**) shows a searchable list of active programs with their total credits and catalog year: select one and press **Save my degree**. Either way, every page then measures progress against that curriculum. **Change degree** re-opens the picker and writes an explicit declaration — course records are kept and progress is recalculated against the new curriculum. Administrators set the prefix per program in the **Curriculum Admin** tab's *Department codes* list.
3. With a program declared, **Degree Plan** shows the overall progress bar (counted credits / required), counted / in-progress / planned / extra credits, and one row per requirement bucket with its own bar, status pill and collapsible course list. The **Open Credit** bucket reads "Open Credit — 6 of 9 used", and once the bucket is full an extra-credit warning explains that courses outside the curriculum no longer count toward graduation.
   - **Term planner** maps remaining courses onto future terms. Pick a course and a term and press **Add to plan**; each term shows its credit load against the 18-credit limit and turns red when it is over. Use the move menu to send a course to another term or the × to remove it. A prerequisite counts when it is completed, in progress, or scheduled in an *earlier* term; scheduling it in the same term raises a warning instead.
   - **What-if simulation** takes a set of courses (and optional expected grades) and shows the resulting CGPA, degree percentage, credits left and Open Credit usage before anything is recorded. Nothing is saved — add the courses to **My Courses** only when you are happy with the projection.
4. On **Overview**, add completed and in-progress courses with **Add Course**. The summary card and target calculator update immediately; with a program declared, the total is the program's requirement. The add-course form also tells you which bucket the course you typed belongs to, before you save it. If the course is outside your curriculum **and** Open Credit has no room left, the form states that the credits will not count toward graduation and the submit button becomes **Add anyway** — a second, explicit confirmation before the record is saved. A course outside the curriculum that still fits Open Credit says so and saves normally.
5. **Already have credits?** The **Already completed courses?** card on Overview takes either route: record each course with **Add Course** for a full curriculum breakdown, or enter just **credits completed** and your **CGPA** and press **Save totals** — faster, but requirement buckets stay unmapped (Degree Plan explains this). **Edit** updates the totals; **Clear** removes them and restores the per-course view. The two entries never double-count: totals replace the per-course figures for progress until cleared.
6. Set a **target CGPA** with the slider and adjust **total credits required**; the required average GPA and difficulty badge update as you type (the server response is authoritative).
7. On **My Courses**, **Pick completed courses** opens a searchable checklist of the catalog: tick every course you have already taken, set each one's status (and grade when completed) and term, then press **Add N courses** to save them in one go. Courses you have already recorded are hidden, and each row carries its curriculum chip so you can see what counts before adding. Below the picker, filter the table by **All / Completed / In progress / Planned** and edit or remove any row. **Add Course** in the header remains for a single, fully detailed entry.
8. On **Course Guide**, browse **Next Semester Plan**. Each course is labelled Available, Enrolled, or Needs a prerequisite (with the missing course listed) and carries a curriculum chip (`Core`, `GED`, `Open Credit`, `Doesn't count`). **Only courses in my curriculum** filters the list to your program. Select **Details** to see the full prerequisite path — e.g. CSE115 → CSE215 → CSE225 → CSE311 — with each node marked Completed, In progress, Next semester or Not taken.

The same data powers the **AI Guidance** assistant: students can ask "what can I take next semester?" or "what GPA do I need for 3.7?" and the assistant calls the read-only CGPA tools.

## Migrations & Seeding

```bash
cd backend
python3 manage.py makemigrations cgpa
python3 manage.py migrate
python3 manage.py seed_cgpa            # grade scale + course catalog; idempotent
python3 manage.py seed_cgpa --file path/to/catalog.json
python3 manage.py seed_curriculum      # every program in data/programs/*.json
python3 manage.py seed_curriculum --file path/to/bscse.json
python3 manage.py seed_curriculum --dry-run   # validate and report, write nothing
```

Run `seed_cgpa` **before** `seed_curriculum`: a curriculum maps catalog courses, so the courses must exist first. (Administrators can also import a curriculum from the web UI — see **Admin curriculum import** below — using the same validation and write path.)

`seed_cgpa` upserts the grade scale by `grade`, courses by `code`, and prerequisites by pair, deleting stale edges. It runs inside `transaction.atomic()` and raises `CommandError` on malformed JSON, unknown prerequisite codes, or cycles. The seed file is `backend/cgpa/data/nsu_cse_courses.json` (11 grade entries, ~25 CSE/BSCSE courses).

`seed_curriculum` upserts `DegreeProgram` by `code`, `ProgramRequirement` by `(program, name)` and `CurriculumCourse` by `(program, course)`, deleting requirements and entries that are no longer in the file. It is idempotent (a second run reports `0 created`) and raises `CommandError` for a malformed file, `total_credits` that does not equal the sum of `required_credits`, duplicate requirement names, zero or more than one `open_credit` bucket, an unknown course code, a course listed twice, or a course pointing at a requirement name that does not exist. Failures abort the whole transaction, so a bad file leaves the database untouched.

### Curriculum files — `backend/cgpa/data/programs/`

One JSON file per program. `backend/cgpa/data/programs/README.md` documents the schema; in short:

```json
{
  "source_url": "https://www.northsouth.edu/...",
  "verified": false,
  "program": {
    "code": "BSCSE",
    "name": "B.Sc. in Computer Science and Engineering",
    "degree_type": "bsc",
    "department": "Department of Electrical & Computer Engineering (ECE)",
    "total_credits": 130,
    "catalog_year": "2024"
  },
  "requirements": [
    {"name": "Core Courses", "kind": "core", "required_credits": 62, "sort_order": 1},
    {"name": "Open Credit", "kind": "open_credit", "required_credits": 9, "sort_order": 6}
  ],
  "courses": [
    {"code": "CSE115", "requirement": "Core Courses", "is_required": true},
    {"code": "CSE425", "requirement": "Major Electives", "is_required": false}
  ]
}
```

**To add a program:** drop a new file into `data/programs/`, run `seed_curriculum --dry-run --file <path>` to validate it, then `seed_curriculum --file <path>`. No code change and no migration are needed; the program appears in the picker immediately (`is_active` defaults to true).

> **Curriculum accuracy:** northsouth.edu blocks automated fetches (HTTP 403), so curriculum content is entered by an administrator from the official department sheet — it is not scraped. The shipped `bscse.json` is a representative BSCSE curriculum marked `"verified": false` so the feature can be demonstrated; replace it with the official sheet before relying on it. Until then the UI copy describes progress as an estimate, like the CGPA itself.

### Admin curriculum import (web UI)

Administrators do not need the CLI. Admin accounts see a **Curriculum Admin** tab in place of the student **Degree Plan** tab — they do not study a degree, so the degree picker, progress buckets and term planner are not shown to them at all. The tab renders the curriculum console for accounts with the admin role (`accounts.permissions.IsAdminRole` — the same check the rest of the admin UI uses). It is absent for students, but hiding it is not the protection: every endpoint below enforces the role and returns `403` for anyone else.

**Department codes.** At the top of the console, *Department codes* lists every program with an editable **department code** — the last two digits of an NSU student ID that assign students to that program. Type the two digits and press **Save**; the panel calls `PATCH .../manage/` with `id_prefix`. A code must be exactly two digits and unique among active programs (a clash returns `400` and the panel shows the message), and clearing it turns automatic assignment off for that program. This is the same field the import payload sets as `program.id_prefix`.

The flow is two-step so nothing is written until an admin has seen the report:

1. Fill in the curriculum — the **guided form** (default), **Paste text** (paste the page as copied from the university site), or **Paste JSON**.
2. **Validate** — `POST /api/cgpa/curriculum/import/` with `dry_run: true`; the server parses, validates and returns a summary without touching the database.
3. **Save curriculum** — the same call with `dry_run: false`; it upserts the program and reports `created`/`updated` counts.

**Guided form (no JSON required).** The form collects the program's code, name, degree type, total credits, catalog year and department, then one row per requirement bucket (name, kind, required credits) with a box of course codes for that bucket — comma- or space-separated. It assembles the same payload the CLI accepts, with each bucket's codes nested under `courses`, so an administrator can enter a whole curriculum without writing any JSON:

```json
{
  "program": {"code": "BSCSE", "name": "…", "degree_type": "bsc", "total_credits": 130},
  "requirements": [
    {"name": "Core Courses", "kind": "core", "required_credits": 121,
     "courses": ["CSE115", "CSE215", "CSE225"]}
  ]
}
```

Two conveniences make real curricula importable without prep work:

- **`program.total_credits` is optional.** When it is omitted, the requirement credits are summed and used as the degree total. The form also leaves it blank by default and shows the running bucket total.
- **Unknown course codes are created.** A real curriculum lists far more courses than the starter catalog. Codes the catalog does not have are created as `Course` rows from the curriculum row (`title`, `credits`; default title = the code, default 3 credits) and the dry-run report lists them under `new_courses`, e.g. "3 new courses will be added to the catalog". Nothing is guessed silently — the admin sees the list before saving.

**Paste text (no structure required).** An administrator can copy the curriculum straight from the department page and paste it into **Paste text**; the server reads it with `backend/cgpa/curriculum_text.py` and builds the same payload the other modes produce. It understands the shape such sheets use:

```
B.Sc. in Computer Science and Engineering
Total Credits: 130

Core Courses (62 credits)
CSE115  Introduction to Programming   3
CSE215  Programming Language II       3
```

- The first meaningful line is the program name; a line starting `Program code:` (or a bare `BSCSE`) sets the code; otherwise a code is derived from the name (`B.Sc. in Computer Science and Engineering` → `BSCSE`).
- `Total Credits: N` sets the degree total. If the section headings add up to a different number, the section total is used and the preview warns about the mismatch (the importer requires the two to agree).
- A line with a number of credits — `Core Courses (62 credits)`, `GED Courses - 30 credits` — starts a bucket, and its kind is inferred from the name (`open credit`, `capstone`, `ged`, `math`/`science`, `elective`, else `core`/`other`). A bucket with no credit figure takes the sum of its courses.
- Any line that begins with a course code is a course row: `CSE115`, `CSE 115`, `CSE115L`, or several codes at once (`CSE115, CSE215`). The title and credit count after the code are optional; the catalog's own title and credits win when the course is already known.
- Headings such as `Department`, `Faculty`, `Course Code | Title | Credits` are ignored.

Nothing is written until the preview has been reviewed: the dry run returns `summary.parsed_from_text`, the buckets it found and `summary.warnings` (lines it skipped, duplicate codes, a missing name or total). Unreadable text returns `400` with a message describing the expected shape. The parsed result can then be saved as-is, or the same data can be loaded into the guided form for correction.

The panel can also start from an existing program: **Load existing** calls `GET /api/cgpa/programs/<code>/curriculum/`, which returns the program in the same importable shape and fills the form (or the JSON box), so an admin can edit and re-import it unchanged (this round-trip is covered by a test).

**Editing and deleting programs.** The panel lists every existing program under *Existing programs* with three actions. **Edit** loads that program into the guided form (same as *Load existing*), so its buckets, courses and details can be changed and saved through the normal validate-then-import flow. **Deactivate / Reactivate** calls `PATCH .../manage/` with `is_active`; a deactivated program disappears from the student picker but keeps its curriculum and every student's declared progress. **Delete** asks for confirmation and then calls `DELETE .../manage/`. Deletion is refused while any student has declared the program (`409`, the panel shows the "deactivate instead" message), so a program in use can never be removed out from under a student.

**Link fetching.** northsouth.edu serves curriculum as a web page, so a page link cannot be imported by itself — the panel says so and asks for the JSON. If the link points at a file that already serves the JSON (a raw GitHub file, an internal mirror), leaving the JSON box empty makes the server fetch it. Fetching is guarded against SSRF: only `http`/`https`, every resolved address must be globally routable (no loopback, private, link-local or metadata addresses), redirects are re-checked, the body is capped at 2 MB, the timeout is 10 s, and no cookies or credentials are sent. A link that is not JSON returns a message asking for a pasted body instead.

Validation is identical to the CLI because both call `backend/cgpa/curriculum_import.py`; a failure returns `400` with `{detail, error, errors}` and the specific reasons (credit-sum mismatch, duplicate requirement names, zero or more than one `open_credit` bucket, a course listed twice, or a course pointing at a missing requirement). `source_url` in the body overrides the file's own value, so a pasted link always becomes the provenance.

Additional endpoints:

- `GET /api/cgpa/programs/<code>/` — one program with its `requirements` (id, name, kind, required_credits, sort_order, course_count) and `courses` (code, title, credits, requirement, is_required). `404` for an unknown code.
- `GET /api/cgpa/programs/<code>/curriculum/` — the editor payload for an existing program (admin only).
- `PATCH /api/cgpa/programs/<code>/manage/` — edits a program's own details (admin only): `code`, `name`, `degree_type`, `total_credits`, `catalog_year`, `source_url`, `notes`, `department` (by name), `is_active`. The curriculum is untouched. When the program has requirement buckets, `total_credits` must equal their sum (change the buckets through the import form instead); an unknown `department` or a code another program already uses returns `400`.
- `DELETE /api/cgpa/programs/<code>/manage/` — deletes a program and its curriculum (admin only). It refuses with `409` and `errors.declared_by` while any student has declared the program, because their progress depends on it — deactivate it (`is_active: false`) instead.
- `POST /api/cgpa/curriculum/import/` — body `{source_url?, text?, curriculum?, dry_run?}`. `text` is plain curriculum text read by the server; `curriculum` may be a JSON object or a JSON string; when neither is sent the server fetches the JSON served at `source_url`. `dry_run` defaults to `true`. Returns `201` when a program was created and `200` when it was replaced.

## Testing

Backend (Django `TestCase` + DRF `APIClient`):

```bash
cd backend
python3 manage.py test cgpa -v 1
```

Covers CGPA math (empty, weighted, failing grade), cycle rejection, prerequisite statuses, eligibility labels, target-calculator edge cases, record CRUD and ownership, permission gates, seed idempotency, curriculum import (guided form, JSON, link, and pasted plain text — including total-credit mismatch warnings, unknown course creation, and rejection of unreadable text), and the curriculum progress/Open Credit allocation rules. The text reader itself lives in `backend/cgpa/curriculum_text.py`.

Frontend (Vitest + Testing Library):

```bash
cd frontend
npm test -- src/features/cgpa
```

Covers the summary card, target calculator and difficulty badge, course CRUD, the add-course modal and its validation, eligibility labels, the prerequisite chain, the error/retry path, the admin curriculum panel (guided form, paste text, paste JSON), and the pure helpers in `cgpaUtils.js`.
