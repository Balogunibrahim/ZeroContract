# Auth emails

Version controlled copies of the emails Supabase Auth sends. Supabase does not
read these files: a change here only reaches users once it is pasted into the
dashboard.

## Confirm signup

| | |
|---|---|
| Template | [`confirm-signup.html`](./confirm-signup.html) |
| Subject | `Welcome to ZeroContract. Verify your email` |
| Preview text | `Your shifts, earnings and real hourly rate are waiting.` (built into the HTML) |

### Put it live (Supabase dashboard)

1. Supabase Dashboard → project `jsvpkkvlnixehpixkkhs` → **Authentication** → **Email Templates** → **Confirm signup**.
2. **Subject heading:** `Welcome to ZeroContract. Verify your email`
3. **Message body:** replace everything with the full contents of `confirm-signup.html`.
4. Save, then sign up with a test address and check the email on a phone and a desktop client.

Nothing else changes: the auth flow, redirect URLs and confirmation link are untouched.

> Emails only send once the SMTP login in **Authentication → SMTP Settings** works.
> On 8 Oct 2026 it was failing with `535 Authentication failed`.

### Template variables

| Variable | Use | Notes |
|---|---|---|
| `{{ .ConfirmationURL }}` | CTA button and the copy/paste link | Supabase's standard confirmation link. Do not change. |
| `{{ .Data.first_name }}` | Headline name | Auth user metadata. Guarded by `{{ if .Data.first_name }}`, so the headline falls back to "Welcome to ZeroContract". |

**first_name today:** email sign up (`signUpWithEmail`) sends only the email and
password, so Auth metadata has no `first_name` and every email currently shows
the fallback headline. The name the user types is saved to `profiles` after
confirmation, which the email template cannot read. Sending it as
`options.data.first_name` at sign up would personalise the email but would also
store the first name in Auth metadata as well as `profiles`; that is a separate
decision.

### Email client notes

* Table layout, inline CSS, system fonts only. No JavaScript, web fonts, CSS
  variables or background images.
* Supabase renders templates with Go `html/template`, which **removes HTML
  comments**, including Outlook conditional comments. The layout therefore
  works without them: the 600px width comes from a `width="600"` attribute and
  the button padding from `mso-padding-alt`. In Outlook for Windows the cards
  stack in one column.
* **Light and dark are both designed.** Light: cream outer `#F7F5EF`, white
  panel, forest header `#09261F`, CTA `#0E342B`. Dark: outer `#101513`, panel
  `#17211E`, white headings, body `#C7D0CC`, muted `#9AA7A2`, CTA `#19A878`.
  The header and white CTA text are the same in both.
  * Apple Mail, iOS Mail, Outlook for Mac: `@media (prefers-color-scheme: dark)`.
  * Outlook.com and the Outlook apps: `[data-ogsc]` / `[data-ogsb]` rules.
  * Gmail iOS ignores both and recolours the email itself. The light design is
    built to invert cleanly (white panel, light cards, no cream), and the white
    text on dark (header "Zero", the button) is locked with Gmail's blend mode
    fix (`u + .body .gm-screen/.gm-diff`), which changes nothing elsewhere.
    Gmail's recolouring can't be reproduced off device: check it on an iPhone.
  * White on `#19A878` is 3.0:1, which passes for the button's large bold
    text only (19px bold).
* The only image is the app icon (`https://www.zerocontract.io/icon-192.png`,
  from `public/`). With images off, the text wordmark and the button still show.
* The product visual is HTML, with no figures, so nobody mistakes it for their
  own data.
* Mobile: single column below 620px, full width button, no horizontal scroll
  from 320px up, including in clients that ignore `<style>`.
