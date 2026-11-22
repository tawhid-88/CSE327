# CampusConnect AI — Lost & Found Feature Documentation

**Course:** CSE327 – Software Engineering  
**Module:** Feature 2 — *AI-Based Lost & Found System with Similarity Matching & Anti-Fraud Verification*  
**Assignee:** Tawhid Hasan (ID: 2413054042)  
**Location:** `frontend/src/features/lost-found/` & `backend/lost_found/`

---

## 📖 1. Feature Overview & Architecture

The **Lost & Found System** provides intelligent, end-to-end recovery of lost personal belongings across the university campus. It replaces traditional, manual bulletin boards with:
1. **Automated Multimodal Matching:** Simultaneously matches reported items using perceptual image hashes, text token similarity, date proximity, and campus location.
2. **Anti-Fraud Secret Ownership Verification:** Prevents malicious users from falsely claiming valuables by challenging claimants with a secret question verified via **Google Gemini AI**.
3. **Dedicated Teammate Hook:** Provides an isolated modal integration point (`TeammateDetailsModal`) for teammate Riyad's Item Details feature without code collisions.

### System Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                       React Frontend                        │
│                 (LostFoundPage.jsx)                         │
│   ┌───────────────────────────┬─────────────────────────┐   │
│   │   Feed & Search Toolbar   │  AI Match / Claim Desk  │   │
│   │   (ItemCard & Filters)    │    (AIMatchPanel.jsx)   │   │
│   └───────────────────────────┴─────────────────────────┘   │
└──────────────────────────────┬──────────────────────────────┘
                               │ HTTP / REST APIs
                               ▼
┌─────────────────────────────────────────────────────────────┐
│                    Django REST Framework                    │
│                      (backend/lost_found)                   │
│   ┌───────────────────────────┬─────────────────────────┐   │
│   │     ItemViewSet (CRUD)    │  ClaimViewSet (Verify)  │   │
│   └─────────────┬─────────────┴────────────┬────────────┘   │
└─────────────────┼──────────────────────────┼────────────────┘
                  │                          │
                  ▼                          ▼
      ┌───────────────────────┐  ┌───────────────────────┐
      │   ImageHash (dHash)   │  │   Google Gemini AI    │
      │   Perceptual Vision   │  │   Semantic Evaluation │
      └───────────────────────┘  └───────────────────────┘
```

---

## 📁 2. File Organization

```
frontend/src/features/lost-found/
├── LostFoundPage.jsx        # Main stateful dashboard (feed, filters, search, layout)
├── index.js                 # Public export interface for App.jsx
└── README.md                # Feature documentation & presentation guide

frontend/src/components/
├── ItemCard.jsx             # Item card with badges, reporter, Select & Details buttons
├── AIMatchPanel.jsx         # Comparison panel, match percentage, and claim challenge form
├── ReportModal.jsx          # Modal to report Lost or Found items with secret challenge setup
└── TeammateDetailsModal.jsx # Drop-in container for teammate's detailed item view

backend/lost_found/
├── models.py                # Item (dHash, secret question/answer) & Claim models
├── views.py                 # ItemViewSet (filtering, matches) & ClaimViewSet (verification)
├── serializers.py           # Serialization & secret answer masking
├── ai_matching.py           # Multi-factor hybrid scoring algorithm
├── gemini_vision.py         # Google Gemini Vision analysis & semantic verification
└── urls.py                  # Endpoint routing
```

---

## 🔍 3. Component Breakdown & Button Interactions

### 1. `LostFoundPage.jsx` (Root Dashboard)
* **Active Filter Tabs (`All Items`, `Lost Items`, `Found Items`, `Recently Resolved`):**
  - **Handler:** `handleFilterClick(filter)` -> updates `activeFilter` state.
  - **API Call:** `GET /api/lost-found/items/?item_type=LOST` (or `FOUND` or `status=CLAIMED`).
  - Active feed displays only unresolved (`status='OPEN'`) items; clicking **Recently Resolved** queries `status='CLAIMED'` to show successful recoveries.
* **Search Input:**
  - Real-time client-side and backend filtering matching title, category, description, and location.
* **Top Action Buttons (`+ Report lost item`, `+ Report found item`):**
  - **Handler:** `handleOpenReport('LOST' | 'FOUND')`.
  - Sets `reportModalType` and opens `ReportModal.jsx`.

---

### 2. `ReportModal.jsx` (Item Creation & Challenge Setup)
* **Fields:** Item Title, Category, Date, Location, Description, Photo upload.
* **Secret Challenge Setup:**
  - **Verification Question:** Asked to future claimants (e.g., *"What card is inside the front pocket?"*).
  - **Expected Secret Answer:** Stored securely in backend (e.g., *"City Bank Debit Card"*).
* **Submission:**
  - **Handler:** `handleSubmit(e)` -> calls `createItem(formData)`.
  - **API Call:** `POST /api/lost-found/items/` (`multipart/form-data`).
  - **Backend Action:** Automatically computes a 64-bit difference hash (`dHash`) using Pillow and ImageHash, storing the fingerprint in MySQL (`image_hash`).

---

### 3. `ItemCard.jsx` (Feed Item Display)
* **Select Button:**
  - **Handler:** `onSelect(item)`.
  - Sets `selectedItem` in `LostFoundPage.jsx`, bringing up `AIMatchPanel.jsx` in the right column.
* **Details Button:**
  - **Handler:** `onOpenDetails(item)`.
  - Opens `TeammateDetailsModal.jsx` passing the full item object (Riyad's designated module).

---

### 4. `AIMatchPanel.jsx` (Similarity Matching & Claim Submission)
* **Automatic Matching:**
  - When an item is selected, calls `fetchItemMatches(selectedItem.id)`.
  - **API Call:** `GET /api/lost-found/items/<id>/matches/`.
  - Backend runs `compute_match_score()` against all items of the opposite type (`LOST` vs `FOUND`), sorting candidates from highest score (e.g. `95% Match`) to lowest.
* **Ownership Challenge Claim Form:**
  - Displays the finder's challenge question.
  - User fills in: Claimant Name, Contact Email, Student ID, and their **Answer to the Question**.
  - **Button:** `Submit Ownership Claim`.
  - **API Call:** `POST /api/lost-found/claims/`.

---

## 🤖 4. AI & Anti-Fraud Algorithms Under the Hood

### A. The Hybrid Similarity Matching Formula (`ai_matching.py`)
To avoid slow and costly cloud API calls on every pair of items, matching is calculated locally on the backend using a composite multi-factor score:

$$\text{Final Match Score} = (0.35 \times S_{\text{image}}) + (0.35 \times S_{\text{text}}) + (0.20 \times S_{\text{date}}) + (0.10 \times S_{\text{location}})$$

1. **Perceptual Image Hash ($S_{\text{image}}$):**  
   Compares the 64-bit difference hashes using bitwise Hamming Distance:
   $$S_{\text{image}} = \max\left(0, 100 - \frac{\text{Hamming Distance}}{64} \times 100\right)$$
   *(Near-identical images have Hamming distance $\le 8$, resulting in $>88\%$ match).*
2. **Text Similarity ($S_{\text{text}}$):**  
   Tokenizes and evaluates title, description, and color using `difflib.SequenceMatcher`.
3. **Date Proximity ($S_{\text{date}}$):**  
   Exponential decay based on the days between the lost and found dates. Items found on the same day receive 100%.
4. **Location Compatibility ($S_{\text{location}}$):**  
   Partial substring and building match (e.g. *"Library 2nd Floor"* vs *"Library"*).

---

### B. Google Gemini Semantic Verification (`gemini_vision.py`)
When a user submits an answer to reclaim an item:
* The backend calls `verify_answer_with_ai(question, expected_answer, submitted_answer)`.
* **Zero-Temperature Semantic Judge:** Evaluates synonyms and partial abbreviations (e.g., *"NSU Student ID"* correctly matches *"North South University card"*, while *"credit card"* or random guessing is rejected).

| Verification Result | Database Status | Item Visibility | User Feedback |
| :--- | :--- | :--- | :--- |
| **CORRECT** | Claim: `APPROVED`<br>Item: `RESOLVED` | Archived from active feed | *"🎉 Ownership Verified by AI! Item ready for pickup at Campus Security."* |
| **WRONG** | Claim: `REJECTED`<br>Item: `OPEN` | Stays active in feed | *"❌ Verification Rejected: Claimant specified incorrect details."* |

> [!IMPORTANT]
> **Anti-Fraud Security:** If an unauthorized person guesses incorrectly, the claim is rejected and the item remains **OPEN** so the legitimate owner is not locked out. Furthermore, the `secret_verification_answer` is never exposed in public GET APIs.

---

## 🗄️ 5. Database Schema (MySQL)

### 1. `lost_found_item`
* `id` (BIGINT, Primary Key, Auto Increment)
* `item_type` (VARCHAR(10): `LOST` or `FOUND`)
* `title` (VARCHAR(150))
* `category` (VARCHAR(30): `WALLET`, `ID_CARD`, `ELECTRONICS`, `BOTTLE`, `BAG`, `KEYS`, `BOOKS`, `CLOTHING`, `OTHER`)
* `description` (LONGTEXT)
* `color` (VARCHAR(50))
* `location` (VARCHAR(120))
* `date_lost_or_found` (DATE)
* `photo` (VARCHAR(100), Upload path)
* `image_hash` (VARCHAR(64), Indexed perceptual hash)
* `status` (VARCHAR(20): `OPEN`, `CLAIM_PENDING`, `RESOLVED`)
* `reported_by_name` (VARCHAR(100))
* `secret_verification_question` (VARCHAR(255))
* `secret_verification_answer` (VARCHAR(255))

### 2. `lost_found_claim`
* `id` (BIGINT, Primary Key, Auto Increment)
* `item_id` (BIGINT, Foreign Key -> `lost_found_item.id`)
* `matched_item_id` (BIGINT, Nullable Foreign Key -> `lost_found_item.id`)
* `claimant_name` (VARCHAR(100))
* `claimant_email` (VARCHAR(254))
* `claimant_id` (VARCHAR(30))
* `submitted_answer` (LONGTEXT)
* `match_score` (INT)
* `status` (VARCHAR(20): `PENDING`, `APPROVED`, `REJECTED`)
* `admin_notes` (LONGTEXT, Stores AI evaluation audit trail)
* `created_at` (DATETIME(6))

---

## 🚀 6. How to Run Locally

### 1. Start Django Backend (Port 8001)
```bash
cd backend
source venv/bin/activate       # Windows: venv\Scripts\activate
python manage.py runserver 127.0.0.1:8001
```

### 2. Start React Frontend (Port 5174 / 5173)
```bash
cd frontend
npm run dev
```

### 3. Open in Browser
Navigate to **`http://localhost:5174/lost-found`** (Log in using `tawhid` / `tawhid1234`).
