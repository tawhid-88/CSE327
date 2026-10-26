# CampusConnect AI Portal — AI-Based Lost & Found Module

**Course:** CSE327 – Software Engineering (Sec 02)  
**Instructor:** Dr. Md Adnan Arefeen  
**Module Assignee:** Tawhid Hasan (ID: 2413054042)  
**Assigned Feature:** Feature 2 — *AI-Based Lost & Found System* (Frontend & Backend)

---

## 📖 1. Overview & Architecture

CampusConnect AI brings smart campus services into a unified portal. This module implements the complete full-stack **AI-Based Lost & Found System** with multimodal matching, ownership challenge verification, and a pluggable integration hook for your teammate's **Item Details** view.

```
CSE327/
├── .gitignore                      # Configured to ignore node_modules, venv, and cache
├── README.md                       # Complete documentation & GitHub merging guide
├── CampusConnect_AI_...docx        # Original course proposal specification
├── frontend/                       # React (Vite) Application
│   ├── src/
│   │   ├── components/
│   │   │   ├── Sidebar.jsx         # Dark navy sidebar navigation matching proposal
│   │   │   ├── ItemCard.jsx        # Listing card with status badge & details hook
│   │   │   ├── AIMatchPanel.jsx    # Side-by-side comparison, match score & claim form
│   │   │   ├── ReportModal.jsx     # Dialog to report Lost or Found items with photo
│   │   │   └── TeammateDetailsModal.jsx # Designated hook for teammate's details page
│   │   ├── services/
│   │   │   └── api.js              # REST client with offline fallback support
│   │   ├── App.jsx                 # Main stateful dashboard
│   │   ├── App.css                 # Pixel-perfect responsive styling
│   │   └── index.css               # Global typography & design tokens
│   ├── package.json
│   └── vite.config.js
└── backend/                        # Django REST Framework Application
    ├── campusconnect_backend/      # Core settings, CORS, and URL routing
    ├── lost_found/                 # Lost & Found Django App
    │   ├── models.py               # Item and Claim models with image hashing
    │   ├── views.py                # REST ViewSets & featured match endpoint
    │   ├── serializers.py          # Data serialization & secure answer masking
    │   ├── ai_matching.py          # ImageHash + textual similarity scoring
    │   └── urls.py                 # Endpoint routing
    ├── requirements.txt            # Python dependencies
    └── manage.py
```

---

## 🤝 2. Teammate Integration: Item Details View

In accordance with course division:
> **"Items will be clickable and the details showing option is for another person to build."**

This module has been prepared so your teammate can integrate their work without merge conflicts:

### How it works:
1. **Frontend Click Hook:**  
   In [`frontend/src/components/ItemCard.jsx`](file:///Users/tawhid/Desktop/CSE327/frontend/src/components/ItemCard.jsx), clicking the card or the **"Details"** button calls `onOpenDetails(item)`.
2. **Drop-in Modal / Route:**  
   [`frontend/src/components/TeammateDetailsModal.jsx`](file:///Users/tawhid/Desktop/CSE327/frontend/src/components/TeammateDetailsModal.jsx) receives the full `item` object. Your teammate can replace the contents of this component or link it to their route (`/items/:id`) seamlessly.
3. **Backend API for Details:**  
   The endpoint `GET http://127.0.0.1:8001/api/lost-found/items/<id>/` is already live and serves all required details (title, category, location, date, photo URL, description, and status).

---

## 🚀 3. How to Run Locally

### Terminal 1: Backend (Django REST Framework)
```bash
cd backend

# Create & activate virtual environment (if not already done)
python3 -m venv venv
source venv/bin/activate       # On Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Run migrations & seed proposal items
python manage.py makemigrations lost_found
python manage.py migrate
python manage.py shell -c "from lost_found.views import seed_sample_data_if_needed; seed_sample_data_if_needed()"

# Start backend server on port 8001
python manage.py runserver 127.0.0.1:8001
```
*API is accessible at:* `http://127.0.0.1:8001/api/lost-found/items/`

### Terminal 2: Frontend (React + Vite)
```bash
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev
```
*Open in your browser:* **`http://localhost:5173/`**

---

## 🐙 4. Step-by-Step GitHub Setup & Merging Workflow

Follow these exact steps to push your module to GitHub and merge with your group members.

### Step 1: Initialize Git in the Project (If Not Initialized)
In the project root directory (`CSE327/`):
```bash
# Initialize local Git repository
git init

# Make sure you are on the main branch
git branch -M main
```

---

### Step 2: Connect to Your Team's Remote GitHub Repository
Replace `<GITHUB_REPO_URL>` with your team's GitHub repository link:
```bash
git remote add origin <GITHUB_REPO_URL>
```
*(Example: `git remote add origin https://github.com/your-team/CampusConnect-AI.git`)*

If your team already pushed files to `main`, first pull the latest code:
```bash
git pull origin main --allow-unrelated-histories
```

---

### Step 3: Create Your Feature Branch
Never push work directly to `main`. Create an isolated feature branch for your module:
```bash
git checkout -b feature/lost-and-found
```

---

### Step 4: Stage, Review, and Commit Your Files
Check which files will be tracked (the `.gitignore` automatically excludes `node_modules` and `venv`):
```bash
git status
```

Stage and commit:
```bash
git add .
git commit -m "feat(lost-found): implement lost & found UI, AI matching engine, and claims API"
```

---

### Step 5: Push Your Branch to GitHub
```bash
git push -u origin feature/lost-and-found
```

---

### Step 6: Create a Pull Request (PR) on GitHub
1. Go to your team's GitHub repository in your browser.
2. You will see a yellow banner: **"feature/lost-and-found had recent pushes. Compare & pull request"**.
3. Click **"Compare & pull request"**.
4. Set:
   - **Base branch:** `main`
   - **Compare branch:** `feature/lost-and-found`
5. Fill out the PR description:
   ```markdown
   ### Module: AI-Based Lost & Found System
   - **Assignee:** Tawhid Hasan
   - **Frontend:** Responsive React dashboard with sidebar, recent listings, and claim panel.
   - **Backend:** Django REST API with AI image hashing & text matching.
   - **Integration:** Prepared ItemCard details hook for teammate's details component.
   ```
6. Click **"Create pull request"**.

---

### Step 7: Review & Merge on GitHub
1. Ask one of your group members to review the PR.
2. Once approved, click the green **"Merge pull request"** button on GitHub (choose **"Squash and merge"** or **"Create a merge commit"**).
3. Confirm the merge. Your module is now successfully merged into `main`!

---

### Step 8: Keep Your Local Repository Synced
After merging on GitHub, update your local machine:
```bash
# Switch back to local main
git checkout main

# Pull the freshly merged code
git pull origin main
```

Whenever your teammates add their pages (e.g., PABX, CGPA Calculator, or Item Details), simply run `git pull origin main` to get their latest modules without overwriting your own!
