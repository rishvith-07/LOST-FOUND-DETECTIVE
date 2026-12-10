# Deployment Guide (Supabase + Vercel)

## 1. Supabase Setup
1. Create a new Supabase project.
2. In the **SQL Editor**, run the migrations in order:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_rls_policies.sql`
   - `supabase/migrations/003_seed_data.sql`
   - *(Optional)* `supabase/migrations/004_pgvector_supabase.sql`
3. Create a Storage bucket named `item-images` (matching `SUPABASE_STORAGE_BUCKET`).
4. Copy your PostgreSQL connection string (`DATABASE_URL`), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

## 2. Vercel Deployment
1. Push this repository to GitHub.
2. Import the repository in Vercel. `vercel.json` automatically configures:
   - Frontend build: `npm run build --workspace=client` -> `client/dist`
   - Backend serverless routing: `/api/(.*)` -> `api/index.ts`
3. Configure Environment Variables in Vercel Project Settings (see `.env.example`):
   - `NODE_ENV=production`
   - `APP_URL=https://your-domain.vercel.app`
   - `CORS_ORIGIN=https://your-domain.vercel.app`
   - `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (strong 32+ char secrets)
   - `DATABASE_URL` (Supabase Postgres connection string)
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET=item-images`
   - `AI_PROVIDER=auto` and `GEMINI_API_KEY` and/or `OPENAI_API_KEY`
   - Optional SMTP credentials (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`)
4. Deploy and verify `GET https://your-domain.vercel.app/api/health` returns `dbDriver: "postgres"`.

## 3. Initial Production Admin Provisioning
Public `/api/auth/register` never grants `admin` or `super_admin`. After registering your primary administrator email via the UI, promote that account once via Supabase SQL Editor:
```sql
UPDATE users
SET role_id = (SELECT id FROM roles WHERE name = 'super_admin')
WHERE email = 'your-admin@university.edu';
```
