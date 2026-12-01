# Calendar & Events

The calendar is a feature in the unified CampusConnect application, not a separate shell. Its code remains grouped by feature:

- Backend: `backend/calendar_sync/` — Django models, serializers, API views, permissions, services, and tests.
- Frontend: `frontend/src/features/calendar/` — the calendar page, event components, API adapter, date utilities, and tests.

## Architecture

```text
React Router (/calendar)
  -> shared AppShell and accounts authentication
  -> features/calendar/CalendarPage
  -> shared API client -> /api/calendar/*
  -> campusconnect_backend.urls -> calendar_sync.urls
  -> views -> services -> models
```

`CalendarPage` is exported from `frontend/src/features/calendar/index.js` and mounted by the main router in `frontend/src/App.jsx`. The backend app uses the shared `accounts.User` model and the unified settings in `backend/campusconnect_backend/`.

Calendar HTTP endpoints require an authenticated account. Session authentication is used by the portal login; the shared API client also supports the configured JWT flow. Calendar logic stays in `calendar_sync/services/`, while views validate requests and return API responses.

Announcement text and visual uploads are processed on the backend. PDFs use PyMuPDF for selectable text and Tesseract OCR for scanned pages; PNG/JPG images use Ollama with Qwen3-VL. The conservative parser extracts explicit dates and times, and extracted events must be reviewed before saving. Gmail OAuth scaffolding does not provide automatic mailbox synchronization.

## Run locally

Use Python 3.12 and Node.js 20.19+ (or 22.12+).

### Backend — Windows PowerShell

```powershell
cd backend
py -3.12 -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
python manage.py migrate
python manage.py seed_demo
python manage.py seed_calendar_demo
python manage.py runserver 127.0.0.1:8001
```

Set `DJANGO_SECRET_KEY` in `backend/.env` to a local secret before using the app beyond development. Keep `.env` private.

### Frontend

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Open `http://localhost:5174`. Vite proxies `/api` requests to the backend.

### Tests

```powershell
cd backend
python -m pytest

cd ..\frontend
npm test
npm run build
```

## Local database

SQLite uses `campusconnect.sqlite3` by default (configurable with `SQLITE_DB_NAME`). The standalone calendar database at `backend/db.sqlite3` is left untouched because its user table predates the unified `accounts.User` model; its data is not automatically migrated. Run `seed_calendar_demo` to recreate local calendar demo accounts and sample events in the unified database.

## Calendar behavior

- Dates use `Asia/Dhaka`; the API sends date strings so the browser does not shift events across time zones.
- Events without a clear date remain undated and need review; the app does not infer relative or ambiguous dates.
- Private events are owner-only. Confirmed university-wide events are visible to signed-in users; only staff can edit them.
- Duplicate announcements and events are skipped by the importer.
- Announcement bodies are not stored. Gmail sync is not implemented; imports are manual or simulated.

