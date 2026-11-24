# CampusConnect AI: Academic Calendar & Email-Announced Event Sync

CSE327 module. Standalone build (own mini-shell + dev login) designed to be merged into the main portal.
UI follows the approved "Calendar & Events" screen: Month/Week calendar, category colours, and a "Synced from email" panel.

**Stack:** React (Vite) · Django REST Framework · MySQL (SQLite for zero-setup dev/tests) · JWT · PaddleOCR (local, open source).

## How it works (one paragraph)
An announcement (pasted text, an `.eml` file, or a `.png`, `.jpg`, or `.jpeg` image) is processed by the backend. PaddleOCR reads image text locally; a conservative local parser recognizes only explicit dates and times, and the **validation layer** flags every extracted event as *needs review* before the
**importer** saves the announcement + events in one transaction, skipping duplicates. React reads events back through the API.

```
React (CalendarPage) ──JSON/JWT──▶ Django views ──▶ importer ──▶ local extraction (PaddleOCR + rules) ──▶ validation
                                        │               └──────────▶ MySQL (Announcement, CalendarEvent)
                                        └─ permissions.py (who can see/edit what)
```

## Folder structure
```
backend/
  config/                      settings.py (env-driven), urls.py, settings_test.py
  calendar_sync/               THE MODULE (copy this folder when merging)
    models.py  serializers.py  views.py  urls.py  permissions.py
    services/
      extraction.py            PaddleOCR + explicit-date parser + demo fixtures
      validation.py            server-side checks of extracted event candidates
      importer.py              transaction + de-duplication
      dates.py                 timezone helpers (Asia/Dhaka)
      email_providers/         base.py (interface) · sample.py (demo) · eml.py (safe parser) · gmail.py (NOT implemented)
    management/commands/seed_calendar_demo.py
    tests/                     focused backend test suite
frontend/src/
  features/calendar/           THE MODULE (copy this folder when merging)
    CalendarPage.jsx  MonthGrid  WeekGrid  CalendarToolbar  CategoryLegend
    EventDetailsPanel  SourceInfo  EventEditForm  SyncedEventsList  ImportAnnouncementModal
    categoryConfig.js  dateUtils.js  calendarApi.js  useCalendarEvents.js  __tests__/
  shared/                      apiClient.js (JWT fetch wrapper) · auth.js/AppShell/DevLogin = STANDALONE ONLY
docs/  API.md  LEARNING_GUIDE.md  REAL_USER_TESTING.md
```

## Run it locally

The first-run script detects the repository location, creates local environments/settings, installs dependencies, initializes SQLite/demo data, and opens both servers. It requires Python 3.10–3.12 (the Python launcher is recommended) and Node.js 18 or newer. Install [Python](https://www.python.org/downloads/) and [Node.js LTS](https://nodejs.org/) first if needed. No machine-specific `.env`, Python virtual environment, or `node_modules` are included.

### Backend — Windows PowerShell
```powershell
cd path\to\campusconnect-calendar
.\run.ps1
```
If PowerShell blocks scripts, run `powershell -NoProfile -ExecutionPolicy Bypass -File .\run.ps1`. The first run may take several minutes while Python packages are installed. PaddleOCR downloads its pretrained models when the first image is processed. Keep `backend/.env` and `frontend/.env.local` local and never commit or share them. Use `.\run.ps1 -SetupOnly` to install dependencies and prepare the database without opening the servers.

To run the backend manually on Windows:
```powershell
cd backend
if (-not (Test-Path ".env")) { Copy-Item ".env.example" ".env" }
py -3.12 -m venv venv # once per computer
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo
python manage.py seed_calendar_demo
python manage.py runserver 127.0.0.1:8001
```
In Command Prompt, activate with `venv\Scripts\activate.bat`; in PowerShell, use `.\venv\Scripts\Activate.ps1`.

### Backend — macOS / Linux
```bash
cd backend
python3.12 -m venv venv && source venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py seed_demo
python manage.py seed_calendar_demo
python manage.py runserver 127.0.0.1:8001
```

### Frontend — open a second terminal
```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```
Open the Vite URL shown in the terminal (normally `http://localhost:5173`). Keep the backend running at `http://127.0.0.1:8001`. In PowerShell, `npm.cmd` can be used in place of `npm` if execution-policy restrictions block the `npm.ps1` wrapper.

On Windows, `.\run.ps1` launches the backend and frontend in separate PowerShell windows; stop each with Ctrl+C. `seed_demo` creates `demo_student` and `demo_admin`; `seed_calendar_demo` imports the sample announcements. Both accounts use the local demo password `demo12345`. `DevLogin` is a **temporary standalone development login**, not the planned shared CampusConnect login. It does not authenticate university credentials and should not be used as production authentication.

### Run entirely from VS Code on Windows
Open the repository folder in VS Code, then use **Terminal → Run Task…**:
1. Run **CampusConnect: Prepare** once on the PC (or again after dependencies/settings change). This installs and prepares the local app in the VS Code terminal.
2. Run **CampusConnect: Backend**, then **CampusConnect: Frontend**. Both servers stay in dedicated VS Code terminal tabs; open `http://localhost:5173`.
3. Stop each server with the terminal's stop button or Ctrl+C.

These tasks use the same local setup as `run.ps1` but keep server windows inside VS Code.

### Tests
```bash
# backend
cd backend
python -m pytest

# frontend (from a separate terminal)
cd frontend
npm test
```
Run `npm ci` before frontend tests if dependencies are missing. See [`docs/REAL_USER_TESTING.md`](docs/REAL_USER_TESTING.md) for adding a second local test student and a manual test checklist. Tests should be run on your own Windows environment after dependencies are installed; no machine-specific environments are bundled in this ZIP.

### Using MySQL (the project's target database)
```sql
CREATE DATABASE campusconnect CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'campusconnect'@'localhost' IDENTIFIED BY 'a-strong-password';
GRANT ALL PRIVILEGES ON campusconnect.* TO 'campusconnect'@'localhost';
```
Then `pip install -r requirements-mysql.txt`, set `DB_ENGINE=mysql` + `DB_*` in `.env`, and run `python manage.py migrate`.
Needs MySQL ≥ 8.0.16 (check constraints). **Not run against MySQL in this build; see Limitations.**

## Testing the email → calendar workflow
1. Sign in as `demo_student`. The side panel already lists seeded SAMPLE events.
2. Click a date in the month or week calendar to add a private event directly.
3. Click **Import announcement → Load a sample email → Preview** (nothing is saved) → **Import**. Import it again: it is reported as already imported.
4. Try the **"Resume workshop"** sample ("sometime next month"): it is saved as *Needs review* with **no date**. Open it → Edit → set a date → Confirm → it appears on the grid.
5. Try **Upload .eml** or **Upload image** with an announcement image (`.png`, `.jpg`, or `.jpeg`). PaddleOCR reads image text locally, then the parser recognizes explicit dates and times. Preview the event candidate and review it before importing; relative or incomplete dates are not inferred.
6. **Run demo sync (simulated)** imports all built-in samples. It is labelled simulated everywhere: it never touches a real mailbox.
7. Sign in as `demo_admin` (staff): "Publish university-wide" events are visible to every user; private ones stay private.

## Local image extraction
The backend uses [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) (Apache-2.0); no Gemini key or external AI service is used. Its pretrained OCR models are downloaded when the first image is processed, so that first run needs network access. For OS-specific PaddlePaddle CPU/GPU installation steps, see the [PaddleOCR installation guide](https://www.paddleocr.ai/latest/en/version3.x/installation.html). The API status reports `"extraction_backend": "paddleocr-local"`.

## Rules of the calendar (so nothing is silently invented)
- Dates are decided in **Asia/Dhaka**; the API sends `start_date` as `"YYYY-MM-DD"`, so the browser never converts timezones.
- No explicit clock time ⇒ **all-day**. No clear date ⇒ saved **undated, pending review**, never on the grid, never confirmable until a date is set.
- Doubtful extractions (ambiguous date, low confidence, implausible year, bad time, end before start) ⇒ pending review.
- All-day events store the *last* day (inclusive) in `end_at`; timed events end exclusively.
- Duplicates are blocked three ways: message ID, content fingerprint (hash of subject+sender+body), and per-event key (title+start), so reminder emails don't add copies.
- The email body is **not stored**: only subject, sender, received time, a hash, and status.
- Private events: owner only. University events: staff publish; everyone signed-in sees confirmed ones; only staff edit. Others' data returns 404.

## Merging into the main project
1. Copy `backend/calendar_sync/` → add `"calendar_sync"` to `INSTALLED_APPS` and `path("api/calendar/", include("calendar_sync.urls"))` to the root URLs.
2. Copy the `CALENDAR MODULE` settings from `config/settings.py` (time zone, `EML_MAX_BYTES`, `ANNOUNCEMENT_IMAGE_MAX_BYTES`, throttle rate `ai_extraction`, `CORS`).
3. Install `paddleocr`, `paddlepaddle`, and `python-dotenv`, then `python manage.py migrate`. Models use `settings.AUTH_USER_MODEL`, so they follow the team's user model.
4. Frontend: copy `src/features/calendar/` and mount `<CalendarPage />` in the shared layout. Replace `shared/apiClient.js`/`auth.js` with the team's client (keep the same `get/post/patch` shape), and map the tokens in `styles/tokens.css`.
5. Delete the standalone-only pieces: `AppShell`, `DevLogin`, `/api/auth/token/` routes.
6. If the main project already has an events/announcements model, review `models.py` first and reuse instead of duplicating.

## Known limitations (honest list)
- **MySQL was not available in the build environment.** Everything was run on SQLite. Constraints were chosen to be MySQL-compatible (no partial indexes), but run `migrate` + `pytest` against MySQL before relying on it.
- **Local parsing is intentionally conservative.** Only explicit ISO or English named-month dates are parsed; relative dates and ambiguous numeric dates are left unextracted. PaddleOCR's first image inference downloads pretrained model files. Event candidates are marked for review and should be checked against the source announcement.
- **Gmail / university-mail fetching is NOT implemented.** The Gmail provider reports "not available"; some OAuth scaffolding exists, but it does not fetch or sync messages. Nothing reads a real mailbox automatically; import is manual or the simulated demo.
- **Layout was not checked in a real browser** (none available). It follows the measured design tokens, and behaviour is covered by jsdom tests, but check the visuals yourself, especially on phones.
- Rate limiting uses Django's default per-process cache; use a shared cache (e.g. Redis) in production.
- Failed extraction attempts are not persisted (nothing is saved, the user retries). There is no background retry queue.
- JWT is kept in `localStorage` in the standalone dev login only; the main portal's login decides this when merged.
- Manrope font is named in CSS but not bundled; the browser falls back to a system font unless the portal loads it.
- Demo fixtures only recognize the built-in sample announcements.
