# Spacing and surfaces (ZC 032)

All values are tokens in `src/styles/tokens.css`. Use the token for the job, not a raw number.

## Spacing (4px base)

| Token | px |
| :--- | :--- |
| `--zc-space-1` | 4 |
| `--zc-space-2` | 8 |
| `--zc-space-3` | 12 |
| `--zc-space-4` | 16 |
| `--zc-space-5` | 20 |
| `--zc-space-6` | 24 |
| `--zc-space-8` | 32 |
| `--zc-space-10` | 40 |
| `--zc-space-12` | 48 |

Page side padding is `--zc-page-x` (20px mobile, 24px tablet, 32px desktop). Section spacing is `--zc-section-gap`. Pages use `<Page>` from `src/components/ui`, which applies both and clears the bottom navigation.

Values under 4px (a 2px gap between a label and its value) are optical nudges and stay as numbers.

## Radius

| Token | px | For |
| :--- | :--- | :--- |
| `--zc-radius-xs` | 6 | bars, badges, tags |
| `--zc-radius-sm` | 10 | small controls, chips |
| `--zc-radius-md` | 12 | medium controls, icon tiles |
| `--zc-radius-control` | 14 | buttons and inputs |
| `--zc-radius-card` | 20 | cards |
| `--zc-radius-sheet` | 24 | dialogs and bottom sheets |
| `--zc-radius-pill` | 999 | pills |

Circles use `50%`.

## Surfaces and elevation

Cards are a surface with a hairline border and no shadow (`<Card>`, or `cardStyle` in `src/theme.js` for older screens). Shadows are only for things that float:

| Token | For |
| :--- | :--- |
| `--zc-shadow-float` | dialogs and centred sheets |
| `--zc-shadow-sheet` | bottom sheets (casts upward) |
| `--zc-shadow-primary` | the main primary action |
| `--zc-shadow-knob` | switch thumbs |
| `--zc-shadow-nav` | the navigation's top hairline |

Each has a dark theme value.

## Migration notes

Older inline values were moved onto the nearest step. A value exactly between two steps went up for padding (keeps tap areas) and down for gaps and margins (keeps layouts compact). The visible effect is a pixel or two; nothing overflows at 320px and no tap area got smaller.

Not covered: the marketing landing page and the printable timesheet, which have their own stylesheets.

## Checks

`tests/client/spacing.test.js` fails if an inline style in the app uses a raw padding, margin, gap, radius or shadow value.
