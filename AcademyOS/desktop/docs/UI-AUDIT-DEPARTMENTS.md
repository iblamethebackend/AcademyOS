# UI audit: department dashboards (`/staff`) and role previews

Scope: every staff/department dashboard on `/staff` (principal, front office, admissions, finance, HR, examinations,
library, science labs, performing arts, sports & PE, facilities & stores, transport, medical room, counsellor,
safeguarding lead, school IT, hostel & meals, canteen, uniform & book store, alumni, communications, department staff),
`/staff/department`, the multi-workspace chooser on `/dashboard`, and the 27 role previews `/platform/preview/<slug>`.

Method: production build, signed in as each QA role, at 375 / 768 / 1024 / 1440 / 1920 in light and dark. Each screen was
checked by script (page and pane overflow, content past the pane, clipped or spilling text, ellipsis without a tooltip,
ALL-CAPS and letter-spaced labels, raw ids, `undefined`/`NaN`/bare dashes, snake_case values, WCAG AA text contrast,
light boxes in dark mode, touch targets under 40px and inputs under 16px on phones, unlabelled buttons, heading scale,
panel surface radius/padding/shadow) and then by eye from per-panel screenshots (1440 light, 375 dark).
Script: `test-results/ui2/audit.mjs` (local, not committed).

Status key: Fixed = changed in this pass. Proposed = needs a shared file owned by someone else.

## Layout, spacing and surfaces

| Screen / panel | Bug | Fix |
| --- | --- | --- |
| Admissions, front office: Enquiry pipeline | Rendered as a borderless "plain" section in a stack of cards; content sat on the pane edge and the description clipped at 375px | Fixed: uses the standard card surface (`AppSection` card) |
| Every department: School calendar | 20px heading and 24px padding (every other panel is 17px / 20px); alternate weeks striped grey by the app-wide table zebra rule | Fixed (scoped in `department.css`): 17px heading, card padding, no striping inside the month grid |
| Every department: School calendar at 375px | Event-day button narrower than its number ("24" spilled 5px) | Fixed: day buttons fill the cell with no inner padding |
| Approvals inbox, announcement approvals | Empty-state line touched the segmented control | Fixed: 14px gap and muted state text after every segmented control |
| Store purchases | Empty list element left a 40px blank band above the empty message | Fixed: list only renders when there are records |
| Substitutions | No description; Refresh floated mid-row and misaligned with the fields at 375px | Fixed: description added; toolbar left-aligned with Refresh pinned right (full width on phones) |
| HR: Staff register | Search field too narrow, placeholder cut to "Name, email, role or design" | Fixed: 24rem field |
| Assigned work | Task status used a hard-coded light green pill (white box in dark mode) | Fixed: tinted token surface in both themes |
| School directory | Raw browser disclosure triangle in a tiny card beside assigned work | Fixed: full-width disclosure row with chevron, hover and focus ring |
| Every disclosure (`summary`) in department panels | Heavy black browser triangles | Fixed: small muted markers |
| `/dashboard` workspace chooser | School monogram stretched into a wide pill (`.account-choice-list span { flex: 1 }` overrode the mark's `flex: none`) | Fixed: mark keeps its 38px square |
| Science labs, IT computer-lab bookings | Date field rendered as "05 - 12 - 2026" (tabular figures on a date input) | Fixed |

## Phones (375px)

| Screen | Bug | Fix |
| --- | --- | --- |
| All 22 department dashboards | 5 to 27 controls per page under 40px tall (32px buttons, 36px segmented tabs, 38px inputs, text buttons, disclosure rows, transport tabs) | Fixed: every button, field, tab, text button and disclosure in a department panel is at least 40px on phones; fields use 16px text (no iOS zoom) |
| Front office: Authorised pickup, Substitutions | "Find student" and Refresh 32px | Fixed (same rule) |
| No horizontal overflow found on any dashboard at any size | | |

## Vague or raw information

| Screen | Bug | Fix |
| --- | --- | --- |
| Principal: Medical Room activity | Two cells always showed a bare "—" (care alerts, verified emergency contact are never sent to leadership) | Fixed: leadership summary shows only the figures it receives; loading states say "Loading…" |
| Principal: Admissions conversion | Giant "—" as the conversion rate and "—" in every funnel row when there were no enquiries | Fixed: "No enquiries yet", empty rates hidden, empty message suggests widening the dates or filters |
| Admissions: Enquiry activity | "Average first response today —"; cells had no context lines | Fixed: "None yet" with "No first responses logged today"; every cell has a note |
| Admissions: Seat matrix | "Available —" when capacity is not set | Fixed: "Set capacity to track" |
| Admissions: Appointments, appointment form | Raw time-zone id "Asia/Kolkata" | Fixed: "India Standard Time" (new `src/lib/time-zone-name.ts`) |
| Exams datesheets, medical camps, school calendar | Raw "Asia/Kolkata" | Fixed: everyday zone name |
| Finance, library, transport, exams summary strips | ISO dates in notes ("Receipts recorded 2026-12-05") | Fixed: "5 Dec 2026" |
| Assigned work | "Due 2026-12-12" and "Due " when no date | Fixed: readable date, hidden when missing |
| Facilities: Stores movement history | ISO date per movement; "· Name" when the note was empty | Fixed: readable date, "Recorded by Name" |
| Store purchases history | Browser-locale `toLocaleString()` timestamps | Fixed: en-IN medium date and time |
| Principal, communications, department staff summary | "Assigned classes 0 · Not assigned" for non-teaching roles; description was just the role name | Fixed: classes cell only when classes exist; open and overdue task cells link to the work list; plain-language description |
| Safeguarding lead | No page title at all; "Escalations assigned to you." / "No escalations to show." | Fixed: page header; description and empty state explain what arrives and from whom |
| My leave | Balances as loose lines "0 available · 0 used · 0 pending" with no unit | Fixed: hairline strip per leave type, "N days left", then entitlement detail |
| Visitor log | "Host Principal office", bare "GP-000001" chip, no description | Fixed: "Visiting Principal office", "Pass GP-000001", one-line description |
| Approvals inbox, report cards, certificates, student register | No description line | Fixed: one sentence each, per audience |
| Empty states: approvals, certificates (office, principal, finance, library), report cards (exams, principal), mail register, store purchases (per view), payroll, stores, exam datesheets, counselling (5 views), safeguarding | "No … in this view." style lines with no next step | Fixed: says what is missing and what to do next |
| IT, hostel, alumni, uniform store summary strips | Cells with no context line (or `note: ''`) | Fixed: every cell has a note |
| IT: Failed backups | Note "Latest run failed" read as a status even at 0 | Fixed: "Jobs whose latest run failed" |
| Canteen, hostel, medical camps, lab requests | "Sat, 5 Dec, 2026" (stray comma) | Fixed: "Saturday, 5 Dec 2026" |
| Mess attendance | "Today Sat, 5 Dec, 2026" floating right of the heading | Fixed: "Today · Saturday, 5 Dec 2026" under the heading |
| Hostel: rooms, leave, incidents | No description lines | Fixed |
| Substitutions filter | "All shown periods" | Fixed: "All periods" |
| Transport search | Placeholder "Registration" | Fixed: "Registration number" |

## Typography and casing

| Screen | Bug | Fix |
| --- | --- | --- |
| Canteen daily menu | Meal names in ALL CAPS ("BREAKFAST") | Fixed: sentence-case 14px labels |
| Performing arts rehearsal days | ALL-CAPS day labels | Fixed |
| Role preview dialogs | Eyebrow "ACADEMYOS · ILLUSTRATIVE DATA" | Fixed: "AcademyOS · Illustrative data" |
| Hostel, IT, uniform store, performing arts | Title Case headings ("Hostel and Boarding", "IT and Systems", "Uniform and Book Store", "Performing Arts assets") | Fixed: sentence case |

## Contrast and dark mode

| Screen | Bug | Fix |
| --- | --- | --- |
| Counsellor: view list | Group labels at 3.6:1 (tertiary ink, 11px); "Safeguarding and care" label in danger red although it is not an alert | Fixed: muted ink (AA), no red |
| Dark mode: text buttons and lilac badges on panels (front office Refresh, gate pass, library Edit title) | `#7d7aff` on the raised panel surface measured 4.2:1 | Fixed (scoped): `#9a98ff` inside department panels. Proposed shared fix below |
| No light boxes found in dark mode on any department page after the assigned-work pill fix | | |

## Proposed shared-file changes (not made; owned by other agents)

1. `ui/macos-controls.css`: exclude `.school-calendar-grid` from `html .workspace-ui .app-content table tbody tr:nth-child(even)` striping (the calendar is a grid, not a data table). Scoped override lives in `department.css`.
2. `ui/application-shell.css`: add a dark-mode accent *text* token (about `#9a98ff`) for `.text-button` and accent-tinted labels on raised surfaces; `#7d7aff` passes on the canvas but not on panels.
3. `ui.tsx` `Modal`: the default eyebrow is `'ACADEMYOS WORKSPACE'`; hidden inside workspaces today but visible elsewhere. Default should be sentence case.
4. `ui/workspace-patterns.css`: the phone 40px target and 16px field rules in `department.css` would serve every workspace if moved into the shared `@media (max-width: 767.98px)` block.
5. `department-workspace.css` (owner area): `.dw-table th` is uppercase with letter spacing.
6. QA helper `scripts/qa/live-session.mjs` `signIn`: waits forever on `/dashboard` when an account belongs to more than one workspace (the perf seed added "Perf Scratch School" to several QA accounts). It should pick the QA Test School option on the chooser.
