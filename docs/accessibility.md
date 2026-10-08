# Accessibility baseline (ZC 133)

Target: WCAG 2.2 AA for the core flows, plus the spec's 44px touch targets.

## What's covered

| Area | How |
| :--- | :--- |
| Touch targets | Buttons, inputs, switches, chips, dialog close buttons, toast actions and standalone links are at least 44px tall (`--zc-touch`). |
| Visible focus | `:focus-visible` outline everywhere (`src/index.css`); no inline `outline: none` on controls. The Zero question box draws its ring on the whole pill (`.zc-ask:focus-within`). |
| Keyboard | Every overlay (shared `Modal` and `Sheet`, plus Add shift, shift details, timesheet, compare shifts, Zero+, Settings dialogs, privacy policy, onboarding) uses `useModalBehaviour`: Escape closes, focus moves in, Tab stays inside, focus returns to what opened it. Landing page links have an `href`, so they're reachable by Tab. "Skip to content" is the first Tab stop. |
| Semantic labels | Dialogs have `role="dialog"`, `aria-modal` and a title via `aria-labelledby`. Settings switches are `role="switch"` with a name and `aria-checked`. Toggle chips use `aria-pressed`. Form errors use `role="alert"`. The sign in, reset password and landing pages have a `main` landmark and an `h1`. |
| Contrast | Text at least 4.5:1 and control boundaries at least 3:1 in light and dark. The legacy `--zc-tint` and `--zc-goldTint` now follow the theme, so brand and gold text stays readable in dark mode. |

## Known exceptions

* **Calendar days at 320px are 37px.** Seven columns don't fit 44px each on a 320px screen. They meet WCAG 2.2's 24px minimum, and each day spans its full column. They're 44px or more from 390px up.
* **Inline text links inside sentences** (for example "New here? Create an account") are exempt from the target size rule. They still meet the 44px height through `linkBtn`.
* **The landing page phone mock-up** is decorative (`aria-hidden`).

## Checks

* `tests/client/accessibility.test.jsx`: dialog wiring, switches, focus styles, landmarks, alert roles, dark mode tints and target sizes.
* The browser audit used for this ticket ran axe-core on 16 screens and dialogs, a Tab sweep on every main screen, and keyboard open, Escape and focus return on 8 dialogs. It ran at 320, 390, 768 and 1280px, in light and dark.
