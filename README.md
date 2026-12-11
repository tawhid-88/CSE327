# CampusConnect AI Portal — Unified Team Project

**Course:** CSE327 – Software Engineering<br>
**Architecture:** Unified Fullstack Monorepo (`frontend/` + `backend/`)

---

## 🏛️ 1. Project Structure

The project has been standardized into two clean roots — **`frontend`** and **`backend`**:

```
CSE327/
├── backend/                        # Django REST Framework Application (port 8001)
│   ├── accounts/                   # Auth & User management (Google OAuth + Session auth)
│   ├── ai_guidance/                # Gemini-powered advising chat, memory & folders
│   ├── calendar_sync/              # Academic calendar, notice extraction & Gmail sync
│   ├── community/                  # Campus community posts and polls
│   ├── faculty_hours/              # Faculty Office Hours & Contact Board
│   ├── lost_found/                 # Lost & Found listings with perceptual image hashing
│   ├── item_details/               # Item details & ownership verification hook
│   ├── pabx_directory/             # University phone extension directory
│   ├── campusconnect_backend/      # Unified Django settings, CORS, and URL routing
│   ├── requirements.txt            # Unified Python dependencies
│   └── manage.py
│
├── frontend/                       # React (Vite) Application (port 5174 / 5173)
│   ├── src/
│   │   ├── features/
│   │   │   ├── accounts/           # Login, Signup, AuthContext, Password resets
│   │   │   ├── ai-guidance/        # Interactive AI chat interface & memory settings
│   │   │   ├── calendar/           # Month/Week view, event create & announcement import
│   │   │   ├── community/          # Community feed and polls
│   │   │   ├── faculty-hours/      # Searchable Faculty Office Hours & Contact Board
│   │   │   ├── home/               # Portal dashboard & quick launch cards
│   │   │   ├── lost-found/         # Item feed, report modals, similarity match desk
│   │   │   ├── pabx/               # University phone extension directory
│   │   │   └── shell/              # Global AppShell navbar & user profile card
│   │   ├── components/             # Reusable UI components (modals, cards)
│   │   ├── shared/                 # API client & auth utilities
│   │   └── App.jsx                 # Master React Router connecting all features
│   ├── vite.config.js              # Dev proxy (routes /api to 127.0.0.1:8001)
│   └── package.json
│
├── docs/                           # Project guides & feature documentation
│   ├── FACULTY_OFFICE_HOURS.md     # Faculty Office Hours API, roles & testing guide
│   └── calendar/                   # Torik's calendar API & testing documentation
│
└── README.md
```

---

## 🚀 2. How to Run Locally

Run the commands from the `CSE327` project root. If your terminal starts in its parent folder, first run `cd .\CSE327`. Keep the backend and frontend terminals open while developing.

### Before starting: local extraction tools

PDF uploads do **not** use Ollama, Gemini, or another AI model. The backend reads selectable PDF text directly and uses Tesseract OCR for scanned pages, then extracts event rows locally. Tesseract must be installed for scanned PDFs. On Windows, install it from the [UB Mannheim Tesseract builds](https://github.com/UB-Mannheim/tesseract/wiki); the default installation path is detected automatically. On macOS install it with `brew install tesseract`; on Debian/Ubuntu use `sudo apt install tesseract-ocr`. If it is installed elsewhere, set `TESSERACT_CMD` in `backend/.env`. English OCR is enabled by default; Bengali OCR additionally needs Bengali Tesseract language data and `PDF_OCR_LANGUAGES=eng+ben`.

Ollama and Qwen3-VL are still used for PNG/JPG image uploads, not for PDFs.

### Ollama and Qwen3-VL for image uploads

Install Ollama from [ollama.com/download](https://ollama.com/download), then start the Ollama service. The Ollama desktop app normally starts it automatically on Windows and macOS. On Linux, or when the service is not already running, start it in its own terminal:

```bash
ollama serve
```

In another terminal, download the model once and verify it is available:

```bash
ollama pull qwen3-vl:2b-instruct
ollama list
```

Keep Ollama running while using image extraction. Django connects to `http://localhost:11434`; it does not download or host the model itself. The defaults are in `backend/.env.example`:

```env
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen3-vl:2b-instruct
OLLAMA_TIMEOUT_SECONDS=240
```

If Ollama is not running or the model has not been pulled, image extraction returns an error and does not save an event.

### Terminal 1: Backend

#### Windows PowerShell

Run this block in PowerShell from the `CSE327` project root. Do not use the macOS/Linux block below in PowerShell.

```powershell
cd .\backend

# Create the environment if it does not already exist. Python 3.12 is recommended.
if (-not (Test-Path .\venv\Scripts\Activate.ps1)) { py -3.12 -m venv venv }
.\venv\Scripts\Activate.ps1

# Install the backend dependencies
python -m pip install -r requirements.txt

# Create your private local environment file once
if (-not (Test-Path .env)) { Copy-Item .env.example .env }

# Run migrations
python manage.py migrate

# Seed demo accounts and sample data
python manage.py seed_demo
python manage.py seed_calendar_demo
python manage.py seed_faculty_hours

# Start Django backend on port 8001
python manage.py runserver 127.0.0.1:8001
```

#### macOS/Linux (Bash/Zsh only)

The following commands use Bash/Zsh syntax such as `source` and `[ -f ... ]`. Do not run this block in Windows PowerShell.

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
python -m pip install -r requirements.txt
[ -f .env ] || cp .env.example .env
python manage.py migrate
python manage.py seed_demo
python manage.py seed_calendar_demo
python manage.py seed_faculty_hours
python manage.py runserver 127.0.0.1:8001
```

For Google sign-in, set `GOOGLE_CLIENT_ID` in `backend/.env` and add the exact frontend origin you use (for example, `http://localhost:5174`) to the OAuth client's **Authorized JavaScript origins** in Google Cloud Console. The environment example includes placeholders only; never commit `.env`.

Image uploads use local Ollama/Qwen3-VL and do not need a Gemini key. Pasted announcements and `.eml` imports require both `GEMINI_API_KEY` and `GEMINI_MODEL`, unless demo fixture mode is enabled.

### Terminal 2: Frontend

#### Windows PowerShell

Run this block in a separate PowerShell terminal from the `CSE327` project root.

```powershell
cd .\frontend

# Install dependencies
npm install

# Start Vite dev server
npm run dev
```

Open your browser at **`http://localhost:5174/`** (or `http://localhost:5173/`).

### Extract events from a poster or timetable

1. For scanned PDFs, install Tesseract OCR; searchable PDFs do not need it. PDF extraction is local and does not use Ollama or an AI model. For PNG/JPG images, make sure Ollama is running and `ollama list` shows `qwen3-vl:2b-instruct`.
2. In Calendar, choose **Import announcement** → **Upload PDF/image** and select a PDF or PNG/JPEG poster or timetable (maximum 10 MB; PDFs may contain up to 20 pages).
3. Click **Extract & Review**, then review, edit, add, or remove events. Check events marked for review carefully. If a row lists several possible class-time slots, choose the correct start and end times before confirming; the app will not guess or create duplicates for every slot.
4. Click **Confirm / Add to Calendar** to save all remaining reviewed events together. Extraction alone never saves events.

If image extraction fails, check that Ollama is reachable at `http://localhost:11434` and that the configured model name matches `ollama list`. For scanned PDFs, check that Tesseract and the required language data are installed. See [the calendar API guide](docs/calendar/API.md) for request details.

---

## 🔑 3. Default Demo Accounts

| Role | Username | Password | Email |
| :--- | :--- | :--- | :--- |
| **Admin** | `tawhid` | `tawhid1234` | `tawhid@northsouth.edu` |
| **Student** | `demo1` | `demo1234` | `demo1@demo.local` |
| **Student** | `demo2` | `demo1234` | `demo2@demo.local` |

---

## 🤝 4. Team Development Guidelines

To prevent merge conflicts and accidental file deletions:

1. **Only edit your assigned feature folders:**
   - **Frontend:** Work inside `frontend/src/features/<your-feature>/`
   - **Backend:** Work inside `backend/<your-app>/`
2. **Never delete root folders or other teammates' folders.**
3. **Always pull latest `main` before starting new feature branches:**
   ```bash
   git checkout main
   git pull origin main
   git checkout -b <feature-branch-name>
   ```
