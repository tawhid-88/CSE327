# Faculty Office Hours & Contact Board

## Overview

The **Faculty Office Hours & Contacts** module (`faculty_hours` backend app + `features/faculty-hours` frontend feature) provides a centralized, searchable directory inside CampusConnect where students, faculty, and administrators can view faculty departments, official institutional email addresses, office room numbers, availability status, and weekly consultation schedules.

## User Roles & Permissions

Permissions are enforced strictly on the backend using `accounts.authentication.SessionAuthNoCsrf`, `rest_framework_simplejwt.authentication.JWTAuthentication`, `accounts.permissions.IsAuthenticatedAndPasswordSet`, `accounts.permissions.IsAdminRole`, and `faculty_hours.permissions.IsFacultyMember`.

| Operation | Student | Faculty | Admin |
| --- | --- | --- | --- |
| View active directory & individual records | Yes | Yes | Yes |
| Search by name/email/room & filter by department | Yes | Yes | Yes |
| Edit own room number, availability & office hours | No | Yes | Yes (if linked) or via admin |
| Edit another faculty member's record | No | No | Yes |
| Add a faculty directory entry | No | No | Yes |
| Deactivate / reactivate a directory entry | No | No | Yes |

- Faculty identity is derived strictly from `request.user` (`request.user.faculty_profile`), preventing IDOR or role-spoofing attacks.
- Deactivating a directory entry sets `FacultyProfile.is_active = False` and preserves the underlying `accounts.User` account.

## Database Design

The module reuses existing shared models rather than creating duplicates:
- `accounts.User` (`settings.AUTH_USER_MODEL`)
- `pabx_directory.Department`

New models in `backend/faculty_hours/models.py`:
- **`FacultyProfile`**: `user` (optional `OneToOneField` to `AUTH_USER_MODEL`), `department` (`ForeignKey` to `pabx_directory.Department`), `name`, `initial`, `designation`, `email` (unique, nullable), `room_number`, `phone_ext`, `is_available`, `is_active`, `notes`, `created_at`, `updated_at`.
- **`FacultyOfficeHour`**: `faculty` (`ForeignKey` to `FacultyProfile`, `CASCADE`), `weekday` (`0=Sunday` through `6=Saturday`), `start_time` (24h `TimeField`), `end_time` (24h `TimeField`), `created_at`, `updated_at`.

## API Endpoints (`/api/faculty-hours/`)

- `GET /api/faculty-hours/me/` — Returns current user's resolved role (`student`, `faculty`, or `admin`) and linked `faculty_profile` if any.
- `GET /api/faculty-hours/departments/` — Lists dynamic departments from `pabx_directory.Department` (`?include_all_academic=1` includes departments with 0 active faculty).
- `GET /api/faculty-hours/faculty/` — Lists active faculty records. Supports `?search=<query>` (case-insensitive across name, email, initial, room, department), `?department=<id|short_name>`, and `?include_inactive=1` (admins only).
- `GET /api/faculty-hours/faculty/<id>/` — Retrieves a single faculty directory entry.
- `GET /api/faculty-hours/me/office/` — Returns the authenticated faculty member's own office record.
- `PATCH / PUT /api/faculty-hours/me/office/` — Allows an authenticated faculty member to update only `room_number`, `is_available`, and `office_hours`. Rejects attempts to alter identity or department fields with `403`.
- `POST /api/faculty-hours/faculty/` — Admin-only creation of a faculty directory entry (with optional `user_id` link and `office_hours`).
- `PATCH / PUT /api/faculty-hours/faculty/<id>/` — Admin-only update of any faculty directory record and schedule.
- `DELETE /api/faculty-hours/faculty/<id>/` — Admin-only soft deactivation (`is_active = False`).
- `GET /api/faculty-hours/admin/users/` — Admin-only lookup of existing `accounts.User` accounts for linking.

### Validation Rules

- `end_time` must be strictly later than `start_time` (`24-hour HH:MM`).
- Duplicate or overlapping sessions on the same `weekday` are rejected (`400 Bad Request`).
- Empty `office_hours: []` is allowed when consultation hours have not been set.
- `room_number` allows 2–50 safe characters (or empty string if not provided).

## How Faculty & Admins Update Records

- **Faculty**: Click **Edit My Office Hours** (or **Edit** on your own row) to update your office room number, toggle availability, and add/remove weekly weekday + start/end time sessions.
- **Admins**: Click **Add Faculty** to create a directory entry (optionally linking an existing user account), **Edit** on any row to modify details or schedules across departments, or **Deactivate** (with confirmation) to hide outdated entries without deleting user accounts.

## Migrations & Development Seeding

From `backend/` with the virtual environment active:

```powershell
python manage.py migrate
python manage.py seed_faculty_hours
```

To sync a directory dataset containing multiple departments:

```powershell
python manage.py seed_faculty_hours --file faculty_hours/data/nsu_faculty_directory.json
```

The JSON may use a `departments` list, with each item containing a `department` name and
`faculty` records. Records are matched by email, or by department/name/initial when email is
blank. Existing office-hour schedules are preserved unless the matching record currently has
no schedule and the JSON supplies one.

For local development testing with demo accounts (`demo_student`, `demo_faculty`, `demo_admin`, password `demo1234`, requires `DEBUG=True`):

```powershell
python manage.py seed_faculty_hours --with-demo-accounts
```

## Testing

Backend tests:

```powershell
cd backend
python -m pytest
```

Frontend tests, lint, and production build:

```powershell
cd frontend
npm test
npm run lint
npm run build
```
