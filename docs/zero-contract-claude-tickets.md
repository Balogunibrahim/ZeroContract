ZERO CONTRACT V2 — CLAUDE READY ENGINEERING TICKETS

Repository: Balogunibrahim/ZeroContract

WORKING RULES FOR CLAUDE

Preserve the current React + Vite + Supabase architecture unless inspection proves a change is necessary.
Do not rebuild from scratch.
Do not rewrite working financial logic during UI work.
Do not create fake functionality.
Inspect the current code before changing it.
Keep changes incremental and testable.
Do not expose Supabase service role credentials.
Do not trust client editable premium flags for billing authorization.
Treat user financial data as private.
For every ticket, run relevant tests and verify the app still builds.
Prefer small commits or pull requests grouped by ticket.

EPIC 01 — REPOSITORY STABILISATION

ZC 001 — Remove repository debris
Priority: P0
Objective: Remove unused backup files, generated artefacts and dead files without breaking imports.
Acceptance:
No broken imports.
No obsolete build artefacts committed.
Application builds successfully.

ZC 002 — Dependency audit
Priority: P0
Objective: Identify unused, duplicated or risky dependencies.
Acceptance:
Dependency list is justified.
Unused packages are removed only when safe.
Build and tests pass.

ZC 003 — Linting and formatting foundation
Priority: P1
Objective: Establish consistent code quality rules.
Acceptance:
Lint runs locally and in CI.
Formatting is consistent.
Existing code is not mass reformatted unless necessary.

ZC 004 — Testing foundation
Priority: P0
Objective: Add a practical test framework and test structure.
Acceptance:
Tests run with one command.
At least one unit test exists for the financial domain.
CI or build workflow can execute tests.

EPIC 02 — ARCHITECTURE

ZC 010 — Break up App.jsx
Priority: P0
Objective: Reduce App.jsx responsibility without changing behaviour.
Target structure:
src/app
src/features/auth
src/features/shifts
src/features/money
src/features/travel
src/features/payslips
src/features/zero
src/features/billing
src/features/profile
src/components/ui
src/components/layout
src/services
src/lib
src/utils
Acceptance:
App.jsx becomes orchestration only.
Feature logic is moved behind hooks and services.
No behaviour regression.

ZC 011 — Shift service
Priority: P0
Objective: Centralise shift reads, creates, updates and deletes.
Acceptance:
UI components do not contain raw shift database operations.
Errors are surfaced.
Service is testable.

ZC 012 — Profile service
Priority: P1
Objective: Centralise profile reads and updates.
Acceptance:
Profile access is isolated.
Sensitive fields are handled deliberately.

ZC 013 — Authentication hook
Priority: P0
Objective: Centralise authentication and session state.
Acceptance:
Auth state is available through one hook or service.
Sign in, sign out and session refresh still work.

ZC 014 — Shift data hook
Priority: P0
Objective: Create a clean reactive interface for shift data.
Acceptance:
Components can consume shifts without knowing Supabase details.
Loading, error and refresh states exist.

EPIC 03 — FINANCIAL ENGINE

ZC 020 — Financial domain
Priority: P0
Objective: Extract hours, earnings, tax, travel, take home and real hourly rate into deterministic utilities.
Acceptance:
No UI component owns core financial calculations.

ZC 021 — Deterministic calculations
Priority: P0
Objective: Ensure identical inputs produce identical outputs.
Acceptance:
Explicit handling for missing values, rounding, overnight shifts and invalid times.
Tests cover key calculations.

ZC 022 — Overnight shift tests
Priority: P0
Objective: Prevent errors where end time is after midnight.
Acceptance:
Overnight shifts calculate correct hours and gross earnings.

ZC 023 — UK tax calculation tests
Priority: P0
Objective: Lock down current product tax logic with tests.
Acceptance:
Tests clearly state assumptions and boundaries.
No silent tax rule changes.

EPIC 04 — UI DESIGN SYSTEM

ZC 030 — Zero Design System
Priority: P0
Objective: Build shared visual foundations from the UI specification document.
Acceptance:
Color tokens exist.
Typography tokens exist.
Spacing and radius tokens exist.
Shared primitives exist.
No random component styling for repeated patterns.

ZC 031 — Typography system
Priority: P1
Objective: Standardise heading, body, label and financial number styles.
Acceptance:
Money and hours use tabular numerals.
Hierarchy is consistent across screens.

ZC 032 — Spacing and surface system
Priority: P1
Objective: Standardise spacing, surfaces, borders and shadows.
Acceptance:
Repeated layout values use tokens.

ZC 033 — Responsive shell
Priority: P0
Objective: Implement mobile first page shell and desktop adaptation.
Acceptance:
320, 375, 390, 430, 768 and 1024+ widths are usable.
No horizontal scrolling.

EPIC 05 — HOME

ZC 040 — Home redesign
Priority: P0
Objective: Rebuild Home around the hierarchy in the UI specification.
Acceptance:
Next shift is dominant.
Weekly money and hours are immediately visible.
Unpaid money is surfaced.
Zero insight is surfaced.
Add Shift is obvious.
Existing data drives all displayed values.

ZC 041 — Home states
Priority: P1
Objective: Add proper loading, empty, error and no upcoming shift states.
Acceptance:
Each state gives the user a clear next action.

EPIC 06 — ADD SHIFT

ZC 050 — Fast shift entry
Priority: P0
Objective: Allow a returning user to add a shift in under 10 seconds.
Acceptance:
Employer, date, start and end are first.
Recently used employer and known defaults can be reused.
Live earnings estimate appears before save.

ZC 051 — Shift form UX
Priority: P0
Objective: Make optional data progressive rather than visually overwhelming.
Acceptance:
Rate, travel, payday, notes and workplace are optional and discoverable.
Validation is inline and specific.

EPIC 07 — WORK

ZC 060 — Work redesign
Priority: P0
Objective: Create a clear planning view for upcoming, today and completed shifts.
Acceptance:
Week view exists.
Calendar view remains usable.
Shift rows have strong status hierarchy.

ZC 061 — Shift details
Priority: P1
Objective: Improve the single shift detail experience.
Acceptance:
Shows time, hours, gross, travel, real hourly rate, payday and payment status.
Edit and mark paid actions are obvious.

EPIC 08 — MONEY

ZC 070 — Money redesign
Priority: P0
Objective: Make Money answer earned, expected, unpaid and paid at a glance.
Acceptance:
Week, month, pay period and custom filters work.
Estimated values are clearly labelled.

ZC 071 — Earnings breakdown
Priority: P0
Objective: Show gross, estimated tax, estimated take home, travel and effective hourly rate.
Acceptance:
Calculations use financial domain utilities.
No duplicated calculation logic exists in the UI.

EPIC 09 — PAYSLIP CHECKER

ZC 080 — Productionise payslip checker
Priority: P0
Objective: Make upload, parse, review and compare reliable.
Acceptance:
Upload errors are handled.
Extracted values can be reviewed before comparison.
No public exposure of uploaded payslip data.

ZC 081 — Payslip discrepancy engine
Priority: P0
Objective: Compare payslip values with Zero shift records.
Acceptance:
Can identify matches, partial matches, differences and cannot verify.
Comparison logic is deterministic and tested.

ZC 082 — Payslip results UI
Priority: P0
Objective: Create a trustworthy comparison result experience.
Acceptance:
Recorded hours and payslip hours are compared.
Recorded gross and payslip gross are compared.
Differences show magnitude.
Copy remains neutral and non accusatory.
Recommended next action is shown.

EPIC 10 — ZERO AI

ZC 090 — Zero system behaviour
Priority: P0
Objective: Define Zero as a product companion focused on work and money.
Acceptance:
Responses are concise.
Zero can explain calculations.
Zero does not invent financial facts.
Sensitive information is handled appropriately.

ZC 091 — Zero context engine
Priority: P0
Objective: Send structured context rather than dumping the database into prompts.
Context:
upcomingShifts
recentShifts
earningsSummary
unpaidMoney
travelSummary
payslipIssues
profile
Acceptance:
Context is minimal, relevant and clearly typed.

ZC 092 — Zero actions
Priority: P0
Objective: Turn advice into product actions.
Actions:
Review unpaid shift
Check payslip
View next shift
Calculate take home
Explain tax
Draft payroll message
Acceptance:
Actions navigate to the correct product state.

EPIC 11 — BILLING

ZC 100 — Stripe audit
Priority: P0
Objective: Verify checkout, webhook validation, subscription state, renewal, cancellation and failed payment handling.
Acceptance:
Server is authoritative for subscription state.
Webhook events are validated.

ZC 101 — Remove client controlled premium access
Priority: P0
Objective: Ensure premium access cannot be granted by editing browser state.
Acceptance:
Premium authorization is derived from trusted backend state.

EPIC 12 — SECURITY

ZC 110 — Supabase RLS audit
Priority: P0
Objective: Confirm users can access only their own shift, profile and financial records.
Acceptance:
Authenticated user isolation is verified.
Unauthorised read and write cases have tests or documented verification.

ZC 111 — Storage security audit
Priority: P0
Objective: Keep payslips private.
Acceptance:
No public bucket or public URL exposes sensitive payslip files.
Access is scoped to the owner.

ZC 112 — Session behaviour review
Priority: P1
Objective: Replace unnecessarily aggressive logout behaviour with secure, practical session handling.
Acceptance:
Backgrounding the app does not cause surprising sign out.
Sensitive actions can require reauthentication where appropriate.

EPIC 13 — PWA

ZC 120 — PWA audit
Priority: P1
Objective: Verify manifest, icons, service worker, installability, caching and update behaviour.
Acceptance:
Installability works on supported browsers.
Stale assets are not served indefinitely.

ZC 121 — Offline shift creation
Priority: P2
Objective: Allow a user to record a shift without reliable connectivity.
Acceptance:
Shift is stored locally.
Sync occurs when connectivity returns.
Conflicts are handled explicitly.

EPIC 14 — PRODUCT POLISH

ZC 130 — Empty states
Priority: P1
Objective: Replace blank screens with useful next actions.
Acceptance:
Every primary screen has an intentional first time state.

ZC 131 — Loading states
Priority: P1
Objective: Replace jarring loading behaviour with skeletons or clear progress states.
Acceptance:
No major layout jumping.

ZC 132 — Error states
Priority: P0
Objective: Make failures understandable.
Acceptance:
No important error is swallowed.
Retry actions exist where appropriate.

ZC 133 — Accessibility
Priority: P0
Objective: Bring core flows to a strong accessibility baseline.
Acceptance:
44px touch targets.
Visible focus.
Keyboard usable.
Semantic labels.
Adequate contrast.
Reduced motion support.

ZC 150 — Postcode address search and saved workplaces
Priority: P1
Objective: Make returning user shift entry take under 10 seconds by finding addresses by UK postcode and reusing saved workplaces.
Acceptance:
Postcode format is validated in any spacing or case.
Matching addresses are listed and one tap fills the address; manual entry always remains available.
Workplaces can be saved and picked when adding a shift, reusing travel for that address.
No database, RLS, finance engine, payslip, Zero AI or privacy policy changes.

ZC 160 — Employer specific tax estimation
Priority: P1
Objective: Estimate tax, NI, student loan, postgraduate loan and take home per employer and per pay period, using each employer's own tax code, region, pay frequency and NI category. Basic estimate free; Zero+ adds a payslip based (cumulative) estimate.
Delivery:
PR 1: pay period tax module (lib/finance/taxCode.js, taxRegions.js, paye.js, employerTax.js) and tests. No UI, no schema change; the annual estimator is unchanged.
PR 2: employer tax settings in the employer flow (defaults Scotland, weekly) and per employer plus combined figures in Money.
PR 3: Zero context with employer tax settings.
PR 4: payslip extraction of year to date figures, NI category and postgraduate loan; Zero+ cumulative estimate (needs edge function deploy).
Acceptance:
One employer's settings never affect another's shifts.
Employer settings are dated; past periods keep the settings in effect for them.
Employers without tax settings keep today's behaviour.
Estimates are labelled "Estimated take home" with "Estimate only. Your actual payslip may differ."

ZC 161 — Correct the annual tax estimator's handling of Scottish special codes
Priority: P1
Objective: utils/taxUtils.js estimateTax ignores the S prefix and does not recognise SBR, SD0 to SD3 or Welsh C codes: SBR and SD codes are treated as the standard allowance (e.g. £1,446 tax on £20,000 for SBR instead of £4,000), D0 and D1 always use England/NI rates, and malformed codes are silently treated as 1257L.
Scope: fix the annual estimator only, reusing lib/finance/taxCode.js for parsing. This changes figures existing users see, so release notes must say so.
Acceptance:
Regression tests for S1257L, SBR, SD0, SD1, SD2, SD3, C1257L, BR, D0, D1, 0T, K codes and a malformed code, with hand worked expected figures.
The current figures for codes without a regional special form (1257L, S1257L, BR, 0T, K) are unchanged.
Explain every changed figure before merging.

EPIC 15 — RELEASE

ZC 140 — Production readiness audit
Priority: P0
Objective: Review security, performance, billing, calculations, PWA, accessibility and UX before release.
Acceptance:
All P0 tickets are complete or explicitly waived.

ZC 141 — Production checklist
Priority: P0
Objective: Create a repeatable release checklist.
Checklist areas:
Database
RLS
Storage
Auth
Stripe
Edge Functions
Environment variables
Build
PWA
Error monitoring
Accessibility
Responsive QA
Financial calculation tests

CLAUDE EXECUTION FORMAT

For every ticket Claude should:
1. Inspect the relevant existing files first.
2. Summarise the current implementation and risks.
3. Propose the smallest safe change.
4. Implement the change.
5. Add or update tests.
6. Run lint, tests and build where available.
7. Report changed files.
8. Report verification results.
9. Flag anything that requires a product decision instead of guessing.

Do not combine unrelated tickets into one large refactor.
When a UI ticket conflicts with existing working business logic, preserve the business logic and change the presentation layer first.
