# 🎬 Klaket · كلاكيت

A mobile-first PWA for film and media students and young filmmakers: post films, vote on Film of the Week, and build a crew. Formerly called Cima. Built with React, Express, TypeScript and Supabase.

---

## Tech Stack

| Layer       | Technology                                     |
|-------------|------------------------------------------------|
| Frontend    | React 18 + TypeScript + Vite                  |
| Styling     | Tailwind CSS (custom HSL tokens) + Framer Motion |
| State       | Zustand (auth) + TanStack Query (server state) |
| Backend     | Node.js + Express + TypeScript                 |
| Auth        | Supabase Auth (email/password, Google)                |
| Database    | Supabase PostgreSQL (via `pg` pooler)          |
| File uploads| Browser → Supabase Storage                     |

---

## Quick Start

### 1. Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) → **New project**
2. Choose a region close to you
3. Set a strong database password and save it

### 2. Set Up the Database

After filling in `server/.env` (step 3) and running `npm install` in `server`:

```bash
npm --prefix server run migrate
```

Run it again after every update: it applies only what is new. To change the database, add the next numbered file to `server/db/migrations` and never edit one that has been applied.

This creates:
- `profiles` table (linked to `auth.users` via FK + trigger)
- `films`, `ratings`, `reviews`, `cima_requests`, `cima_members`, `notifications`, `featured_films`
- Auto-create-profile trigger on every new Supabase Auth user
- Row Level Security policies

### 3. Configure Environment Variables

**Backend** — copy and fill in `server/.env.example`:

```bash
cp server/.env.example server/.env
```

Open `server/.env` and fill in:

```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJ...        # Settings → API → service_role (secret)
DATABASE_URL=postgres://postgres.your-project-ref:PASSWORD@aws-0-region.pooler.supabase.com:6543/postgres
PORT=3001
NODE_ENV=development
ALLOWED_ORIGINS=http://localhost:5173,http://localhost:4173
```

> **Where to find these values:**
> - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: Dashboard → Settings → API
> - `DATABASE_URL`: Dashboard → Settings → Database → Connection string → URI → switch to **Transaction** mode (port 6543)

**Frontend** — copy and fill in `.env.example`:

```bash
cp .env.example .env.local
```

Open `.env.local` and fill in:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...           # Settings → API → anon (public)
```

### 4. Install Dependencies

```bash
# Root (frontend)
npm install

# Backend
cd server && npm install && cd ..
```

### 5. Demo Data (local copy only)

`npm run dev:local` runs Klaket with its own database on your computer and fills it with 8 demo users, 7 films, ratings, reviews, and notifications. The demo accounts' password is public, so `npm run seed` refuses to write to a hosted project.

Demo credentials:
| Email | Password | Role |
|---|---|---|
| `demo@cima.film` | `password` | Filmmaker |
| `viewer@cima.film` | `password` | Viewer |

### 6. Run the App

**Terminal 1 — Backend:**
```bash
cd server && npm run dev
```

**Terminal 2 — Frontend:**
```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173)

---

## Put it online

The website and the API run as one service. `render.yaml` describes it for [Render](https://render.com); any host that runs Node 20.19 or newer works with the same commands and variables.

1. **Database:** with `server/.env` pointing at the live project, run `npm --prefix server run migrate`, and again after every update that changes the database. Never run the demo seed on the live project: its password is public.
2. **Email:** in Supabase → Authentication → Emails → SMTP Settings, connect an email service. Supabase's built-in email only reaches your own team, two messages an hour, so nobody else can confirm an account until this is done. Afterwards raise the hourly limit (it starts at 30) under Rate Limits.
   **Google sign-in:** in Google Cloud → Google Auth Platform, create a *Web application* client. Under *Authorised JavaScript origins* add your site's address (on your computer, both `http://localhost` and `http://localhost:5173`). Put the client ID in `VITE_GOOGLE_CLIENT_ID` and in Supabase → Authentication → Sign In / Providers → Google, then switch Google on. No client secret is needed. The button appears by itself once Google is on.
3. **Host:** in Render, choose New → Blueprint, pick this repository and fill in the values it asks for. `DATABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are secrets. `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_CONTACT_EMAIL` are built into the website, so rebuild after changing them.
4. **Sign-in links:** in Supabase → Authentication → URL Configuration, set the Site URL to your address and add `https://your-address/login` and `https://your-address/reset-password` to Redirect URLs.
5. **Admin:** sign up in the app, then in Supabase → Table Editor → profiles set `is_admin` to `true` on your row. Reports appear in the app under Settings → Review reports.
6. **Rate limit:** `TRUST_PROXY` must match the number of proxies in front of the API (`1` on most hosts). To check, open `/api/health` from two different networks: the `RateLimit-Remaining` header should count down separately.

Once a day the live API deletes old notifications (read ones after 90 days, all after a year) and uploaded files that nothing has used for two days. It skips the files if suspiciously many look unused. Set `CLEANUP=off` to turn it off, and do that before restoring an old database backup.

Anywhere else: `npm ci --include=dev`, `npm run build:all`, then `NODE_ENV=production npm start`.

---

## Supabase Dashboard — Manage Users & Data

| Task | Location |
|---|---|
| Create / delete users | Authentication → Users |
| View & edit profiles | Table Editor → profiles |
| View films | Table Editor → films |
| View notifications | Table Editor → notifications |
| Run custom SQL | SQL Editor |
| View auth logs | Authentication → Logs |

**To add a user from the dashboard:**
1. Authentication → Users → **Invite user** or **Add user**
2. The `handle_new_user` trigger automatically creates their `profiles` row
3. Set their `role` in Table Editor → profiles → find the row → edit `role` to `'filmmaker'` or `'viewer'`

---

## API Reference

All endpoints are prefixed with `/api`.

Signing up, signing in and passwords are handled by Supabase Auth, straight from the browser. Requests to the API carry the Supabase access token.

### Films
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/films` | — | List all films |
| GET | `/films/featured/week` | — | Film of the week |
| GET | `/films/winners` | — | Earlier Films of the Week, newest first |
| GET | `/films/:id` | — | Film detail |
| POST | `/films` | ✓ filmmaker | Upload film |
| POST | `/films/:id/rate` | ✓ | Rate 1–5 |
| GET | `/films/:id/reviews` | — | Film reviews |
| POST | `/films/:id/review` | ✓ | Add review |

### Users
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/users/:id` | — | User profile |
| GET | `/users/:id/films` | — | User's films |
| PATCH | `/users/me` | ✓ | Update own profile |

### Klaket (creative circles)
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/cima/mine` | ✓ | My circle + pending requests |
| POST | `/cima/request/:userId` | ✓ | Send join request |
| POST | `/cima/accept/:requestId` | ✓ | Accept request |
| POST | `/cima/decline/:requestId` | ✓ | Decline request |

### Discover
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/discover/filmmakers` | — | Search filmmakers |

### Safety
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/reports` | ✓ | Report a film, note or person |
| PUT / DELETE | `/users/:id/block` | ✓ | Block or unblock someone |
| GET | `/users/me/blocks` | ✓ | People you blocked |
| GET | `/admin/reports` | ✓ admin | Open reports |
| POST | `/admin/resolve` | ✓ admin | Dismiss, remove or suspend |
| GET | `/admin/suspended` | ✓ admin | Suspended accounts |
| POST | `/admin/users/:id/restore` | ✓ admin | Lift a suspension |

### Notifications
| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/notifications` | ✓ | List notifications |
| PATCH | `/notifications/:id/read` | ✓ | Mark one read |
| PATCH | `/notifications/read-all` | ✓ | Mark all read |

---

## Project Structure

```
CIMA/
├── src/                        # React frontend
│   ├── components/
│   │   ├── layout/             # AppShell, TabBar, NavBar, Sidebar
│   │   └── ui/                 # Reusable UI components
│   ├── hooks/                  # useAuth, useFilms, useCima, etc.
│   ├── lib/
│   │   ├── api.ts              # Axios client (auto-attaches Supabase token)
│   │   └── supabase.ts         # Supabase frontend client (anon key)
│   ├── pages/                  # All 9 app screens
│   ├── store/                  # Zustand stores (auth, ui)
│   └── types/                  # TypeScript types
├── server/                     # Express backend
│   ├── db/
│   │   ├── index.ts            # pg Pool + supabaseAdmin client
│   │   ├── migrations/         # Numbered database changes: tables, triggers, RLS
│   │   ├── migrate.ts          # Applies the new ones to Supabase
│   │   └── seed.ts             # Demo data seeder
│   ├── middleware/
│   │   ├── auth.ts             # JWT verification via supabaseAdmin.auth.getUser()
│   │   └── role.ts             # Filmmaker-only guard
│   ├── routes/                 # auth, films, users, cima, discover, notifications
│   ├── lib/
│   │   ├── errors.ts           # AppError + typed error helpers
│   │   ├── notify.ts           # createNotification() helper
│   │   └── validators.ts       # Zod schemas
│   └── index.ts                # Express app entry point
├── .env.example                # Frontend env template
└── server/.env.example         # Backend env template
```

---

## Auth Flow

```
User signs up / logs in
        │
        ▼
Frontend: supabase.auth.signInWithPassword() or signUp()
        │  Supabase Auth issues a signed JWT (access_token)
        │  DB trigger fires → creates/updates profiles row
        ▼
Frontend: stores access_token in Zustand + localStorage
        │
        ▼
API calls: axios interceptor attaches Bearer <access_token>
        │
        ▼
Express: supabaseAdmin.auth.getUser(token)
        │  Verifies token cryptographically against Supabase
        │  Fetches role from profiles table
        ▼
Route handler: req.userId, req.userRole are available
```

Token auto-refresh is handled by the Supabase client on the frontend. When the access token expires, the interceptor calls `supabase.auth.refreshSession()` automatically.

---

## License

MIT
