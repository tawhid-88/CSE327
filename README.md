# CampusConnect AI Portal — Unified Team Project

**Course:** CSE327 – Software Engineering  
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
│   ├── lost_found/                 # Lost & Found listings with perceptual image hashing
│   ├── item_details/               # Item details & ownership verification hook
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

### Terminal 1: Backend
```bash
cd backend

# Activate virtual environment
source venv/bin/activate       # On Windows: venv\Scripts\activate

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

### Terminal 2: Frontend
```bash
cd frontend

# Install dependencies
npm install

# Start Vite dev server
npm run dev
```

Open your browser at **`http://localhost:5174/`** (or `http://localhost:5173/`).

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
