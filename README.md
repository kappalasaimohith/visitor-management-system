# GateFlow VMS — Visitor Management System

A full-stack residential and gated-community **Visitor Management System** built with React, Vite, Tailwind CSS, Express, Google Gemini, and Supabase (Auth, PostgreSQL, Row Level Security, and Realtime).

---

## Key Features

### Role-Based Portals
- **Residents**: Create pre-approved digital passes or approval-required visits, approve/deny walk-in arrivals with reasons, edit/reschedule passes, manage trusted regular visitors (daily help, drivers, family), add household directory members without extra login accounts, track gate parcels, manage household watchlist blocks, trigger SOS alerts, and chat with the AI Copilot.
- **Security Guards**: Verify 6-character gate pass codes (including trusted passes), log walk-in deliveries/cabs/guests, track entry/exit queues and inside duration with **Overstay** alerts, log gate parcels, check security watchlists, and acknowledge/resolve incidents.
- **Administrators**: Manage community households, directory members, and user roles (`resident`, `guard`, `admin`), view visitor traffic insights, publish categorized/urgent broadcasts, monitor the real-time Audit Log with CSV export & JSON payload inspection, and oversee community-wide watchlists and incidents.

### Core Capabilities
- **Visitor Lifecycle**: `pending` → `approved` → `checked_in` → `checked_out` (plus `denied` with reasons, `cancelled`, and `Overstay` alerts when `scheduled_to` elapses).
- **Digital Gate Passes**: Auto-generated 6-character pass codes with deterministic QR code visuals, 1-click invite sharing, and printable pass cards.
- **Trusted Passes (`frequent_visitors`)**: Permanent pass codes with pause/resume and 1-tap pass issuance or guard check-in.
- **Security Watchlist & Auto-Blocking**: Phone, vehicle number, and name matching during pass creation, code lookup, and gate check-in (`warn` alerts and `block` enforcement).
- **SOS & Security Desk (`incidents`)**: 1-tap emergency alerts (`Security Panic`, `Medical Help`, `Fire Alert`) with a live global banner for guards/admins and acknowledge/resolve workflows.
- **Parcels Desk (`parcels`)**: Gate package intake and pickup tracking (`at_gate` → `collected`).
- **Household Directory (`household_members`)**: Shareable invite codes (`join_code`) for multi-account households plus direct member records (`Spouse`, `Child`, `Parent`, `Tenant`, etc.) managed in Profile and Admin Console without separate logins.
- **Live Activity & Notifications**: Supabase Realtime updates across visitors, parcels, incidents, broadcasts, watchlist, frequent visitors, events, and household members with an in-app notification bell.
- **AI Security Copilot (`/api/chat`)**: Natural-language visitor approval/denial, gate check-in/out, pre-approved guest pass creation, live visitor queries, and admin broadcasts powered by Gemini (with deterministic fallback parsing).

---

## Tech Stack

- **Frontend**: React 19, Vite 7, Tailwind CSS v4, React Router 7, `@supabase/supabase-js`
- **Backend**: Node.js (ES Modules), Express 4, `@supabase/supabase-js`, Axios, Jest
- **Database & Auth**: Supabase PostgreSQL, Supabase Auth, Row Level Security (RLS), Supabase Realtime
- **AI**: Google Gemini API (`models/gemini-2.5-flash`)

---

## Frontend Routes

| Route | Access | Description |
| --- | --- | --- |
| `/`, `/login` | Public | Sign in + Forgot Password recovery flow |
| `/register` | Public | Role-based registration (create new unit or join via household `join_code`) |
| `/dashboard` | Authenticated | Role-aware KPIs, urgent broadcasts, quick pass lookup, pending approvals |
| `/visitor` | Resident, Admin | Create visitor pass with category presets, schedule window & live preview |
| `/resident-visitors` | Resident, Admin | Manage household passes (card/table view, edit, approve/deny, cancel, delete) |
| `/guard-visitors` | Guard, Admin | Gate Control: verify pass codes, log walk-ins, check-in/out, overstay alerts |
| `/trusted-passes` | All Roles | Frequent/trusted passes for daily help, chauffeurs & regular guests |
| `/parcels` | All Roles | Gate parcel intake (Guards/Admins) and pickup confirmation |
| `/watchlist` | All Roles | Household & community-wide flagged/blocked visitor & vehicle rules |
| `/incidents` | All Roles | 1-tap SOS emergency dispatch & incident reporting/resolution desk |
| `/chat` | All Roles | AI Security Copilot with role-tailored quick prompts & inline pass cards |
| `/broadcasts` | All Roles | Community notices (Admin composer with category, urgency, and expiry) |
| `/audit` | Admin | Real-time security audit ledger with CSV export & JSON payload inspector |
| `/admin` | Admin | User roles directory, households/members management & traffic insights |
| `/profile` | All Roles | Personal details, password update, household invite code & members directory |

---

## Backend API Overview

All `/api/*` endpoints require `Authorization: Bearer <supabase_access_token>` (validated by `backend/src/authMiddleware.js`).

| Prefix | Key Endpoints | Roles |
| --- | --- | --- |
| `/health` | `GET /health` | Public health check |
| `/api/visitors` | `GET /`, `GET /verify-code/:code`, `POST /create`, `PATCH /:id`, `POST /approve`, `POST /deny`, `POST /checkin`, `POST /checkout`, `POST /cancel`, `POST /delete` | Role-scoped (Resident / Guard / Admin) |
| `/api/households` | `GET /`, `GET /mine/members`, `GET /:id/members`, `POST /members`, `PATCH /members/:memberId`, `DELETE /members/:memberId`, `POST /join`, `POST /`, `PATCH /:id` | Resident (own unit) / Guard (read) / Admin |
| `/api/frequent-visitors` | `GET /`, `POST /`, `PATCH /:id`, `POST /:id/checkin`, `DELETE /:id` | Resident / Guard / Admin |
| `/api/parcels` | `GET /`, `POST /`, `POST /:id/collect`, `DELETE /:id` | Guard & Admin (log) / Host Resident (collect) |
| `/api/watchlist` | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` | Resident (household) / Guard & Admin |
| `/api/incidents` | `GET /`, `POST /`, `PATCH /:id` (`acknowledge` / `resolve`) | All (create) / Guard & Admin (triage) |
| `/api/broadcasts` | `GET /`, `POST /`, `DELETE /:id` | All (read) / Admin (write/delete) |
| `/api/events` | `GET /` | Admin & Guard (all) / Resident (own household) |
| `/api/chat` | `POST /` | All authenticated users |
| `/api/users` | `GET /profile`, `PATCH /profile`, `POST /delete`, `GET /`, `PATCH /:id`, `POST /promote` | Self / Admin (user management) |
| `/api/tokens` | `POST /register` | All authenticated users |

---

## Database Schema & Security

Defined in `backend/sql/schema.sql` across **11 tables**:
- `households`, `household_members`, `users`, `visitors`, `frequent_visitors`, `parcels`, `watchlist`, `incidents`, `events`, `broadcasts`, `device_tokens`
- **Auth Trigger**: `handle_new_auth_user()` automatically creates `public.users` and `public.households` (or links via `join_code`) on signup, even when Supabase email confirmation is enabled.
- **Row Level Security (RLS)**: Enabled on all 11 tables using `SECURITY DEFINER` helpers (`current_user_role()`, `current_user_household_id()`).
- **Realtime**: `supabase_realtime` publication enabled for `visitors`, `events`, `broadcasts`, `parcels`, `frequent_visitors`, `watchlist`, `incidents`, and `household_members`.

> Note: `.gitignore` currently ignores `sql` files by default (`sql` entry). If you want `backend/sql/` committed to your repository, remove `sql` from `.gitignore` or run `git add -f backend/sql`.

---

## Project Structure

```text
visitor-management-system/
├── backend/
│   ├── scripts/
│   │   ├── seed.js                 # Minimal household seed helper
│   │   ├── seed_users.js           # Admin API seed for test users & per-user sample data
│   │   └── supabase_check.js       # Supabase Auth health check
│   ├── sql/
│   │   ├── schema.sql              # Full idempotent tables, triggers, RLS, & Realtime setup
│   │   └── seed.sql                # Optional demo users (10 residents, 3 guards, 1 admin) & data
│   ├── src/
│   │   ├── ai/gemini.js            # Gemini API wrapper
│   │   ├── routes/                 # Express route handlers
│   │   ├── utils/helpers.js        # Role helpers, pass code generator, audit logger
│   │   ├── authMiddleware.js       # Bearer token verification & user profile bootstrap
│   │   ├── notify.js               # Optional FCM topic push wrapper
│   │   ├── supabaseClient.js       # Service-role Supabase client
│   │   └── index.js                # Express server entry point
│   └── tests/                      # Jest unit & environment checks
└── frontend/
    ├── src/
    │   ├── components/             # AppShell, ProtectedRoute, ToastContext, PassCardModal,
    │   │                           # VisitorDetailModal, VisitorEditModal, DenyModal, StatusBadge, Icons
    │   ├── pages/                  # All route page components
    │   ├── utils/api.js            # Authenticated fetch wrapper & date/duration formatters
    │   ├── supabaseClient.jsx      # Browser Supabase client & profile helper
    │   └── App.jsx                 # Route definitions & lazy code splitting
    └── vercel.json                 # Vercel SPA rewrites & security headers
```

---

## Getting Started

### 1. Database Setup (Supabase)
1. Create a Supabase project.
2. Open **Supabase Dashboard → SQL Editor** and run `backend/sql/schema.sql`.
3. *(Optional)* Run `backend/sql/seed.sql` in the SQL Editor to create sample test accounts and pre-populated records across all pages.
4. In **Supabase → Authentication → URL Configuration**, add your local (`http://localhost:5173/**`) and deployed URLs to **Redirect URLs** so email confirmations and password recovery links (`/profile`) work properly.

### 2. Environment Variables

Create `backend/.env`:
```env
SUPABASE_API_URL=https://your-project-ref.supabase.co
SUPABASE_API_SERVICE_ROLE_KEY=your-service-role-key
SUPABASE_ANON_KEY=your-anon-key
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=models/gemini-2.5-flash
PORT=8080
# Optional:
# FCM_SERVER_KEY=your-legacy-fcm-server-key
```

Create `frontend/.env`:
```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
VITE_API_URL=http://localhost:8080
```

> In local Vite dev (`frontend/vite.config.js`), `/api` also proxies to `http://localhost:8080`.

### 3. Install & Run Locally

**Backend:**
```bash
cd backend
npm install
npm run dev
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### 4. Optional Test Accounts

Seed or reset the 14 test accounts (and sample data for every URL) using either `backend/sql/seed.sql` or Supabase's Admin API from `backend/`:
```bash
npm run seed:users
```

Default password for all seeded accounts: `Test@1234`
- **Residents (10)**: `resident1@example.com` – `resident10@example.com` (`R-101`–`R-105` Tower A, `R-201`–`R-205` Tower B)
- **Guards (3)**: `guard1@example.com` – `guard3@example.com`
- **Admin (1)**: `admin@example.com`

---

## Deployment

- **Frontend (Vercel)**: Point Vercel's Root Directory to `frontend` (`frontend/vercel.json` configures SPA rewrites and security headers). Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_API_URL` (your deployed backend URL).
- **Backend (Node host such as Render / Railway / Fly.io)**: Deploy `backend/` running `npm start` on `PORT`, with all variables from `backend/.env`.

---

## Available Scripts

### Backend (`backend/`)
- `npm start` — Start Express server (`node src/index.js`)
- `npm run dev` — Start Express server with Nodemon
- `npm run seed` — Run minimal household seed (`scripts/seed.js`)
- `npm run seed:users` — Seed/reset 14 test users and sample data via Supabase Admin API
- `npm run check:supabase` — Check Supabase Auth health endpoint
- `npm test` — Run Jest suite (`--experimental-vm-modules`); note `tests/seed.test.js` and `tests/supabase_check.test.js` connect to the configured Supabase URL

### Frontend (`frontend/`)
- `npm run dev` — Start Vite development server
- `npm run build` — Build production bundle into `dist/`
- `npm run lint` — Run ESLint
- `npm run preview` — Preview production build locally
