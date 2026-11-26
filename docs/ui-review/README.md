# Director workspace UI review

Screenshots use the same synthetic school, campus, timetable, and attendance records before and after the change. The old Classes and Attendance captures show the relevant section of the former single-page workspace.

| Screen | Before 1440×900 | After 1440×900 | Before 390×844 | After 390×844 |
| --- | --- | --- | --- | --- |
| Today | [Before](before-today-1440.png) | [After](after-today-1440.png) | [Before](before-today-390.png) | [After](after-today-390.png) |
| Classes today | [Before](before-classes-today-1440.png) | [After](after-classes-today-1440.png) | [Before](before-classes-today-390.png) | [After](after-classes-today-390.png) |
| Attendance by campus | [Before](before-attendance-by-campus-1440.png) | [After](after-attendance-by-campus-1440.png) | [Before](before-attendance-by-campus-390.png) | [After](after-attendance-by-campus-390.png) |
| Empty timetable | [Before](before-empty-timetable-1440.png) | [After](after-empty-timetable-1440.png) | [Before](before-empty-timetable-390.png) | [After](after-empty-timetable-390.png) |

## Navigation

| Group | Page | Route | Legacy fragment on `/director` |
| --- | --- | --- | --- |
| | Today | `/director` | `#staff-overview` |
| Academics | Classes today | `/director/classes-today` | `#director-live` |
| Academics | Attendance by campus | `/director/attendance-by-campus` | `#director-attendance` |
| Academics | Marks windows | `/director/marks-windows` | `#marks-windows` |
| Academics | Report cards | `/director/report-cards` | `#director-report-cards` |
| Teachers | Teacher activity | `/director/teacher-activity` | `#director-teacher-activity` |
| Teachers | Teachers & assigned work | `/director/assigned-work` | `#director-work` |
| Teachers | Substitutions | `/director/substitutions` | `#period-substitutions` |
| Students and families | Family notices | `/director/family-notices` | `#director-family-notices` |
| Students and families | Certificates | `/director/certificates` | `#director-certificates` |
| Operations | Admissions pipeline | `/director/admissions-pipeline` | `#director-admissions` |
| Operations | Fee collection | `/director/fee-collection` | `#director-fees` |
| | Approvals inbox | `/director/approvals-inbox` | `#approvals-inbox` |

The browser forwards old fragment links after loading the workspace. The route handler redirects recognized legacy path aliases, including `/director/today` and `/director/attendance-today`.

## Scope

The existing timetable response covers one school day. The empty state says “No timetable published for today” and gives School Admins a link to the timetable. Directors see guidance to contact School Admin. The existing Director endpoints provide totals for admissions, fees, certificates, and report cards, so those pages present the available totals.
