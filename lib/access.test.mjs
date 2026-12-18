// Tests for lib/access.ts (who may use the dashboard). Run: npm test (in client/).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canOpenPage, can, PERMISSIONS, rawRole, roleFrom, ROLES } from './access.ts';

test('the six allowed roles are accepted from Clerk public metadata', () => {
  for (const role of ['RESEARCH_TEAM', 'ADMIN', 'SUPER_ADMIN', 'PLACEMENT_STAFF', 'STUDENT_MANAGEMENT', 'PRE_PLACEMENT_STAFF']) {
    assert.equal(roleFrom({ role }), role);
  }
  assert.deepEqual([...ROLES].sort(), ['ADMIN', 'PLACEMENT_STAFF', 'PRE_PLACEMENT_STAFF', 'RESEARCH_TEAM', 'STUDENT_MANAGEMENT', 'SUPER_ADMIN']);
});

test('pre-placement staff: the other spellings mean the same role, a near miss does not', () => {
  for (const role of ['PREEPLACEMENT_STAFF', 'PREPLACEMENT_STAFF', 'Pre-placement staff', 'preplacement staff', ' PreePlacement Staff ']) {
    assert.equal(roleFrom({ role }), 'PRE_PLACEMENT_STAFF', role);
  }
  for (const role of ['PRE_PLACEMENT', 'PREPLACEMENT', 'PRE_PLACEMENT_STAFFS']) assert.equal(roleFrom({ role }), null, role);
});

test('case, spaces and hyphens are forgiven', () => {
  assert.equal(roleFrom({ role: 'research_team' }), 'RESEARCH_TEAM');
  assert.equal(roleFrom({ role: ' Research Team ' }), 'RESEARCH_TEAM');
  assert.equal(roleFrom({ role: 'placement-staff' }), 'PLACEMENT_STAFF');
  assert.equal(roleFrom({ role: 'super admin' }), 'SUPER_ADMIN');
  assert.equal(roleFrom({ role: 'Student Management' }), 'STUDENT_MANAGEMENT');
});

test('anything else means no access', () => {
  for (const metadata of [undefined, null, {}, { role: '' }, { role: 'STUDENT' }, { role: 'ADMINS' }, { role: 'ADMIN_X' },
    { role: ['ADMIN'] }, { role: { name: 'ADMIN' } }, { role: 1 }, { roles: ['ADMIN'] }, 'ADMIN', ['ADMIN']]) {
    assert.equal(roleFrom(metadata), null, JSON.stringify(metadata));
  }
});

test('the role as typed is kept for the "No access" message', () => {
  assert.equal(rawRole({ role: '  STUDENT ' }), 'STUDENT');
  assert.equal(rawRole({}), '');
});

test('permissions follow the role; no role, no permissions', () => {
  for (const role of ROLES) {
    assert.ok(can(role, 'view'), role);
    assert.equal(can(role, 'edit-hr-details'), PERMISSIONS[role].includes('edit-hr-details'), role);
  }
  assert.equal(can(null, 'view'), false);
  assert.equal(can(null, 'edit-hr-details'), false);
});

test('Hot Feed is available to every recognized role except Research Team', () => {
  for (const role of [...ROLES, null]) {
    const allowed = role !== null && role !== 'RESEARCH_TEAM';
    assert.equal(can(role, 'hot-feed'), allowed);
    for (const path of ['/hot-feed', '/hot-feed/']) assert.equal(canOpenPage(role, path), allowed, String(role));
  }
});

test('only permitted dashboard pages open, including direct links', () => {
  const pages = ['/', '/dashboard', '/performance', '/course/data-science', '/added-jobs', '/activity', '/partners', '/review', '/assign', '/cv-shared', '/interviews', '/incoming-calls', '/servicenow', '/sre', '/performance/other'];
  for (const role of [...ROLES, null]) {
    const count = !role ? 0 : ['ADMIN', 'SUPER_ADMIN'].includes(role) ? pages.length : role === 'RESEARCH_TEAM' ? 3 : role === 'PLACEMENT_STAFF' ? 2 : 1;
    assert.deepEqual(pages.filter((page) => canOpenPage(role, page)), pages.slice(0, count), String(role));
  }
  assert.ok(canOpenPage('RESEARCH_TEAM', '/performance/'));
});

test("the LMS's interview entry: the roles its placement page lets in (Super admin, Admin, Placement and Pre-placement staff)", () => {
  assert.deepEqual(ROLES.filter((role) => can(role, 'manage-interviews')), ['SUPER_ADMIN', 'ADMIN', 'PLACEMENT_STAFF', 'PRE_PLACEMENT_STAFF']);
});
