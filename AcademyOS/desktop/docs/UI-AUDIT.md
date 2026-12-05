# UI audit: owner, teacher, director, family, account entry and public site

Pass date: 2026-12-05. Production build (`ACADEMYOS_DIST_DIR=.next/qa-ui1`, port 3014), QA accounts owner, director, teacher, parent, student.
Viewports: 375, 768, 1024, 1440, 1920, light and dark. Method: screenshots of every route reviewed by eye, plus a heuristic probe (overflow, clipped text, ALL-CAPS, bare dashes, raw ids, AA contrast, untitled truncation, phone touch targets and input font size, dark-mode white boxes, broken images).

Out of scope here: `/staff` department dashboards, `/platform/preview/*` and `/admin/**` (other passes).

## Fixed

| Screen | Viewport / theme | Bug | Fix |
|---|---|---|---|
| Director, every page | all | Globals `main {}` (padding 35px 40px, `margin: auto`) applied to the director window's `<main>`: every page shrink-wrapped to its content and centred, with a width that jumped as data loaded; phones lost 32px of width each side | `.workspace-navigation-shell .wn-main` resets margin, padding and max-width (`ui/workspace-navigation-shell.css`); content max width aligned to the app's 1320px |
| Director, Today / Classes today / Attendance / Teacher activity | all | Campus pop-up chevron drew over "All campuses" | Chevron gutter restored (`director.css`) |
| Director, every page | all | Page titles 32px (app scale is 26 / 23px); most pages had no line saying what they are for | Title on the app scale; one-sentence description per page (`director/[section]/page.tsx`) |
| Director, Today | all | Title read "Director Today" (title case, redundant) | "Today" |
| Director, sidebar | all | "Facilities & Stores", "Medical Room" (title case) | Sentence case |
| Director, Today | 768 | Four-cell summary strip broke 3 + 1 with an orphan cell | Four-cell strips are 2 × 2 below 1100px, one row above |
| Director, Classes today | dark | Selected period filter 3.8:1 | Selected label uses the text colour |
| Director, search | all | ⌘K hint 3.6:1 | Muted ink |
| Director, Marks windows | all | Bare "No marks windows scheduled." line | `AppEmpty` with the next step |
| Teacher, Timetable / Attendance / My day | all | Week picker, date range and empty state sat flush against the card edge (`.tr-panel { padding: 0 }` beat the panel's own padding) | Inner gutter restored (`teacher.css`) |
| Teacher, Class teacher desk | all | Certificate requests card had no padding at all | Padding and 17px heading restored |
| Teacher, Care alerts / Maintenance / Class teacher desk | all | Pop-up chevron overlapped "All assigned classes", "All assigned campuses", "Pending" | Shared field rule (0,4,2) beat the select chevron rule (0,3,2); chevron gutter restored for every app shell (`ui/workspace-motion.css`) |
| Teacher, every page except My day | all | Subtitle "QA Test School · Not assigned" (raw department fallback) | One plain sentence per page saying what it is for |
| Teacher, My classes | all | Roster rows showed the student's name as a small muted label and "QA-001 · Grade 6" in bold | Name leads, "Admission no. … · Grade" follows, grouped list; class list before the participation card |
| Teacher, My classes / My day | all | Student count and "0 open" in green success pills | Neutral pill; open work amber only when there is any |
| Teacher, sidebar | all | "My Class" (title case) beside "My classes" | "Class teacher desk" |
| Teacher, Attendance | all | Hand-rolled "Loading attendance…" line | `AppLoading` |
| Teacher, Class teacher desk / Parent messages | all | Leave, messages and meetings panels used 24px padding, 14px corners and 18px headings next to 16px / 12px / 17px panels | Normalised inside the teacher window |
| Parent messages (teacher + family) | all | Search field had no placeholder; label weight leaked into the input; "Start a conversation" looked like a timestamp | Placeholder, regular weight, accent "No messages yet · Start a conversation", "Last message …" |
| Parent–teacher meetings (teacher + family) | all | "No upcoming slots." with no guidance | `AppEmpty` that says who opens slots and what happens next |
| Owner, Summary | all | Page titled "Setup and access" while the toolbar said "Summary" | "School overview" with a clear description |
| Owner, Summary | 375, 1024 | "Review assignments" and "Manage" wrapped under their headings, indented by the link's padding | Section actions stay on the heading row |
| Owner, Administration | all | Campuses / Departments / Pending invitations numbers with no context, not clickable | Notes ("Main campus", "None yet · create your first team", "Every invitation has been answered"), links, amber when invitations are pending |
| Owner, Administration / Summary | all | Empty "Recent setup changes" was a bare line | `AppEmpty` explaining what will be listed |
| Owner, Workspace settings | all | A live school showed demo-only controls: "Pause demo", "Retention hold · Demo", "Reset demo", "fictional people records", "local browser preview" | Live workspaces get export plus a "Pausing or closing" card that routes to support; the demo flow is unchanged in preview |
| Owner, Workspace settings | all | Description "lifecycle of your local workspace" | Describes what the page holds |
| Owner, School profile | all | "WORKSPACE PREVIEW", "YOUR SCHOOL ADMIN" ALL-CAPS 10px tracked eyebrows; a meaningless green "School profile" pill; owner role shown as "Setup and access" | Sentence-case eyebrows; pill only while editing; "Full access to setup, people and settings" |
| Owner, Appearance | all | "LIVE PREVIEW", "FEE RECEIPT · SAMPLE" etc. in caps; logo hint ran straight into the monogram label; monogram hint "for this UI preview" | Sentence case; 18px gap; hint says where the monogram appears |
| Owner, sidebar | 768 | "School appearance & settings" clipped with no tooltip, and confusable with "Workspace settings" | Renamed "Appearance & portals" (page, setup step and references) |
| Owner, every page | all | Tabular figures on all running text widened hyphens ("qa - test - school", "teacher - 2@") | Tabular figures only on numeric cells |
| Owner, Academic year | all | Year-name field 32px / 7px corners next to 44px / 12px date fields | Matches the date controls (16px text on phones) |
| Owner, Academic year | ≥1024 | Unlabelled dots on the year line | Caption: "Dots mark school holidays across the year." |
| Owner, People | 375 | Team / invitations / students switch 28px tall | 40px on phones |
| Owner, Summary | 375 | Summary / Administration tabs 28px tall | 40px on phones |
| Owner, People | 768 | Stacked roster cards centred the "Role" label between the role and "Manage roles" | Labels align to the first line |
| All app shells | 768–1179 | Toolbar squeezed the page title to "Sum…" and search to "S…" | Workspace label and shortcut hint hidden below 1180px |
| All app shells | 768–1099 | Four-cell summary strips orphaned their last cell | 2 × 2 grid |
| Family, Home | all | "Attendance this month —" and "Academic year —" with no explanation | "Not yet" with "No registers finalized this month"; when recorded, "x of y school days present" |
| Family, Home | all | "Parent Home", "Student Today" (title case) | "Parent home", "My school day" |
| Family, sidebar / panels | all | "Medical Room", "Hostel and Boarding" | Sentence case |
| Family, Permission slips / Transport / Hostel / Library | all | Hand-rolled "Loading …" text lines next to spinner states | `AppLoading` |
| Family, Library | all | View switch flush under the heading | Spacing |
| Invitation accept (no link) | all | Two sign-in calls to action ("Back to sign in" and "Already joined? Sign in") | Secondary link offers "Enter your code" instead |
| 404 / error | all | "Or head somewhere useful" label misaligned with the list text | Aligned |
| Public site | light | Faint text (footnotes, counts, copyright) 3.3:1 | `--mh-faint` darkened to #6e6e73 (≈4.8:1) |

## Checked and clean

- No horizontal overflow on any covered route at 375–1920 (doc and content pane), light and dark.
- No dark-mode white boxes except intentional paper document previews (receipt / report card on Appearance).
- 404, error, login, signup, join, register school, reset password, invitation, book a demo: layout, focus and contrast OK at 375 / 768 / 1440 in both themes.
- `scripts/qa/site-check.mjs`: all public routes pass.

## Proposed shared-file changes (not edited here)

- `ui/macos-controls.css`: the `.app-content` field rule (`padding: 5px 10px`, specificity 0,4,2) outranks the select chevron rule (0,3,2). Raise the chevron rule's specificity or use `padding-block` / `padding-inline-start` in the field rule; then the override in `ui/workspace-motion.css` can go.
- `ui/workspace-patterns.css`: make four-cell `SummaryStrip`s 2 × 2 below ~1100px (now patched in `ui/workspace-motion.css` and `director.css`).
- `ui/application-shell.css`: toolbar subtitle and search placeholder (≈4.1:1 on the toolbar) should use `--app-muted` at full strength; the phone search icon is 14px beside 18px toolbar icons; the sidebar toggle is 28px tall on phones.
- `globals.css`: the legacy `main {}` rule (padding, max-width, `margin: auto`) leaks into every app `<main>`; scope it to the legacy setup screens.
- `ui/workspace-navigation-shell.tsx` shows `⌘K` on Windows while other shells show `Ctrl / ⌘ K`.

## Left as is

- Seeded QA data that reads oddly ("Summary Seed: Wings of Fire", duplicate counselling referrals, the parent account linked to "Perf Scratch School") is data, not UI.
- Explained dashes on Director Today / Teacher activity ("A dash means there are no records for that activity today") and medical summary placeholders while profiles load.
- `staff-hr.tsx` (My leave) and `science-labs.tsx` are being edited by the department-dashboard pass; their spacing inside the teacher window was not changed.
