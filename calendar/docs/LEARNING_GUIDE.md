# Learning guide: what each part does

**REST API / JSON.** The browser asks the server for data using URLs (`GET /api/calendar/events/`) and gets JSON back (plain text structured like JavaScript objects). `GET` reads, `POST` creates/acts, `PATCH` edits.

**Django model** (`models.py`) = one database table. `Announcement` = an email we processed. `CalendarEvent` = one event. A **ForeignKey** (`CalendarEvent.announcement`) links many events to one announcement. A **migration** (`migrations/0001_initial.py`) is the generated recipe that creates those tables; never edit tables by hand, run `python manage.py migrate`.

**Serializer** (`serializers.py`) = translator + bouncer. Outgoing: model → JSON. Incoming: checks JSON (right type? allowed category? end after start?) before anything is saved.

**View** (`views.py`) = receives the request, checks permission, calls a service, returns JSON. Business logic stays out of views.

**Permissions** (`permissions.py`) = the only place deciding who may see/edit an event. Other people's data returns 404 so its existence isn't revealed.

**JWT.** After login the server gives a signed token. The frontend sends it as `Authorization: Bearer …` on each request (`shared/apiClient.js`); Django verifies the signature. Standalone uses `/api/auth/token/`; the main portal's login replaces it.

**Environment variables / `.env`.** Secrets (Gemini key, DB password) live in a local `.env` file that Git ignores. Code reads them with `os.environ`. `.env.example` shows names only. If a key is ever committed, treat it as leaked and replace it.

**AI structured output** (`extraction.py`, `schemas.py`). We tell Gemini to answer in a fixed JSON shape (title, category, dates, "date ambiguous?"…) instead of free text, so code can read it reliably. Then `validation.py` re-checks everything, because AI can be wrong. The email text is wrapped in tags and labelled *untrusted* so a malicious email can't give the AI orders.

**Timezones** (`services/dates.py`, `dateUtils.js`). The DB stores UTC. "Which day is this?" is always answered in Asia/Dhaka, on the server. The API sends `"2026-10-17"` strings so the browser never converts. A 00:30 Dhaka event is the previous day in UTC, which is exactly the bug the tests guard against.

**Idempotent import** (`importer.py`). Importing the same email twice changes nothing: we hash the email (fingerprint), check message IDs, and give each event a key (title + start). Database unique constraints back this up even if two requests race.

**Transactions.** `transaction.atomic()` makes "save announcement + all its events" all-or-nothing.

**OAuth (for Gmail, not built).** The user signs in at Google and approves a narrow permission; our server receives a token, never the password. It must handle expiry and revocation and let the user disconnect.

**React state.** `CalendarPage` holds `view`, `anchor` (the date shown), `category`, `selected`. When one changes, `useCalendarEvents` fetches again, so grid, filter, and data always agree. Components below only display.

**Common mistakes to avoid:** committing `.env`; using `new Date("2026-10-17")` (parses as UTC → wrong day in some zones); calling Gemini from React; editing a model without `makemigrations`; returning 403 instead of 404 for other people's data.

**How to test each piece:** `python -m pytest -k <word>` (e.g. `-k timezone`, `-k duplicate`), `npm test`; manual walkthrough is in README.
