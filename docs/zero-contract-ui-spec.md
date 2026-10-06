ZERO CONTRACT V2 — UI/UX SPECIFICATION

Purpose
Create a premium mobile first financial utility for shift workers. The product should feel like a focused fintech product, not a generic SaaS dashboard.

Product promise
Track your work. Understand your money. Get paid correctly.

Core experience
Plan shift → work shift → track earnings → account for travel → predict take home → get paid → verify payslip → identify discrepancies → ask Zero what to do next.

Design direction
Use the existing Zero Contract identity as the foundation: deep green, soft green, warm gold, warm off white, deep charcoal. Refine it rather than replacing it.
Visual references: Monzo, Revolut, Linear, modern UK fintech. Do not copy any one product.

Design principles
1. Mobile first.
2. One obvious primary action per screen.
3. Strong typography and whitespace.
4. Financial information must be instantly scannable.
5. Use cards selectively, not everywhere.
6. Avoid gradients unless extremely subtle.
7. Avoid excessive borders, shadows, illustrations and decorative UI.
8. Avoid generic admin dashboard layouts.
9. Use tabular numerals for money, hours and rates.
10. Desktop is a wider version of the mobile composition, not a separate product.

Color tokens
--zero-green-950: #09261F
--zero-green-900: #0E342B
--zero-green-700: #175447
--zero-green-500: #2D7664
--zero-green-100: #E5F1ED
--zero-green-50: #F3F8F6
--zero-gold-500: #D8A84E
--zero-gold-100: #F8EED8
--zero-cream: #F7F5EF
--zero-white: #FFFFFF
--zero-charcoal: #18201D
--zero-muted: #68736F
--zero-border: #DDE4E0
--zero-danger: #B94A48
--zero-danger-bg: #FBEDEC
--zero-success: #2E7D5B
--zero-success-bg: #EAF5EF

Typography
Primary display font: Space Grotesk.
Body fallback: system sans serif.
Use 700 to 800 weight for large financial figures.
Use 500 to 600 for labels and navigation.
Use 400 to 500 for supporting copy.
Use tabular numerals for financial data.
Suggested scale:
Display 36 to 44px
H1 28 to 32px
H2 22 to 24px
H3 18 to 20px
Body 15 to 17px
Small 12 to 14px

Spacing
Use a consistent 4px base.
4, 8, 12, 16, 20, 24, 32, 40, 48px.
Page horizontal padding: 20px mobile, 24px tablet, 32px desktop.
Section spacing: 24 to 32px.

Shape
Primary card radius: 20px.
Input radius: 14px.
Button radius: 14px.
Small controls: 10 to 12px.
Do not mix many unrelated radii.

Elevation
Use mostly surface contrast and border contrast.
Use shadows only for floating sheets, modals and the main primary action where needed.

Buttons
Primary: deep green fill, white text, medium or semibold weight.
Secondary: soft green or white surface with green text.
Tertiary: text action.
Danger: restrained red.
Full width primary action on mobile forms.
Minimum touch target 44px.

Navigation
Bottom navigation on mobile:
Home
Work
Money
Zero
Profile

Do not make Travel a top level destination. Integrate travel into Work and Money.
Desktop: persistent left navigation or compact top navigation, but preserve the same five destinations.

HOME
Goal
Answer three questions immediately:
What am I working next?
How much am I making?
Is there anything I need to know?

Structure
Top:
Greeting
Small date
Profile/avatar button

Primary block:
NEXT SHIFT
Tomorrow
06:00–14:00
Employer
Estimated earnings
Small travel indicator if travel is configured
Primary action: View shift

Secondary metrics:
This week
£earned
Hours worked
Real hourly rate

Money to chase
Unpaid shifts
Amount still outstanding
Action: Review unpaid

Zero insight
A single concise recommendation.
Example:
“You have £184.20 from completed shifts still marked unpaid.”
Action: Review shifts

Quick action
+ Add shift

Home rules
The next shift must visually dominate.
Do not show more than 3 primary metrics at once.
Do not turn the home screen into a dashboard wall.

ADD SHIFT
Goal
Add a shift in under 10 seconds for returning users.

Step order
Employer
Date
Start
End

Then optional collapsed fields
Rate
Travel
Payday
Notes
Workplace

Use large touch friendly inputs.
Persist recently used employer and rate.
When employer is selected, intelligently prefill known rate and workplace where appropriate.
Show live calculated earnings before save.
Primary button: Add shift.

WORK
Goal
Plan and understand work.

Default view
Upcoming shifts first.
Then today.
Then recent completed shifts.

Each shift row should show
Date
Time range
Employer
Hours
Estimated gross
Status

Use strong visual distinction between upcoming, completed, paid and unpaid.
Allow week and calendar views.
Keep filtering simple.

MONEY
Goal
Give a clear answer to “What have I earned and what will I actually receive?”

Top controls
Week
Month
Pay period
Custom

Primary summary
Earned
Expected
Unpaid
Paid

Secondary breakdown
Gross
Estimated tax
Estimated take home
Travel
Effective hourly rate

Clearly label estimates.
Never present estimated tax or take home as guaranteed.

Use a simple earnings trend visualization only when it adds decision value.
Prefer one strong chart over several small charts.

PAYSLIP CHECKER
Make this a flagship Zero Contract feature.

Flow
1. Upload payslip
2. Parse
3. Review extracted information
4. Match against recorded shifts
5. Show result

Result states
Matched
Partially matched
Difference found
Cannot verify

Use neutral wording.
Example:
“This payslip does not match the earnings recorded in Zero.”
Do not accuse an employer of wrongdoing.

Comparison screen
Recorded hours
Payslip hours
Recorded gross
Payslip gross
Recorded deductions
Payslip deductions
Difference
Possible reason
Recommended action

ZERO
Goal
Zero is the intelligent financial and work companion, not a generic chatbot.

Opening state
Show useful starter actions:
How much will I take home?
What money am I still owed?
Check my next shift
Explain my payslip
Why is my take home lower this month?

Zero should use structured context:
Upcoming shifts
Recent shifts
Earnings summary
Unpaid money
Travel summary
Payslip issues
Profile

Zero should recommend actions, not only answer questions.
Action examples:
Review unpaid shift
Check payslip
View upcoming shift
Calculate take home
Explain tax
Draft payroll message

Zero response UI
Keep answers compact.
Use highlighted figures and small action buttons.
Do not overwhelm with chat history.
Surface the relevant record or calculation beside the response when useful.

PROFILE
Sections
Personal details
Employment defaults
Tax and pay settings
Notification preferences
Zero+ subscription
Security
Help

Keep account controls simple and grouped.

ONBOARDING
Ask only what is necessary to provide immediate value:
Name
Typical employer
Pay rate
Pay frequency
Travel preference
Tax context if required by existing product logic

End onboarding with one clear action:
Add your first shift

AUTH
Minimal, trustworthy and fast.
Avoid visually heavy authentication pages.
Clearly communicate why sensitive permissions or data are needed.

COMPONENT SYSTEM
Build reusable primitives before screen specific styling:
Button
IconButton
Card
StatCard
Input
Select
DateInput
TimeInput
Sheet
Modal
Badge
Toast
EmptyState
Skeleton
SectionHeader
MoneyDisplay
Metric
BottomNavigation
ShiftRow
EarningsBreakdown
StatusChip

MOTION
Use short, restrained transitions.
150 to 220ms for small interactions.
Use slide or fade for sheets and modals.
Avoid bouncing, excessive parallax or decorative animation.
Respect prefers-reduced-motion.

RESPONSIVE
Explicitly test:
320px
375px
390px
430px
768px
1024px and above

At small widths, content must remain usable without horizontal scrolling.
Forms must use the full available width.
Desktop should increase content width and spacing, not create dense grids.

STATES
Every major screen needs:
Loading state
Empty state
Error state
Success state
Offline state where applicable

Empty states should explain what to do next.
Errors should be specific and actionable.
Never silently swallow important errors.

ACCESSIBILITY
Minimum 44px touch targets.
Strong focus states.
Labels for all form controls.
Keyboard usable.
Adequate color contrast.
Do not use color alone to communicate status.
Respect reduced motion.
Use semantic HTML.

ANTI PATTERNS
Do not rebuild the backend to achieve the UI.
Do not create fake data merely to make the UI look better.
Do not hide important financial values behind unnecessary taps.
Do not use cards for every element.
Do not make every screen a rounded rectangle.
Do not install a large UI library without a clear need.
Do not introduce random spacing or colors.
Do not alter financial calculation rules during visual redesign.

IMPLEMENTATION ORDER
1. Create design tokens and shared primitives.
2. Redesign Home and perfect it.
3. Redesign Add Shift.
4. Redesign Work.
5. Redesign Money.
6. Productise Payslip Checker.
7. Redesign Zero.
8. Redesign Profile and onboarding.
9. Add complete states and accessibility.
10. Run responsive and visual QA.

Definition of visual done
The app feels like one coherent product.
Home has a clear visual hierarchy.
Money values are easy to scan.
Add Shift is fast.
Zero feels integrated with the product.
Spacing and typography are consistent.
Mobile layouts work at 320px without breaking.
Desktop does not feel like an unrelated dashboard.
No obvious legacy styling remains.
