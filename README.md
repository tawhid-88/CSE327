# CampusConnect AI Portal — Unified Team Project

**Course:** CSE327 – Software Engineering
**Architecture:** Unified Fullstack Monorepo (`frontend/` + `backend/`)

**Local runtimes:** Python 3.12 and Node.js 20.19+ (or 22.12+).

---

## 🏛️ 1. Project Structure

The project has been standardized into two clean roots — **`frontend`** and **`backend`**:

```
CSE327/
├── backend/                        # Django REST Framework Application (port 8001)
│   ├── accounts/                   # Auth & User management (Google OAuth + Session auth)
│   ├── ai_guidance/                # Gemini-powered advising chat, memory & folders
│   ├── calendar_sync/              # Academic calendar, notice extraction & Gmail sync
│   ├── lost_found/                 # Lost & Found listings with perceptual image hashing
│   ├── item_details/               # Item details & ownership verification hook
│   ├── campusconnect_backend/      # Unified Django settings, CORS, and URL routing
│   ├── requirements.txt            # Unified Python dependencies
│   └── manage.py
│
├── frontend/                       # React (Vite) Application (port 5174)
│   ├── src/
│   │   ├── features/
│   │   │   ├── accounts/           # Login, Signup, AuthContext, Password resets
│   │   │   ├── ai-guidance/        # Interactive AI chat interface & memory settings
│   │   │   ├── calendar/           # Month/Week view, event create & announcement import
│   │   │   ├── home/               # Portal dashboard & quick launch cards
│   │   │   ├── lost-found/         # Item feed, report modals, similarity match desk
│   │   │   └── shell/              # Global AppShell navbar & user profile card
│   │   ├── components/             # Reusable UI components (modals, cards)
│   │   ├── shared/                 # API client & auth utilities
│   │   ├── App.jsx                 # Master React Router connecting all features
│   │   └── vite.config.js          # Dev proxy (routes /api to 127.0.0.1:8001)
│   └── package.json
│
├── docs/                           # Project guides & feature documentation
│   └── calendar/                   # Torik's calendar API & testing documentation
│
└── README.md
```

---

## 🚀 2. How to Run Locally

### Windows PowerShell

Open two PowerShell terminals from the repository root.

#### Terminal 1: Backend

```powershell
Set-Location .\backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
if (!(Test-Path .\.venv\Scripts\Activate.ps1)) { py -3.12 -m venv .venv }
. .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py seed_calendar_demo
python manage.py runserver 127.0.0.1:8001
```

Keep this terminal open; wait until Django reports that it is serving on port 8001.

#### Terminal 2: Frontend

```powershell
Set-Location .\frontend
npm install
npm run dev
```

Open **`http://localhost:5174/`** after Vite is ready.

The backend `.env` must contain a valid Google OAuth web client ID in `GOOGLE_CLIENT_ID` for Google login and account creation. New account signup uses a verified `@northsouth.edu` Google account. After seeding, password login is available with `demo_student` / `demo12345`.

### macOS/Linux (manual)

#### Terminal 1: Backend

```bash
cd backend

[ -f .env ] || cp .env.example .env
# Keep an existing .env; do not overwrite it.
# Set GOOGLE_CLIENT_ID to a valid Google OAuth web client ID; an empty value disables signup.
# Set DJANGO_SECRET_KEY; generate one with:
python -c "import secrets; print(secrets.token_urlsafe(50))"

# Activate virtual environment
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Run migrations
python manage.py migrate

# Seed demo accounts and sample data
python manage.py seed_demo
python manage.py seed_calendar_demo

# Start Django backend on port 8001
python manage.py runserver 127.0.0.1:8001
```

#### Terminal 2: Frontend
```bash
cd frontend

# Install dependencies
npm install

# Start Vite dev server
npm run dev
```

Open your browser at **`http://localhost:5174/`**.

---

## 🔑 3. Default Demo Accounts

Run both seed commands from the setup section to create these local demo accounts:

| Role | Username | Password | Created by |
| :--- | :--- | :--- | :--- |
| **Admin** | `demo_admin` | `demo12345` | `seed_calendar_demo` |
| **Student** | `demo_student` | `demo12345` | `seed_calendar_demo` |
| **Student** | `demo1` | `demo1234` | `seed_demo` |
| **Student** | `demo2` | `demo1234` | `seed_demo` |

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

## Calendar data and tests

The unified SQLite database defaults to `backend/campusconnect.sqlite3` so the earlier standalone calendar database (`backend/db.sqlite3`) remains untouched. `python manage.py seed_calendar_demo` creates fresh local calendar demo accounts and sample events; calendar data is not automatically copied from the standalone database.

Run the focused calendar checks with:

```bash
cd backend
python -m pytest
cd ../frontend
npm test
npm run build
```
