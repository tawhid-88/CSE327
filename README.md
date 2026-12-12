# CampusConnect Portal

**Course:** CSE327 - Software Engineering<br>
**Architecture:** one repository with a React (Vite) frontend and a Django REST backend

CampusConnect is a university portal. After signing in, students use one place for an AI advising chat, a calendar, community posts, lost and found, the campus phone directory and notifications. Admins can also manage accounts and publish university-wide calendar events.

---

## 1. What is in the project

| Area | Backend app | Frontend feature | What it does |
| :--- | :--- | :--- | :--- |
| Accounts and profile | `accounts` | `accounts`, `profile` | Login, signup, Google sign-in, password reset, profile page |
| Manage users (admin) | `accounts` | `user-admin` | Admins see all users, turn accounts off or on, and delete accounts. Nobody can turn off or delete an admin or themselves |
| AI Guidance | `ai_guidance` | `ai-guidance` | AI chat with memory and folders, tools for the other apps, calendar import from a file |
| Calendar | `calendar_sync` | `calendar` | Month and week views, events, import from pasted text, PDF or picture, university-wide events (admins) |
| Community | `community` | `community` | Posts, comments, votes and polls |
| Faculty office hours | `faculty_hours` | `faculty-hours` | Searchable faculty office hours and contact board |
| Lost and found | `lost_found`, `item_details` | `lost-found` | Lost and found listings with image matching and ownership checks |
| Phone directory | `pabx_directory` | `pabx` | University phone extensions |
| Notifications | `notifications` | `notifications` | Bell in the top bar |
| Shell and home | - | `shell`, `home` | Global navigation bar, user card and the dashboard |

Some features need a student ID on the account. Without one the app shows: "Your student ID has not been added yet. Please wait for an admin."

---

## 2. Project structure

```
CSE327/
|-- backend/                        # Django REST Framework (port 8001)
|   |-- accounts/                   # Login, users, profile, admin user actions
|   |-- ai_guidance/                # AI chat, memory, folders, tools, calendar import from a file
|   |-- calendar_sync/              # Calendar, announcement import (text, PDF, picture)
|   |-- community/                  # Posts, comments, votes, polls
|   |-- faculty_hours/              # Faculty office hours and contact board
|   |-- lost_found/                 # Lost and found with image matching
|   |-- item_details/               # Item details and ownership verification
|   |-- pabx_directory/             # Phone extension directory
|   |-- notifications/              # Notifications and their API
|   |-- campusconnect_backend/      # Django settings, test settings, URL routing
|   |-- requirements.txt            # Python dependencies
|   |-- pytest.ini, conftest.py     # Test settings
|   `-- manage.py
|
|-- frontend/                       # React (Vite), port 5174
|   |-- src/
|   |   |-- features/               # one folder per feature (see the table above)
|   |   |-- components/             # Reusable UI components
|   |   |-- shared/                 # API client and auth helpers
|   |   `-- App.jsx                 # Router that connects all features
|   |-- vite.config.js              # Dev proxy: /api goes to 127.0.0.1:8001
|   `-- package.json
|
|-- docs/                           # Guides and feature notes (see section 8)
|-- run_project.bat                 # Windows: starts backend and frontend
`-- README.md
```

---

## 3. How to run locally

You need:
- Python 3.12 or newer (developed on 3.14) and Node.js with npm (developed on Node 24).
- Optional: a Gemini API key (AI features), a Groq API key (backup for the chat), Tesseract OCR (scanned PDFs), Ollama (picture reading without a Gemini key).

Run the commands from the `CSE327` project root. Keep the backend and frontend terminals open while developing.

### Terminal 1: Backend

#### Windows PowerShell

```powershell
cd .\backend

# Create the environment once
if (-not (Test-Path .\venv\Scripts\Activate.ps1)) { py -3 -m venv venv }
.\venv\Scripts\Activate.ps1

# Install the backend dependencies
python -m pip install -r requirements.txt

# Create your private settings file once, then open it and add your keys
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

# Run migrations
python manage.py migrate

# Seed demo accounts and sample data
python manage.py seed_demo
python manage.py seed_calendar_accounts
python manage.py seed_calendar_demo
python manage.py seed_faculty_hours

# Start the backend on port 8001
python manage.py runserver 127.0.0.1:8001
```

#### macOS/Linux (Bash/Zsh only)

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
python -m pip install -r requirements.txt
[ -f .env ] || cp .env.example .env
python manage.py migrate
python manage.py seed_demo
python manage.py seed_calendar_accounts
python manage.py seed_calendar_demo
python manage.py seed_faculty_hours
python manage.py runserver 127.0.0.1:8001
```

Phone directory data is loaded separately: `python manage.py seed_pabx` reads a JSON file (run `python manage.py seed_pabx --help` for its options).

### Terminal 2: Frontend

```powershell
cd .\frontend
npm install
npm run dev
```

Open **http://localhost:5174/** in your browser.

### Windows shortcut

After the first-time setup above (and `npm install` once), run `.\run_project.bat` from the project root. It runs the migrations, then starts the backend on `http://127.0.0.1:8001` and the frontend on `http://localhost:5174`, each in its own window.

---

## 4. Settings (`backend/.env`)

`backend/.env` is private and ignored by Git. Never commit it and never paste its values anywhere. `backend/.env.example` shows the names.

| Name | Used for | Notes |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | AI chat, pasted-text import, picture reading | Without it the AI features do not work |
| `GEMINI_MODEL` | Pasted-text import | A model name your key can use. A wrong name gives a "not found" answer from Google; the backup models are tried next |
| `GEMINI_TIMEOUT_SECONDS` | Pasted-text import | Seconds one call may take (default 30) |
| `GROQ_API_KEY` | Backup assistant in the AI chat | Optional |
| `GROQ_MODEL` | Backup assistant | Optional (default `openai/gpt-oss-120b`) |
| `GOOGLE_CLIENT_ID` | Google sign-in | Also add your frontend address (for example `http://localhost:5174`) to the OAuth client's Authorized JavaScript origins in Google Cloud Console |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `OLLAMA_TIMEOUT_SECONDS` | Picture reading without a Gemini key | See section 5.3 |
| `TESSERACT_CMD`, `PDF_OCR_LANGUAGES`, `PDF_OCR_TIMEOUT_SECONDS` | Scanned PDFs | See section 5.3 |
| `USE_MYSQL` or `DB_ENGINE=mysql`, with `MYSQL_DATABASE`, `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD` | MySQL | Without them the project uses SQLite (`backend/db.sqlite3`) |
| `CALENDAR_DEMO_MODE` | Demo | Pasted text uses built-in sample emails instead of Gemini, only when no Gemini key and model are set |

Other settings read in `backend/campusconnect_backend/settings.py`: `AI_RATE_LIMIT`, `ANNOUNCEMENT_IMAGE_MAX_BYTES`, `CALENDAR_TIME_ZONE`, `EML_MAX_BYTES`, `SIGNUP_EMAIL_DOMAIN`, and the Google settings for the Gmail connection (`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_TOKEN_ENCRYPTION_KEY`). The Gmail connection is not finished.

---

## 5. AI features

### 5.1 AI Guidance chat

- **Models.** The chat tries the Gemini models in the `MODELS` list in `backend/ai_guidance/gemini.py`, in order. One call may take 20 seconds.
- **Skip list.** A model that fails is skipped by the whole app for a while: 10 minutes after "limit reached" or "model not found", 60 seconds after other errors. A bad request never pauses a model. The list is kept in server memory, so a restart empties it.
- **Backup.** If every Gemini model fails and `GROQ_API_KEY` is set, a backup assistant on Groq answers. It uses a shorter prompt and the same tools. It cannot read attached files. If it fails too, the student sees "AI Guidance is very busy right now."
- **Progress.** While the AI works, the chat shows the real step, for example "Searching the phone directory...". The page asks `GET /api/ai/chats/<id>/progress/` once a second.
- **Tools.** The chat can count calendar events, add an event after the student says yes, open the calendar import, search the phone directory, search faculty office hours, search lost and found, search and read community posts, and save, read or delete memory notes. Tools only read, except adding a calendar event and memory notes.
- **Calendar import from the chat.** Attach a picture, PDF or text file with events and ask to add them. A review window opens, the student edits the events, and saves. Gemini reads the file, so this needs Gemini.

### 5.2 Calendar page: Import announcement

Open **Import announcement**. Nothing is saved until you click Confirm.

1. **Paste text** or **Upload PDF/image**, then click **Extract & Review**. This is one AI call.
2. Review, edit, add or remove events. If a row lists several possible time slots, choose the correct start and end times.
3. Click **Confirm / Add to Calendar**. The reviewed list is saved exactly as you see it, with no second AI call.

How each input is read:
- **Pasted text:** Gemini, using `GEMINI_MODEL` first and then four backup models.
- **PDF:** read locally with no AI (maximum 10 MB and 20 pages). Scanned pages use Tesseract OCR.
- **Picture (PNG, JPG):** Gemini when `GEMINI_API_KEY` is set, otherwise local Ollama.

Admins can tick "Publish university-wide" so all users see the event.

See [the calendar API guide](docs/calendar/API.md) for request details.

### 5.3 Local tools (optional)

**Tesseract OCR** is needed only for scanned PDFs. On Windows install it from the [UB Mannheim builds](https://github.com/UB-Mannheim/tesseract/wiki); the default path is found automatically. On macOS use `brew install tesseract`; on Debian/Ubuntu use `sudo apt install tesseract-ocr`. If it is installed elsewhere, set `TESSERACT_CMD`. English is the default; Bengali also needs its language data and `PDF_OCR_LANGUAGES=eng+ben`.

**Ollama** is used for pictures only when there is no Gemini key. Install it from [ollama.com/download](https://ollama.com/download), make sure it is running (`ollama serve`), and download the model once:

```bash
ollama pull qwen3-vl:2b-instruct
ollama list
```

The defaults are in `backend/.env.example`: `OLLAMA_BASE_URL=http://localhost:11434`, `OLLAMA_MODEL=qwen3-vl:2b-instruct`, `OLLAMA_TIMEOUT_SECONDS=240`.

---

## 6. Notifications and admin

- **Notifications.** The bell in the top bar shows unread notifications and checks for new ones about every 45 seconds while the tab is visible. The API is under `/api/notifications/`. When a university-wide event is confirmed, all other active users get one notification (events within 5 minutes are merged). Delete old ones by hand with `python manage.py delete_old_notifications` (`--days 90`, `--dry-run` to only count).
- **Admin.** An admin is a user with `is_staff`. Admins can publish university-wide events and open the Manage users page.

---

## 7. Demo accounts

For local development only. Run the seed commands from section 3 first.

| Username | Password | Role | Created by |
| :--- | :--- | :--- | :--- |
| `demo1` | `demo1234` | Student | `seed_demo` |
| `demo2` | `demo1234` | Student | `seed_demo` |
| `demo_student` | `demo12345` | Student | `seed_calendar_accounts` |
| `demo_admin` | `demo12345` | Admin | `seed_calendar_accounts` |

Notes:
- To make another user an admin, see `docs/CONNECTING_YOUR_APP.md` (`python manage.py make_admin <username>`).
- The seed commands do not set a student ID. Until an account has one, some features show "Your student ID has not been added yet." The same guide shows how to set one.

---

## 8. Tests

```powershell
# Backend (from backend/, with the venv active)
python -m pytest -q

# Frontend (from frontend/)
npm test
```

The AI Guidance tests use fake AI services, so no real Gemini or Groq call is made.

Guides in `docs/`:
- `CONNECTING_YOUR_APP.md` - how a new app joins the portal (read this first)
- `LEARNING_GUIDE.md` - what each part does
- `LOST_FOUND_README.md` - the lost and found feature
- `FACULTY_OFFICE_HOURS.md` - faculty office hours API, roles and testing
- `REAL_USER_TESTING.md` - testing with the shared login

---

## 9. Team development guidelines

To prevent merge conflicts and accidental file deletions:

1. **Only edit your assigned feature folders:**
   - **Frontend:** `frontend/src/features/<your-feature>/`
   - **Backend:** `backend/<your-app>/`
2. **Shared files** (`backend/campusconnect_backend/settings.py`, the project `urls.py`, `frontend/src/App.jsx`, this README) are changed in small steps, and the owner of the other apps is told.
3. **Never delete root folders or other teammates' folders.**
4. **Always pull the latest `main` before starting a new feature branch:**
   ```bash
   git checkout main
   git pull origin main
   git checkout -b <feature-branch-name>
   ```

---

## 10. Known limits

- The Gemini free plan has a small daily limit for each model (about 20 requests when this was written; check Google's current limits). The skip list and the Groq backup soften this but do not remove it.
- The Groq backup is limited too. For the default model the free limits were 8,000 tokens per minute and 200,000 per day when this was written (see your Groq console).
- Reading files (pictures, PDFs) in the AI chat always needs Gemini.
- The model skip list and the chat's progress step live in server memory. They work with the single development server and are empty after a restart.
- The Gmail connection is not finished.
