# Real-user testing before the shared login is implemented

This is a **local development/testing** guide for the Academic Calendar & Email-Announced Event Sync module. It does not create a public registration system or connect a real university identity provider.

## What can be tested today?

- **A real person using a local test account:** Yes. The standalone app has a temporary `DevLogin` screen, and Django accounts can be created locally. This is not the final CampusConnect login page.
- **Separate users and permissions:** Yes. The backend requires an authenticated user and keeps private events scoped to their owner. A second account can be used to test that another student's private events are not visible.
- **Announcement text, an exported `.eml` file, or an uploaded image:** Processed locally. PaddleOCR runs on the backend for images; local parsing recognizes explicit ISO/English named-month dates and times only. PaddleOCR downloads pretrained models on first image use. All extracted events need review; relative dates and ambiguous numeric dates are not inferred.
- **Demo samples:** With `CALENDAR_DEMO_MODE=true`, built-in sample announcements use fixed demo extractions; other text is processed by the local rules.
- **Automatic Gmail/university mailbox sync:** No. The current build imports pasted text or uploaded `.eml` files manually. The Gmail provider is a placeholder; OAuth-related pieces are not an end-to-end mailbox sync implementation.
- **University SSO / production authentication:** No. The standalone login is for local development only. Integrate with the team's shared authentication when that task is assigned. Do not remove API authentication or create an unauthenticated bypass just to avoid the temporary screen; user identity is needed for owner-based access-control tests.

## Create a second local test student

Run these commands from the `backend` directory after completing the main README setup. Use only the local demo database and a throwaway password.

```powershell
python manage.py seed_calendar_demo
python manage.py shell -c "from django.contrib.auth import get_user_model; User=get_user_model(); User.objects.filter(username='pilot_student').delete(); User.objects.create_user(username='pilot_student', password='Pilot-Only-12345')"
```

The seed command creates these demo accounts:

| Username | Password | Role | Purpose |
|---|---|---|---|
| `demo_student` | `demo12345` | Student | Has seeded private sample events |
| `demo_admin` | `demo12345` | Staff | Can publish university-wide events |
| `pilot_student` | `Pilot-Only-12345` | Student | Fresh account for a second tester |

These credentials are only for a local demo. Never use a real university password or reuse these passwords on another service.

## Suggested manual test session

1. Sign in as `demo_student`. Verify that seeded events appear in the calendar and the “Synced from email” panel.
2. Import one built-in sample announcement. Click **Preview** first; confirm it shows extracted events without saving. Then click **Import**.
3. Import the same announcement again. The response should indicate it was already imported or duplicates were skipped.
4. Open an event marked **Needs review**, edit its date, and confirm it. Also test reject/edit controls where permitted.
5. Sign out and sign in as `pilot_student`. The first student's private events should not be visible. Import a sample from the sample picker to test the second user's own calendar.
6. Sign in as `demo_admin`, publish a suitable sample university-wide, and confirm the confirmed event is visible to the student account. Do not publish sensitive information.
7. Test local extraction with an approved, non-sensitive announcement, a sanitized `.eml` export, or an announcement image. On the first image, allow PaddleOCR to download its pretrained models. Preview and verify each event against the source before importing.

## Important distinction

A **real human tester** can use a local development account now. A **real university user authenticated by the university**, and automatic syncing from their mailbox, cannot be supported until shared authentication and the live mail-provider workflow are implemented and reviewed.
