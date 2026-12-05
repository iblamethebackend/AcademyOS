// Generates bench calls for read RPCs from their signatures. Usage: node scripts/perf/gen-calls.mjs sigs.json > calls-all.txt
import {readFileSync} from 'node:fs';
const sigs = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const memberFor = name => {
  const rules = [[/hr_|_hr$|payslip|payroll/, 'qa-hr'], [/medical|medicine|care_alert|camp|vaccination|health|emergency/, 'qa-medical'],
    [/safeguarding/, 'qa-safeguarding'], [/counselling|wellbeing|career|referral/, 'qa-counsellor'], [/hostel/, 'qa-hostel'], [/transport/, 'qa-transport'],
    [/sports|fitness|house_points/, 'qa-sports'], [/arts|rehearsal/, 'qa-arts'], [/facilit|stores|store_stock|purchase|safety/, 'qa-facilities'],
    [/it_|password/, 'qa-it'], [/computer_lab|labs/, 'qa-labs'], [/library/, 'qa-library'], [/alumni/, 'qa-alumni'], [/canteen/, 'qa-canteen'],
    [/uniform/, 'qa-store'], [/admission|student_register|identifier|id_card|sibling|access_consent/, 'qa-admissions'],
    [/front_office|visitor|pickup|office/, 'qa-front-office'], [/exam|marks|datesheet|report/, 'qa-exams'], [/fee/, 'qa-finance'],
    [/teacher|lesson|syllabus|class_|parent|ptm|leave|certificate|attendance/, 'qa-teacher'], [/notice|approval|director|calendar_permission/, 'qa-director'],
    [/custom_department|department_asset/, 'qa-department']];
  for (const [re, m] of rules) if (re.test(name)) return m;
  return 'qa-principal';
};
const roleOf = {'qa-hr': 'HR', 'qa-medical': 'Medical Room', 'qa-director': 'Director', 'qa-principal': 'Principal', 'qa-teacher': 'Teacher', 'qa-counsellor': 'Counsellor'};
for (const {proname, args, enums} of sigs) {
  const family = args.some(a => a.n === 'p_link');
  const member = memberFor(proname.replace('academyos_', ''));
  const vals = args.map(({n, t}) => {
    const e = enums?.[n]; const first = e ? e.split(',')[0].trim() : null;
    if (n === 'p_workspace') return ':W';
    if (/^p_(setup_)?revision$/.test(n)) return ':REV';
    if (n === 'p_link') return ':LINK';
    if ((n === 'p_actor' || n === 'p_user') && family) return ':PUSER';
    if (n === 'p_actor' || n === 'p_user') return `@${member}`;
    if (n === 'p_email') return family ? ':PEMAIL' : 'null';
    if (n === 'p_member') return `'${member}'`;
    if (n === 'p_role') return `'${roleOf[member] || 'Principal'}'`;
    if (n === 'p_timezone') return `'Asia/Kolkata'`;
    if (first && t === 'text') return first;
    if (/^p_(page|offset)$/.test(n)) return '0';
    if (/^p_(query|search|term)$/.test(n)) return `''`;
    if (t === 'date') return /month|start/.test(n) ? `date_trunc('month',current_date)::date` : 'current_date';
    if (t === 'boolean') return 'false';
    if (t === 'integer') return '0';
    return `null::${t}`;
  });
  console.log(`${proname.replace('academyos_', '')}\tpublic.${proname}(${vals.join(',')})`);
}
