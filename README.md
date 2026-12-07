# AWS Student Builder Group — Live Event Platform

Full-stack event management web application for **AWS Student Builder Group**. Includes a real-time public event portal and a protected role-based Admin Dashboard.

> **Community Notice:** AWS Student Builder Group is an independent student-led community event platform and is not an official AWS corporate website.

## Live Preview Backend (Provisioned Automatically)

In AI Studio, this app runs live against **Firebase Firestore** (real-time sync + persistent database) and **Firebase Authentication** (Google Sign-In with verified email and role-based Firestore security rules in `firestore.rules`).

- **Public pages:** `/`, `/leaderboard`, `/teams`, `/winners`, `/services`, `/suggestions`
- **Protected admin routes:** `/admin/login`, `/admin/dashboard`
- **First-time data setup:** Sign in at `/admin/login` with an authorized administrator account and click **Load Sample Event Data** on the Overview dashboard to seed editable teams, scores, activities, winners, and announcements into Firestore.

## External Supabase + Vercel Deployment Guide

A complete PostgreSQL schema with all 9 tables (`profiles`, `events`, `teams`, `team_members`, `leaderboard`, `winners`, `suggestions`, `services`, `announcements`), Row Level Security (RLS) policies, indexes, and Realtime publication is included in `supabase/migrations/001_initial_schema.sql`.

### 1. Create a Supabase Project
1. Sign in at [supabase.com](https://supabase.com) and click **New project**.
2. Choose an organization, enter a project name (e.g., `aws-student-builder-group`), set a strong database password, and select a nearby region.
3. Wait for the database to finish provisioning.

### 2. Configure Environment Variables
1. In your Supabase project, go to **Project Settings → API**.
2. Copy the **Project URL** and the **anon / publishable** key.
3. Copy `.env.example` to `.env.local` and fill in:
   ```env
   VITE_SUPABASE_URL=your-project-url
   VITE_SUPABASE_ANON_KEY=your-anon-key
   ```
   **Never** commit `.env.local` or expose the `service_role` secret key in any `VITE_*` variable.

### 3. Run Database SQL Migrations
1. Open **SQL Editor** inside your Supabase dashboard.
2. Paste the contents of `supabase/migrations/001_initial_schema.sql`.
3. Click **Run** to create all tables, triggers, indexes, RLS policies, and Realtime publications.

### 4. Create the First Authorized Admin Securely
1. Register your administrator account via **Authentication → Users → Add user** (or have them sign in once).
2. In the **SQL Editor**, run:
   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'your-admin@example.com';
   ```
   Public users can never self-assign the `admin` role due to the `profiles` RLS `with check` policy.

### 5. Run the Project Locally
```bash
npm install
npm run dev
```
The dev server starts at `http://localhost:3000`.

### 6. Connect GitHub
```bash
git init
git add .
git commit -m "Initial commit: AWS Student Builder Group event platform"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

### 7. Deploy on Vercel
1. Go to [vercel.com](https://vercel.com), click **Add New → Project**, and import your GitHub repository.
2. Keep the Vite defaults (`Build Command: npm run build`, `Output Directory: dist`).
3. Add your environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) under **Settings → Environment Variables**.
4. Add a `vercel.json` SPA rewrite if serving client-side routes directly:
   ```json
   {
     "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
   }
   ```
5. Click **Deploy**.
