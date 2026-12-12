<<<<<<< HEAD
# Everroot 🌱

Grow your goals, one small win at a time. Each goal gets its own tree, tasks live on a month calendar, and completing part of a day’s plan still earns growth.

## Features

- Supabase Auth accounts with refreshable sessions.
- Separate goal trees with persistent growth stages.
- Month-by-month calendar with multiple tasks per day, completion percentages, edits, and deletes.
- Partial daily completion earns plant growth; a missed day never resets it.
- Course and topic-list roadmaps with practice and review sessions, plus one-click calendar import.
- Productivity assistant for overdue work, one-hour plans, pending topics, exam priorities, and revision schedules.
- Analytics for completion rates, learning hours, streaks, productive weekdays, a year activity heatmap, and growth history.
- Supabase Postgres with row-level security. The optional Groq key enables generated AI plans and chat replies; built-in planning still works without it.

## Run Everroot

Requires Node.js 20+. The local app has no npm packages to install.

1. Create a Supabase project.
2. Open its SQL Editor and run [`supabase/schema.sql`](supabase/schema.sql).
3. Copy `server/.env.example` to `server/.env`. Fill in `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the project’s API settings. A Groq key is optional.
4. In PowerShell, run:

   ```powershell
   .\START-EVERROOT.ps1
   ```

The launcher starts the app and opens `http://localhost:3000`. For password signup without confirmation emails, open Supabase Dashboard → Authentication → Sign In / Providers → Email and turn off **Confirm email**. Supabase will still keep the user account; signup will sign the user in immediately. Set the Supabase Auth Site URL to `http://localhost:3000` for password recovery redirects.

Use only the public publishable key in `SUPABASE_PUBLISHABLE_KEY`. Never put a service-role or secret key in the browser or this app’s configuration. Supabase Auth access tokens are sent with each database request, and RLS policies restrict each user to their own goals and tasks. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [Supabase Auth users and access tokens](https://supabase.com/docs/guides/auth/users), [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security).

## Optional AI

Set `GROQ_API_KEY` in `server/.env` to enable generated course outlines and assistant responses. Without it, Everroot uses its built-in course sequences and local productivity rules. The AI plan is always shown for review before tasks are written to Supabase.

## Deploy on Render

The repository includes [`render.yaml`](render.yaml) for a free Render web service. Push the project to a Git provider, create a new Render Blueprint from that repository, and provide `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `GROQ_API_KEY` when prompted. The model defaults to `openai/gpt-oss-20b`. Render supplies the port and public app URL automatically. After the first deploy, set the Supabase Auth Site URL to the Render URL and add `https://your-service.onrender.com/**` to the allowed redirect URLs. Keep email confirmation disabled if you want password signups without confirmation email. Free Render services sleep after 15 minutes without traffic and may take about a minute to wake; account and task data remain in Supabase.

## Local data and logs

User accounts and calendar data live in your Supabase project. The `.data` folder stores only the local app’s signing secret. Startup logs are in `logs/`. Stop Everroot using the process ID printed by the launcher.

## Project layout

- `client/index.html`, `client/standalone.js`, `client/src/styles.css`: browser UI.
- `server/local-server.js`: dependency-free Node server and Supabase API adapter.
- `supabase/schema.sql`: tables, indexes, grants, and user-isolated RLS policies.
- `START-EVERROOT.ps1`: Windows startup script.
- `client/src/App.jsx` and `server/src/`: original React/Express implementation retained as reference code.
=======
# everroot
>>>>>>> 72ca5c754f482e808ad98d4ad2ee37be23eec7be
