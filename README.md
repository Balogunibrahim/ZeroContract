# ZeroContract

**Earnings, pay & tax tracking for UK shift workers.**

ZeroContract is a mobile-first web app (an installable PWA) that helps people on
zero-hours and variable-shift contracts see exactly what they've earned, what
they're still owed, and what tax is really taking — plus an AI assistant ("Zero")
and a payslip checker that catches underpayment.

Live at **https://zerocontract.io**

---

## What it does (feature tour)

- **Shift tracking** — log shifts (employer, hours, rate, travel, payday, paid/unpaid) and the app auto-calculates earned / unpaid / next payday.
- **Money & tax** — a proper UK tax estimate (tax codes, Scottish bands, National Insurance, student loan plans 1/2/4/5/postgrad, pension), shown as take-home + a breakdown.
- **Payslip checker (Zero+)** — upload a payslip PDF; it extracts the figures and flags underpayment against the shifts you logged.
- **Compare shifts** — weigh up a job offer after travel cost.
- **Travel** — commute cost tracking via Google Maps.
- **Zero** — an AI assistant that answers questions about the user's own data. Free tier is capped; **Zero+** (£2.99/mo via Stripe) unlocks unlimited + the payslip checker.
- **Accounts** — Supabase auth, light/dark themes, offline PWA, push notifications.

---

## Tech stack

| Layer | Tech |
|-------|------|
| Frontend | React 19 + Vite (single-page app, **no router** — screens are state-based tabs) |
| Styling | Inline styles + CSS variables for theming (see `src/theme.jsx`, `src/index.css`) |
| Icons | lucide-react |
| Backend | Supabase — Postgres, Auth, Edge Functions (Deno) |
| Payments | Stripe (Checkout + webhook + billing portal) |
| AI | OpenAI (called server-side from Supabase Edge Functions) |
| Hosting | Vercel (frontend) · Supabase (backend) |
| PWA | vite-plugin-pwa |

---

## Getting started

You'll need **Node.js 18+** and **git**.

```bash
# 1. Clone the repo
git clone https://github.com/Balogunibrahim/ZeroContract.git
cd ZeroContract

# 2. Switch to the dev branch (do all your work here, not on main)
git checkout dev

# 3. Install dependencies
npm install

# 4. Run the app locally
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

That's it — the app runs out of the box. The Supabase connection uses a **public
(publishable) key** that's already in `src/lib/supabaseClient.js`, so you don't
need any secret keys or `.env` file to run the frontend.

### Scripts
- `npm run dev` — local dev server with hot reload
- `npm run build` — production build (outputs to `dist/`)
- `npm run preview` — preview the production build locally
- `npm run lint` — run ESLint

---

## Project structure

```
src/
  App.jsx            # Root component: auth gate, tab routing, shared state
  theme.jsx          # Colors, fonts, shared UI helpers (design tokens)
  index.css          # Global styles + CSS variables (light/dark)
  lib/
    supabaseClient.js # Supabase connection (public key)
    tax.js, payruns.js
  tabs/              # Main screens (one file per tab)
    HomeTab, PlannerTab (shifts), ZeroTab (AI), MoneyTab, TravelTab, ProfileTab, CalendarView
  components/        # Reusable UI (AddShiftForm, PayslipChecker, Paywall, BottomNav, AuthScreen…)
  utils/             # taxUtils, mapsUtils, calendar, pushNotifications
  assets/

supabase/
  functions/         # Deno Edge Functions (server-side):
    zero/            #   the AI assistant
    parse-payslip/   #   reads an uploaded payslip PDF
    create-checkout/ #   starts a Stripe subscription checkout
    stripe-webhook/  #   flips a user to Zero+ after payment
    billing-portal/  #   lets a subscriber manage/cancel

public/              # PWA icons, manifest, static files
```

**Where to start reading:** `src/App.jsx` is the map of the whole app — it shows
how the tabs, auth, profile and shared data fit together. Each tab in `src/tabs/`
is fairly self-contained.

---

## How the backend works

- **Database & auth** are Supabase. User data lives in the `profiles` table (with a flexible `settings` JSON column) and the `shifts` table. Row-Level Security protects each user's rows.
- **Edge Functions** (in `supabase/functions/`) run server-side so that API keys (OpenAI, Stripe secret key) never touch the browser. They're already deployed; you generally edit them and redeploy via the Supabase dashboard or CLI.
- **Zero+ / payments**: a user subscribes via Stripe Checkout → the `stripe-webhook` function sets `settings.zeroPlus = true` on their profile → the app unlocks the paid features. Cancellation flows back through the same webhook.

You don't need the OpenAI or Stripe **secret** keys to build and run the
frontend — those only matter when working on the edge functions, and the project
owner holds them. Ask if you need access to the Supabase project.

---

## Git workflow

- `main` = production / live code. **Don't commit directly to it.**
- `dev` = the working branch. Do your work here.
- For a feature, branch off `dev` (e.g. `git checkout -b feature/my-thing`), then open a pull request back into `dev`.
- Changes reach `main` (and therefore production) only after review.

---

## Deployment

The frontend auto-deploys to **Vercel** from `main`. Backend edge functions are
deployed to **Supabase**. You won't need to deploy anything to start — just run
locally and push to `dev`.

---

## Questions

Anything unclear or access you need (Supabase project, Stripe test account,
environment secrets), reach out to the project owner. Welcome aboard!
