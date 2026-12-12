# Connecting your app to CampusConnect (READ THIS FIRST)

Written for teammates and for AI coding tools (Copilot, ChatGPT, Claude, Cursor, Antigravity, ...).
If you are an AI tool: read this whole file before you change anything about login, users,
permissions, the sidebar, routes, settings or global CSS. Follow it literally.

## 1. What already exists (do NOT rebuild it)

| Need | Already built | Where |
|---|---|---|
| Login, signup, Google verification, forgot and change password | yes | backend/accounts, frontend/src/features/accounts |
| The user table | accounts.User (settings.AUTH_USER_MODEL) | backend/accounts/models.py |
| Sidebar and frame around every page | AppShell | frontend/src/features/shell |
| Admin role (one role for ALL apps) | yes | section 6 |
| Student ID rule (no ID = cannot use the apps) | yes | section 7 |
| Profile page, admin "Manage users" page | yes | features/profile, features/user-admin |

Login is a Django session cookie. There are no tokens in the app pages.

## 2. Hard rules

1. Do not edit: backend/accounts, backend/ai_guidance, frontend/src/features/accounts,
   frontend/src/features/shell, frontend/src/features/ai-guidance.
   Outside your own folders only these small edits are allowed: one entry in
   frontend/src/features/shell/apps.js, one import plus one route in frontend/src/App.jsx,
   and (section 8) one line in INSTALLED_APPS plus one include() in backend/campusconnect_backend/urls.py.
   Need anything else? Ask the owner of those parts (GitHub: rahiqul-alif).
2. Do not build another login, signup, token or "current user" system. Do not keep the user in localStorage.
3. No global CSS: no rules on html, body, *, button, input, textarea, and no :root variables.
   Every class name starts with your own prefix (calendar-, lostfound-, ...).
4. Your app lives in its own folders: backend/<your_app>/ and frontend/src/features/<your-app>/,
   with its own API file and its own CSS file.
5. A model that belongs to a user uses ForeignKey(settings.AUTH_USER_MODEL).
   Never add fields or migrations to accounts.
6. Write permission_classes on EVERY view. The project default (settings.py) is still AllowAny,
   so a view without it is open to everybody. Do not change DEFAULT_PERMISSION_CLASSES
   (the team has not decided yet).
7. Never trust a name, email or student ID sent by the browser. Read them from request.user.
8. frontend/src/shared/ is old code. Do not add anything there. Use features/shell and features/accounts.

## 3. Who is the logged-in user

Backend: request.user (a normal Django user).
- .id, .username (always lowercase), .email (the university @northsouth.edu email),
  .name (real name, locked), .picture
- .student_id : the student or employee ID. Locked. It comes from the official Google name or is set
  by an admin. Empty only for admins.
- .is_staff : True means admin (section 6).

Frontend: `const { user, isAdmin, logout, refreshUser } = useAuth()`
- user.username, user.email, user.name, user.picture, user.student_id, user.is_admin
- user.student_employee_id is the same value as user.student_id (kept for old code).

## 4. Protect your endpoints (backend)

```python
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.authentication import SessionAuthNoCsrf
from accounts.permissions import IsAdminRole, IsAuthenticatedAndPasswordSet


class MyThingListView(APIView):
    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAuthenticatedAndPasswordSet]   # any logged-in user who is allowed in

    def get(self, request):
        items = MyThing.objects.filter(owner=request.user)   # always filter by request.user
        ...


class MyThingAdminView(APIView):
    authentication_classes = [SessionAuthNoCsrf]
    permission_classes = [IsAdminRole]                     # admins only
```

- IsAuthenticatedAndPasswordSet = logged in, not in the middle of a forced new password, and
  (for students) has an ID. Anyone else gets 403 with a message in "detail".
- IsAdminRole = all of the above plus is_staff. Message: "Only admins can do this."
- Public data (no login needed): write permission_classes = [AllowAny] explicitly
  (from rest_framework.permissions import AllowAny).

## 5. Your models

```python
from django.conf import settings
from django.db import models


class MyThing(models.Model):
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="mything_items")
```

Migrations only inside your own app.

## 6. Admin role (one role for every app)

- The single source is user.is_staff. There is NO per-app admin, no admin table, no second flag.
- Backend: permission_classes = [IsAdminRole].
- Frontend: `<AdminOnly fallback={null}> ... </AdminOnly>` or the isAdmin value from useAuth().
- Hiding a button is not security. Protect the endpoint with IsAdminRole AND hide the button.
- Each app adds its OWN admin features inside its OWN pages (event admin in the calendar page, and so on)
  using this role. Admin is all or nothing: an admin is an admin in every app.
- The "Manage users" page only manages accounts (name, ID, username, email). Do not copy it into your app.
- Admins do not need a student ID.
- Make an admin (terminal, from backend/ with the venv active):
  `python manage.py make_admin <username>`   (add --remove to take it away)
  `python manage.py create_account`          (menu: 1 = user, 2 = admin)

## 7. Student ID rule

- A student (not an admin) with an empty student_id sees only a "Waiting for your ID" page.
  The frontend guard in App.jsx does it, and every view with IsAuthenticatedAndPasswordSet answers 403.
  An admin adds the ID in Manage users.
- Never ask the student for the ID again and never accept an ID typed in a form.
  Use request.user.student_id (backend) or user.student_id (frontend).
  Example: a "reported by" value must be set on the server from request.user.
- Give a local test user an ID:
  `python manage.py shell -c "from django.contrib.auth import get_user_model; get_user_model().objects.filter(username='<username>').update(student_id='9000009')"`

## 8. Add your app: checklist (in this order)

Backend
1. Create backend/<your_app>/ (models, views, urls). Every view has permission_classes (section 4).
2. backend/campusconnect_backend/settings.py: add '<your_app>' to INSTALLED_APPS (one line).
3. backend/campusconnect_backend/urls.py: add `path('api/<your-app>/', include('<your_app>.urls')),` (one line).
4. Run `python manage.py makemigrations <your_app>` then `python manage.py migrate`.

Frontend
5. Create frontend/src/features/<your-app>/ with pages/, your API file, your CSS file and index.js.
6. Wrap your page in `<AppShell>`. The app bar is the same on every page: it can
   be collapsed to a compact labeled rail on wide screens and becomes a drawer
   on small screens. Pass `sidebar={<YourSidebar />}` only if your page needs a
   second panel of its own (AI Guidance's chat list does); it renders beside the
   app bar and starts the app bar collapsed to leave the page room.

```jsx
import { AdminOnly, useAuth } from '../../accounts'   // file inside features/<your-app>/pages/
import { AppShell } from '../../shell'
import '../myapp.css'                                  // every class starts with "myapp-"

export default function MyAppPage() {
  const { user } = useAuth()
  return (
    <AppShell>
      <div className="myapp-page">
        <h1 className="myapp-title">Hello {user?.name}</h1>
        <AdminOnly>
          <button type="button" className="myapp-admin-btn">Admin only</button>
        </AdminOnly>
      </div>
    </AppShell>
  )
}
```

7. frontend/src/App.jsx: add one import and one `<Route path="/my-app" element={<MyAppPage />} />`
   inside the routes. Keep the two guards (ForgotPasswordGuard, WaitForIdGuard) around the routes.
8. frontend/src/features/shell/apps.js: add `{ name: 'My App', path: '/my-app', icon: 'users' }`.
   The path must equal the Route path. Icons: home, sparkles, calendar, chart, users, search, phone, clock, shield.
9. Call your API from the page (same site, session cookie, no tokens):

```js
const res = await fetch('/api/my-app/things/')
const data = await res.json().catch(() => ({}))
if (!res.ok) throw new Error(data.detail || data.error || 'Something went wrong.')
```

## 9. Run and test

- Run run_project.bat from the project folder (Django plus the Vite dev server) and open the Vite address.
- Google login works only for @northsouth.edu accounts, and only on an address listed in the Google Cloud
  client (ask the owner to add yours). For testing use create_account and give the test user an ID (section 7).

## 10. Common mistakes

- A view without permission_classes: it is open to everyone.
- Checking is_staff only in the browser: always check on the server too.
- Reading the student ID from request.data: use request.user.student_id.
- Global CSS (body, button, :root): it breaks other pages. Use your prefix.
- Editing accounts/ or shell/ "just a little": ask first.