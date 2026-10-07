# Typography (ZC 031)

Sizes come from `src/styles/tokens.css` and the classes from `src/styles/ui.css`. Use the class for the role, not an inline font size.

| Role | Class | Element | Size | Weight | Font |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Hero figure (the big number on a card) | `zc-display` | `p` | 36 to 44px | 700 | Space Grotesk |
| Page title (Home, Work, Money, Zero, Settings, Travel) | `zc-h1` | `h1` | 28 to 32px | 700 | Space Grotesk |
| Dialog or sheet title, card headline | `zc-h2` | `h2` | 22 to 24px | 700 | Space Grotesk |
| Section title, calendar month | `zc-h3` | `h2` or `h3` | 18 to 20px | 600 | Space Grotesk |
| Small label above a title or figure | `zc-eyebrow` | `p`, or `h2` when it names a region | 12px, uppercase | 600 | Inter |
| Body | none (inherited) | | 16px | 400 | Inter |

The element follows the document outline; the class sets the look. A dialog title is an `h2` with `zc-h2`, whatever level its screen uses.

On a dark header (sign in, reset password, Zero+), keep the class and add `color: "inherit"` so the heading stays white.

## Numbers

Tabular (fixed width) figures are on for the whole app: `font-variant-numeric: tabular-nums` is set on `:root` in `src/index.css`, and form controls inherit it (browsers don't do that by default). Money and hours line up in lists and don't shift as they change. `zc-num` still marks a number explicitly.

Inter has real tabular figures. Space Grotesk's figures are already the same width, so display numbers line up either way.

## Not covered

The marketing landing page (`Landing.jsx`) and the printable timesheet keep their own stylesheets.

## Checks

`tests/client/typography.test.js` fails if a heading in the app gets an inline font size or loses its role class, or if the tabular setting is removed.
