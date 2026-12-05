// Stable record ids shared by seed-rival-tenant.mjs and scripts/qa/tenant-isolation-check.mjs.
// Each tenant gets one record per tested module with a predictable id, so the isolation check can aim at
// another school's records without reading tables that service_role is not allowed to read.
import {createHash} from 'node:crypto';

export function stableId(label) {
  const hex = createHash('sha256').update('academyos:tenant-isolation:' + label).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export const tenants = {
  qa: {slug: 'qa-test-school', name: 'QA Test School', domain: 'qa.academyos.test', prefix: 'qa', campus: 'qa-main', classId: 'qa-6a',
    students: ['qa-s1', 'qa-s2', 'qa-s3'], studentNames: ['Aarav Mehta', 'Anika Patel', 'Kabir Shah'], guardianStudent: 'qa-s1'},
  rival: {slug: 'qa-rival-school', name: 'QA Rival School', domain: 'rival.academyos.test', prefix: 'rv', campus: 'rv-main', classId: 'rv-6a',
    students: ['rv-s1', 'rv-s2', 'rv-s3'], studentNames: ['Tara Fernandes', 'Ishaan Kohli', 'Zoya Mirza'], guardianStudent: 'rv-s1'},
};

export function targetIds(tenant) {
  const id = label => stableId(`${tenant.prefix}-${label}`);
  return {
    feeCharge: id('fee-charge'), admission: id('admission'), book: id('library-book'), copy: id('library-copy'),
    medicalVisit: id('medical-visit'), referral: id('counselling-referral'), session: id('counselling-session'),
  };
}
