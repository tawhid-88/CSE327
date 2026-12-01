# API reference: `/api/calendar/`

All endpoints need `Authorization: Bearer <JWT>` (401 otherwise). Dates are strings in Asia/Dhaka: `start_date: "2026-10-17"`, `start_time: "15:00"` or `null` (all-day).
Errors: `{ "detail": "...", "code": "..." }` (or DRF field errors for 400 validation).

| Method & path | Purpose |
|---|---|
| `GET /events/?start=&end=[&category=]` | Events overlapping the inclusive date range (max 100 days). |
| `POST /events/` | Create a private, confirmed event for the signed-in user. Requires `title` and `start_date`; accepts `description, category, location, start_time, end_date, end_time`. |
| `GET /events/synced/?page=&page_size=[&status=]` | Paginated events that came from announcements. |
| `GET /events/<id>/` | One event + `source` (if authorised). |
| `PATCH /events/<id>/` | Edit `title, description, category, location, start_date, start_time, end_date, end_time`. |
| `POST /events/<id>/confirm/` · `/reject/` | Review workflow (confirm needs a date). |
| `GET /sources/<id>/` | Source announcement metadata (owner, or staff-published events). |
| `POST /announcements/preview/` | Extract pasted text, an `.eml` file, PDF, or image; **nothing saved**. Rate limited. |
| `POST /announcements/import/` | Save extracted pasted text or `.eml` events; visual uploads require `confirmed=true` and reviewed `extracted_events`. Rate limited. |
| `GET /sync/status/` | Text extraction backend, `image_vision_backend` (Ollama model), demo flag, `live_mailbox_sync` (always false), last 10 imports. |
| `POST /sync/demo/` · `GET /sync/samples/` | Simulated sample sync / sample emails (only when `CALENDAR_DEMO_MODE=true`, else 404). |

## Examples
```http
POST /api/calendar/events/
{ "title":"Quiz","category":"exam","start_date":"2026-10-24","start_time":"10:00","end_time":"11:00" }
→ 201 { "title":"Quiz","start_date":"2026-10-24","start_time":"10:00","end_date":"2026-10-24",
        "end_time":"11:00","visibility":"private","status":"confirmed","synced_from_email":false, … }
```
```http
GET /api/calendar/events/?start=2026-10-01&end=2026-10-31&category=exam
→ 200 { "start":"2026-10-01","end":"2026-10-31","count":1,"results":[{
  "id":3,"title":"Midterm exams","category":"exam","category_label":"Exam",
  "start_date":"2026-10-26","start_time":null,"end_date":"2026-10-30","end_time":null,"all_day":true,
  "location":"","status":"confirmed","needs_review":false,"review_reasons":[],"visibility":"university",
  "synced_from_email":true,"can_edit":false,"is_owner":false,
  "source":{"id":7,"subject":"Midterm examination schedule","sender_name":"Exam Office","sender_email":"exams@…",
            "received_at":"2026-10-13T04:00:00Z","original_link":"","source_type":"sample","is_demo":true} }]}
```
```http
POST /api/calendar/announcements/import/        (JSON text, or multipart with eml_file / image_file)
{ "subject":"Report deadline","sender_email":"dept@x.edu","received_at":"2026-10-13T10:00",
  "body":"Submit your report by 20 October 2026, 5 PM.", "visibility":"private" }
→ 201 { "status":"imported","announcement_id":12,"imported":1,"skipped_duplicates":0,"needs_review":0,
        "duplicate_announcement":false,"no_event_reason":"","events":[ … ] }
```
Visual uploads use multipart form data with an `image_file` field containing `.pdf`, `.png`, `.jpg`, or `.jpeg` (maximum 10 MB). PDFs are limited to 20 pages and use local PyMuPDF text extraction plus Tesseract OCR for scanned pages; they do not call Ollama or Gemini. PNG/JPG uploads use the configured local Ollama Qwen3-VL model. Uploaded files are not stored in the database. Preview never saves. Visual uploads save only when `confirmed=true` and contain reviewed `extracted_events`; the server revalidates fields and uses existing deduplication. See the [project README](../../README.md) for PDF OCR and Ollama setup.

Re-sending the same message → `200 { "status":"duplicate","duplicate_announcement":true,"imported":0,"skipped_duplicates":1 }`.
A message with no event → `200 { "status":"no_events","no_event_reason":"…" }`.

| Status | Meaning |
|---|---|
| 400 | Invalid input, bad `.eml`/visual upload, missing confirmation, or invalid reviewed event. |
| 403 | Not allowed (e.g. non-staff publishing university-wide). |
| 404 | Not found or belongs to someone else. |
| 413 | Upload too large (`file_too_large`). |
| 429 | Rate limited (`rate_limited`). |
| 502 | Malformed model response, OCR failure, or extraction service error. |
| 503 | Ollama unavailable/model missing, Tesseract unavailable, text extraction not configured, quota exhausted, or database unavailable. |
| 504 | Model or OCR request timed out. |
