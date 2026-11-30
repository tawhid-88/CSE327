# Free hosting

This project can be hosted with a Vercel static site, a Render Django service, and a PostgreSQL database provider. Free-plan limits and availability can change; Render services may sleep when idle.

## Deploy the API

1. Create a PostgreSQL database with a provider such as Neon and copy its connection URL. Keep the URL private.
2. In Render, create a Blueprint from the repository and select `render.yaml` at the repository root.
3. Set the Blueprint's `DATABASE_URL` to the PostgreSQL connection URL. Render generates `DJANGO_SECRET_KEY`.
4. After the frontend is deployed, set `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` to its exact HTTPS origin, for example `https://your-calendar.vercel.app`. Include only origins you control.

## Deploy the frontend

1. Import the same repository into Vercel and set the project root directory to `calendar/frontend`.
2. Add the build environment variable `VITE_API_BASE_URL` with the Render API origin, for example `https://campusconnect-calendar-api.onrender.com`.
3. Deploy. The included `vercel.json` sends frontend routes to the Vite app.

## Migrate the local data

Do not commit `backend/db.sqlite3`, a data fixture, or provider credentials. Once the hosted PostgreSQL database is configured and the API service has run migrations, export only the app records and users from the local database with Django's `dumpdata`, transfer the fixture through a private, temporary channel, and load it into the hosted database with `loaddata`. Remove the temporary fixture after verifying the migrated records. User passwords in Django fixtures are password hashes, but should still be treated as private data.
