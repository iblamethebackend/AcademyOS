# Department workspaces

Every school department has an owner workspace at /workspace/departments/<id>. Department cards, sidebar entries and workspace search open it. Routes are resolved from the current school configuration; this does not create a new source file per school department. Existing owner access controls and PostgreSQL row-level security continue to apply.

## Included tools

| Department template | Work areas |
| --- | --- |
| Mathematics | Curriculum map; Practice & enrichment; Assessment reviews |
| Science | Practical planner; Lab readiness; Science projects |
| Languages | Reading programmes; Speaking & listening; Writing moderation |
| Performing Arts | Productions; Rehearsal schedule; Costumes & equipment |
| Sports & Physical Education | Fixtures & events; Training plans; Equipment checks |
| Counselling | Wellbeing programmes; Counsellor availability; Referral procedures |
| Learning Support | Accessible resources; Staff enablement; Accessibility reviews |
| Administration | Service requests; Maintenance planner; Operating procedures |
| School leader | School priorities; Decision register; School reviews |
| Teacher | Teaching plans; Peer observations; Shared resources |
| Admissions | Intake planning; Open days & visits; Application readiness |
| Student office | Record audits; Certificate requests; Family services |
| Academics | Curriculum coordination; Timetable requests; Term reviews |
| Examinations | Exam cycles; Paper moderation; Report readiness |
| Finance | Budget proposals; Purchase reviews; Reconciliation checklist |
| HR | Recruitment plans; Staff onboarding; Payroll readiness |
| Communications | Notice planner; Campaign calendar; Editorial reviews |
| Transport | Route planning; Vehicle readiness; Journey issues |
| Library | Acquisition requests; Reading events; Circulation follow-ups |
| Inventory | Stock checks; Replenishment; Asset servicing |
| Health & wellbeing | Clinic readiness; Health programmes; Care protocols |
| Front office | Appointments; Visitor readiness; Office requests |
| Hostel & meals | Residential readiness; Meal planning; Dining checks |
| School IT | Support tickets; Device readiness; System changes |
| Custom department | Projects; Requests; Resources |

## Data and behaviour

- Records support create, edit, status changes, assigned teammates, due dates, notes, search, filtering and confirmed deletion. Counts and deadlines derive from saved school records; no sample operational data is inserted.
- School configuration stores departmentRecords alongside departments. The existing revision-checked workspace API persists updates to Supabase; local preview uses browser storage. No database migration is required. Records are validated on the server by validDepartmentConfiguration.
- There are 24 suggested department templates plus a custom template. Each has its own three modules, fields and workflows. Finance adds budget totals; shared owner workspace navigation and cards retain the director dashboard theme.
- Workspace type is saved independently of the display name, so renaming keeps the tools and records. Changing type is blocked while a department has records. Custom departments can select any template.
- Removing a department removes its workspace records and unassigns its teammates; confirmation explains this and requires typing or pasting the exact department name before deletion is enabled. Historical record owner IDs are retained when someone changes departments or is revoked.
- Finance amounts are INR planning amounts, stored as integer minor-unit strings. They are not posted fees, invoices, payments, bank reconciliation transactions or payroll entries.
- Counselling, health and HR workspaces provide operational planning rather than confidential clinical, safeguarding, candidate or salary records. Other specialist record modules are coordination tools, not integrations with payment, vehicle tracking or messaging providers.
- This implementation grants department-page access to the school owner through the existing director workspace. Separate staff-role department access is not introduced here.

## Verification

Run npm run check and npm run build. Run node scripts/department-workspaces-review.cjs for template coverage and persistence validation. For browser checks, build an isolated preview with NEXT_PUBLIC_SUPABASE_ENABLED=false and ACADEMYOS_ISOLATED_PREVIEW=1, serve it at localhost:3002, then run node scripts/department-workspaces-ui-review.cjs. Browser fixtures exist only inside the test browser and do not create real users or cloud records.
