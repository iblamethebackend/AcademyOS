# Teacher workspace UI

The interactive preview starts at `/teacher`. It shares AcademyOS branding and motion foundations, with a dedicated teacher shell and separate browser-local state. It works alongside the owner workspace without reading owner configuration or calling school APIs.

## Sources

- [Requirements CSV](../../AcademyOS-Requirements.csv), particularly IAM, ACA, TIM, ATT, LMS, EXM, COM and HRM requirements.
- [School SaaS blueprint](../../AcademyOS-School-SaaS-Blueprint.pdf): teacher scope on pages 4–5/63, design foundations on page 45, screen concepts S06–S09/S13/S16 on pages 51–54/58/61, recovery states on page 69.

## Implemented preview

| Route | Teacher workflow | Requirements / blueprint |
| --- | --- | --- |
| `/teacher` | Teaching day, assigned classes, attendance shortcut, personal tasks | ACA-05, TIM-04; S16 |
| `/teacher/classes` | Assigned class cards, searchable rosters, basic learner details and essential care alert | SIS-01/03, HLT-03; S04/05 |
| `/teacher/timetable` | Weekly schedule, mobile day list, print and single-session cover response | TIM-04/05/06; S07 |
| `/teacher/attendance` | Class/date/period registers, six statuses, notes, local drafts, review, preview finalization, correction request | ATT-01–04; S06/S16 |
| `/teacher/lessons` | Create/edit plans, objectives, activities, downloadable notes, taught status and plan coverage | LMS-01/05/06; S08 |
| `/teacher/assignments` | Draft/edit, explicit preview publication, sample submissions, private feedback, rework, individual extensions, explicit preview release and closing | LMS-02–04; S08 |
| `/teacher/assessments` | Assigned-subject marks, zero/missing/absent/exempt distinction, validation, submission review, lock and correction request | EXM-01/03/04; S09 |
| `/teacher/inbox` | Sample conversations/notices/meetings, preview replies, audience review, message drafts | COM-01/03/05/06; S13 |
| `/teacher/work` | Personal task checklist, sample leave balances, pending requests, confirmed cancellation | HRM-02; S12 |

Navigation uses the same `WorkspaceSectionNavigation` component and workspace frame styles as the director dashboard: a full-width header, inset sidebar and independently scrolling content. On smaller screens the sidebar becomes the same expandable section menu used by the control panel. All teacher views remain accessible. Search supports Ctrl/Cmd+K and Escape. Unknown teacher routes show the standard not-found screen; class query parameters are limited to sample assignments.

The product theme retains the director dashboard's green palette, rounded surfaces and navigation states, with consistent record/form controls across all nine screens. The overview prioritizes attendance, dated lesson preparation, review counts and tasks. Lesson readiness only counts non-draft plans for the displayed teaching date. Mobile layouts retain touch-sized controls; dialogs keep their heading and actions available while scrolling. Transitions respect reduced-motion preferences. Workspace search matches class name, subject and room.

## Data and behavior

`src/lib/teacher/model.ts` contains typed synthetic classes, learners and workflow states. `teacher-context.tsx` persists under `academyos.teacher-preview.v1`. Owner workspace/authentication keys are never read or changed. Failed device saves remain visible and preserve tab state.

Attendance begins with unmarked entries. Marking remaining learners present preserves exceptions. Offline entries stay device drafts; finalization is blocked. Finalized registers stay locked and correction requests do not reopen them. There is no server synchronization or guardian alert delivery.

Assessment marks retain literal zero and distinguish missing, absent and exempt. Invalid/missing marks block submission. Submitted preview marks lock; approval/publication are separate future services. Assignment feedback stays private until explicit preview release. Individual extensions leave the class deadline unchanged.

Resource downloads generate actual text files; sample student submissions contain synthetic text. Upload/scanning/versioning, scheduled assignment publication and attachment access are not implemented in this iteration.

## Live integration remaining

This UI preview is not teacher authentication or authorization. Do not connect owner data through a role toggle. Real teacher access needs school-managed invitations, separate staff memberships, effective-dated teaching assignments and server-side tenant/row/field scope checks (IAM-02/03/05/06, ACA-05).

Live services must add enrolment-scoped registers, expected versions, approved-device offline expiry, conflict resolution, audited corrections, private files, submission versions, moderation and published result snapshots. Messaging needs verified guardian relationships, consent/preferences, audience snapshots and an outbox with accurate delivery states. Leave requires real balances, approvals and cover reconciliation. None of these backend properties are claimed by the preview.

Advanced quizzes/question banks, auto-marking, virtual classrooms/recordings, the scheduling solver and payroll remain P1. Teachers have no administration/finance controls, unrestricted clinical notes or final-results publication action.

## Checks

Run `npm run check`, `node scripts/teacher-model-review.cjs` and a production build. Set `PLAYWRIGHT_MODULE` when Playwright is installed elsewhere, then run `node scripts/teacher-ui-review.mjs`. `BASE_URL` defaults to `http://127.0.0.1:3000`. Browser checks block API/external requests, use fictional state and verify owner storage stays untouched. Reports/screenshots go to ignored `test-results/`.
