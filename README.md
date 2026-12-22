# ZeroContract

**Shift planning and pay tracking for UK zero-hours and contract workers.**

ZeroContract helps shift workers log their shifts, see what they have actually earned, estimate tax and take-home pay, track what they are still owed, and check payslips against the hours they worked. It is built as an installable progressive web app, so it works like a native app on a phone without an app-store download.

> Independent product designed, built and maintained by [Ibrahim Balogun](https://github.com/Balogunibrahim) — MSc Information Technology with Project Management (Distinction), BEng Computer Engineering.

## Features

- **Shift management** — log shifts across multiple employers, calendar and roster views, timesheets, reminders, and offline shift entry that syncs when back online
- **Pay & tax engine** — earnings, PAYE/tax-code and National Insurance estimates, take-home pay, unpaid amounts, "real" hourly rate after travel, and payday tracking
- **Payslip checking** — parse payslips and flag discrepancies between hours worked and pay received
- **Travel tracking** — record travel time/cost per shift and factor it into your real rate
- **Zero AI assistant** — chat over your own work and pay data, with usage caps on the free tier
- **Zero+ subscription** — Stripe-powered upgrade with checkout, billing portal and webhook-driven entitlement
- **Account & data controls** — authentication, dark mode, and full account deletion

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, PWA (vite-plugin-pwa), Lucide icons |
| Backend | Supabase (Postgres, Auth), serverless Edge Functions |
| Payments | Stripe Checkout, Billing Portal, webhooks |
| AI | LLM-backed assistant ("Zero") over user data, with spend caps |
| Testing | Vitest — 86 test files covering finance calculations, security, CORS, release checks and UI |
| Tooling | ESLint, CI workflows, release-check scripts, Vercel deployment config |

## Engineering highlights

- **Finance logic as tested pure modules** — tax, PAYE, tax codes/regions, payslip reconciliation, travel and shift calculations live in `src/lib/finance/` with dedicated test suites
- **Offline-first shifts** — pending-shift queue with overlap detection, synced on reconnect
- **Secure serverless backend** — Stripe webhooks, payslip parsing, reminders and account deletion run as Supabase Edge Functions; secrets and storage handling covered by security tests
- **Database migrations** — 12 versioned Postgres migrations with rollbacks
- **Product documentation** — phased roadmap, feature list, UI spec, accessibility, security and PWA audits in `docs/`

## Project structure

```
src/
  features/    auth, shifts, money, billing, profile
  lib/         finance engine, offline sync
  tabs/        Home, Calendar, Money, Planner, Travel, Zero (AI), Profile
  components/  UI, layout, auth, work components
supabase/
  functions/   Stripe checkout/webhook, billing portal, payslip parsing,
               reminders, account deletion, Zero AI
  migrations/  versioned database schema
tests/         finance, security, functions, release and UI suites
docs/          roadmap, UI spec, accessibility, security, PWA audits
```

## Getting started

```bash
npm install
npm run dev      # local development
npm test         # Vitest test suite
npm run build    # production build
npm run lint     # ESLint
```

Backend features require a Supabase project (apply `supabase/migrations/`, deploy `supabase/functions/`) and Stripe keys for billing. See `ZeroPlus-Stripe-Setup.md` for payment setup.

## Roadmap

From shift tracker to a money-and-work platform for UK shift workers: payslip/underpayment checking as the flagship paid feature, deeper financial planning (set-aside pots, income forecasting, holiday-pay calculator), employment guidance, and — later — credentials and shift discovery. Full plan in [`ZeroContract-Roadmap.md`](ZeroContract-Roadmap.md).

## About the developer

Built by Ibrahim Balogun, a UK-based IT professional with a background in systems analysis, data analysis, field network engineering and software development. ZeroContract is an independent product — every line, from the tax engine to the Stripe webhooks, is in this repository.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
