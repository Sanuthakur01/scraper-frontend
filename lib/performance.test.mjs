// Tests for lib/performance.ts (the performance report's drill-down). Run: npm test (in client/).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  withEmailAssignments,
  allIds,
  applyFollowUp,
  buildTree,
  companyOf,
  contactsText,
  countsOf,
  cvEverShared,
  cvSharedOf,
  followUpBody,
  formatPoints,
  hasStudent,
  initials,
  needsRemark,
  numberKey,
  numberRows,
  outcomeKey,
  performanceCsv,
  placesText,
  pointsOf,
  remarkHistory,
  remarkName,
  remarksText,
  searchRatioOf,
  standings,
  targetsOf,
  teamCvShared,
} from './performance.ts';

const fu = (student, status = '', note = '') => ({ student, status, note, updatedAt: null, updatedBy: null });

const job = (id, course, company, title = `Job ${id}`) => ({ id, set: 'filtered', title, company, course });
const row = (n, email, name, field, j, at = `2026-10-21T10:${String(60 - n).padStart(2, '0')}:00Z`) => ({
  record: `r${n}`,
  at,
  actor: { email, name, role: 'PLACEMENT_STAFF' },
  job: j,
  field,
  value: field === 'phone' ? `93456 700${n}` : `hr${n}@x.in`,
});
const acme1 = job('a1', 'data-analyst', 'Acme Analytics');
const acme2 = job('a2', 'data-analyst', 'acme analytics ', 'Second Acme job');
const zeta = job('z1', 'data-science', 'Zeta');
const rows = [
  row(1, 'riya@ijf.in', 'Riya Sharma', 'phone', acme1),
  row(2, 'riya@ijf.in', 'Riya Sharma', 'email', acme1),
  row(3, 'riya@ijf.in', 'Riya Sharma', 'phone', acme2),
  row(4, 'RIYA@ijf.in', '', 'phone', zeta),
  row(5, 'aman@ijf.in', 'Aman', 'email', zeta),
];
const names = { 'data-analyst': 'Data Analyst', 'data-science': 'Data Science' };
// A CV shared in the period, as GET /performance sends it: on a number `finder` found (null: nobody on the team).
const cv = (n, finder, j, value, student = 'Kavya', at = `2026-10-21T11:${String(n).padStart(2, '0')}:00Z`) => ({
  at,
  by: { email: 'caller@ijf.in', name: 'Neha' },
  student,
  job: j,
  field: value.includes('@') ? 'email' : 'phone',
  value,
  key: value,
  finder: finder && { email: finder, name: '', role: 'RESEARCH_TEAM' },
  addedAt: '2026-10-20T09:00:00Z',
});

test('person → course → company → job, most first, with counts that add up at every level', () => {
  const tree = buildTree(rows, (id) => names[id]);
  assert.deepEqual(tree.map((p) => [p.label, p.phones, p.emails, p.total, p.jobs]), [
    ['Riya Sharma', 3, 1, 4, 3],
    ['Aman', 0, 1, 1, 1],
  ]);
  const riya = tree[0];
  assert.equal(riya.person.email, 'riya@ijf.in', 'one person whatever the letter case of the email');
  assert.deepEqual(riya.children.map((c) => [c.label, c.total]), [['Data Analyst', 3], ['Data Science', 1]]);
  const [company] = riya.children[0].children;
  assert.deepEqual([company.label, company.total, company.jobs], ['Acme Analytics', 3, 2], 'one company whatever its spacing or case');
  assert.deepEqual(company.children.map((j) => [j.label, j.total]), [['Job a1', 2], ['Second Acme job', 1]]);
  const [leafJob] = company.children;
  assert.deepEqual([leafJob.level, leafJob.children.length, leafJob.rows.map((r) => r.value)], ['job', 0, ['93456 7001', 'hr2@x.in']], 'the final grain: each number and email');
  for (const node of [riya, ...riya.children, company]) {
    assert.equal(node.children.reduce((n, c) => n + c.total, 0), node.total, `${node.label}: children add up`);
  }
});

test('ids are unique paths; Expand all opens every level', () => {
  const ids = allIds(buildTree(rows));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('p:riya@ijf.in/c:data-analyst/o:acme analytics/j:a1'));
  assert.equal(ids.length, 2 + 3 + 3 + 4, 'people + courses + companies + jobs');
});

test('the CSV has one line per number or email, and per CV shared, with who, where, when (IST) and the points', () => {
  const lines = performanceCsv(rows.slice(0, 2), (id) => names[id]).replace(/^﻿/, '').split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0].split(',').at(-1), 'Points');
  assert.equal(lines[1], '2026-10-21 16:29,Riya Sharma,riya@ijf.in,PLACEMENT_STAFF,Data Analyst,Acme Analytics,Job a1,Filtered,Phone,93456 7001,,,,1.5', 'no source recorded, not given to anyone, no remark yet; a phone number: 1.5');
  assert.match(lines[2], /,Email,hr2@x\.in,,,,1$/, 'an email: 1');
  assert.match(performanceCsv([{ ...rows[0], foundBy: 'Apollo' }]).split('\r\n')[1], /,93456 7001,Apollo,,,1\.5$/, 'where it was found');
  const followed = [{ ...rows[0], outcomes: [{ student: 'Kavya Rao', status: 'other', note: 'Call after 5 pm, ask for Anil', updatedAt: null, updatedBy: null }] }];
  assert.match(performanceCsv(followed).split('\r\n')[1], /,Kavya Rao,"Others: Call after 5 pm, ask for Anil",1\.5$/);
  const two = [{ ...rows[0], outcomes: [fu('Kavya Rao', 'dnp'), fu('Aman Gupta', 'cv-shared')] }];
  assert.match(performanceCsv(two).split('\r\n')[1], /,Kavya Rao; Aman Gupta,Kavya Rao: DNP; Aman Gupta: CV shared,1\.5$/, 'several students: each with their remark');
  // A CV shared: its own line, under whoever found the number, at the time it was shared (newest first).
  const withCv = performanceCsv(rows.slice(0, 1), (id) => names[id], teamCvShared([cv(5, 'riya@ijf.in', acme1, '93456 7001', 'Aman Gupta')])).replace(/^﻿/, '').split('\r\n');
  assert.equal(withCv[1], '2026-10-21 16:35,,riya@ijf.in,RESEARCH_TEAM,Data Analyst,Acme Analytics,Job a1,Filtered,CV shared,93456 7001,,Aman Gupta,CV shared,5');
  assert.match(withCv[2], /^2026-10-21 16:29,Riya Sharma/);
});

test('where they were found (Found by) at every level: most first, then A–Z; none recorded not listed', () => {
  const sourced = rows.map((r, i) => ({ ...r, foundBy: ['Apollo', 'LinkedIn', 'Apollo', ''][i] ?? 'SignalHire' }));
  const tree = buildTree(sourced);
  const all = countsOf(sourced);
  assert.deepEqual(all.sources[0], { source: 'Apollo', count: 2 });
  assert.equal(all.sources.reduce((n, s) => n + s.count, 0), sourced.filter((r) => r.foundBy).length, 'every recorded one, once');
  assert.ok(!all.sources.some((s) => s.source === ''), 'none recorded: not a source');
  for (const node of tree) assert.equal(node.sources.reduce((n, s) => n + s.count, 0), node.rows.filter((r) => r.foundBy).length, node.label);
  assert.deepEqual(countsOf([{ ...rows[0], foundBy: 'LinkedIn' }, { ...rows[1], foundBy: 'Apollo' }]).sources.map((s) => s.source), ['Apollo', 'LinkedIn'], 'a tie: A–Z');
  assert.deepEqual(countsOf(rows).sources, [], 'nothing recorded');
});

test('nothing added: an empty tree', () => {
  assert.deepEqual(buildTree([]), []);
});

test('follow-up counts at every level: given to a student, with a remark; the CVs shared on a number now', () => {
  const withOutcome = rows.map((r, i) => ({ ...r, key: r.value, outcomes: i < 2 ? [fu('Kavya', i === 0 ? 'dnp' : '')] : i === 2 ? [fu('', '')] : [] }));
  const [riya] = buildTree(withOutcome);
  assert.deepEqual([riya.total, riya.assigned, riya.remarked, riya.cvShared, riya.points], [4, 2, 1, 0, 5.5]);
  // The CVs shared on a number now (its students whose call ended in "CV shared": the All contacts list), apart
  // from the period's CVs shared, which the tree counts for the points (the points test).
  const shared = { ...rows[0], key: rows[0].value, outcomes: [fu('Kavya', 'cv-shared'), fu('Aman', 'cv-shared'), fu('Neha', 'dnp')] };
  assert.equal(cvSharedOf(shared), 2);
  assert.equal(buildTree([shared])[0].cvShared, 0, 'none shared in the period');
  assert.equal(outcomeKey(withOutcome[0]), 'a1|phone|93456 7001');
  assert.deepEqual([remarkName('wrong', 'phone'), remarkName('wrong', 'email'), remarkName('cv-shared', 'email')], ['Wrong number', 'Wrong email', 'CV shared']);
});

test('points: 1.5 a phone number, 1 an email, 5 a CV shared on a contact the person found, counted at every level', () => {
  assert.equal(pointsOf({ phones: 2, emails: 3, cvShared: 1 }), 11);
  assert.deepEqual([formatPoints(11), formatPoints(1.5), formatPoints(12.5), formatPoints(0), formatPoints(123456.5)], ['11', '1.5', '12.5', '0', '1,23,456.5']);
  // Riya: 3 phones + 1 email = 5.5, a CV shared on her Acme number (+5) and one on a Zeta number she found before
  // the period (+5: on a job none of her period's numbers are on) = 15.5. Aman: 1 email = 1. A CV shared on a number
  // nobody on the team found is nobody's.
  const zeta2 = job('z2', 'data-science', 'Zeta', 'Older Zeta job');
  const events = teamCvShared([cv(1, 'riya@ijf.in', acme1, '93456 7001'), cv(2, 'RIYA@ijf.in', zeta2, 'hr@zeta.in', 'Dev'), cv(3, null, acme1, '080-1111')]);
  assert.equal(events.length, 2, "the job post's number: nobody's points");
  const tree = buildTree(rows, (id) => names[id], events);
  assert.deepEqual(tree.map((p) => [p.label, p.total, p.cvShared, p.points]), [['Riya Sharma', 4, 2, 15.5], ['Aman', 1, 0, 1]]);
  const [riya] = tree;
  assert.deepEqual(riya.children.map((c) => [c.label, c.points]), [['Data Analyst', 9], ['Data Science', 6.5]], 'most points first');
  for (const node of [riya, ...riya.children, ...riya.children.flatMap((c) => c.children)]) {
    assert.equal(node.children.reduce((n, c) => n + c.points, 0), node.points, `${node.label}: the points add up`);
    assert.equal(node.children.reduce((n, c) => n + c.cvShared, 0), node.cvShared, `${node.label}: the CVs add up`);
  }
  const older = riya.children[1].children[0].children.find((j) => j.label === 'Older Zeta job');
  assert.deepEqual([older.total, older.cvShared, older.points, older.rows.length, older.events.length], [0, 1, 5, 0, 1], 'a job with only a CV shared');
  assert.deepEqual([countsOf(rows, events).points, countsOf(rows, events).cvShared, countsOf([]).points], [16.5, 2, 0]);
});

test('unique search ratio: the different companies a person found contacts at, and of those, the ones with a CV shared on one of them', () => {
  // Riya found contacts at Acme (two jobs, its name spelled two ways) and Zeta: 2 companies; a CV shared on her
  // Acme number: 1 of 2. Aman: Zeta, no CV: 0 of 1. The team: Acme and Zeta (Aman's Zeta is Riya's), 1 of 2.
  const withCv = rows.map((r, i) => ({ ...r, key: r.value, outcomes: i === 0 ? [fu('Kavya', 'cv-shared')] : [] }));
  const ratio = (n) => [n.companies, n.cvCompanies];
  const tree = buildTree(withCv, (id) => names[id]);
  assert.deepEqual(tree.map((p) => [p.label, ...ratio(p)]), [['Riya Sharma', 2, 1], ['Aman', 1, 0]]);
  assert.deepEqual(tree[0].children.map((c) => [c.label, ...ratio(c)]), [['Data Analyst', 1, 1], ['Data Science', 1, 0]], 'each course: its own companies');
  assert.deepEqual(ratio(tree[0].children[0].children[0]), [1, 1], "Acme's row: one company, with a CV shared");
  // One company's row however it is spelled (its key, as in the ratio), with a CV shared on it; a CV shared on a
  // number found before the period sits under the same company.
  const spelled = [
    { ...withCv[0], companyKey: 'acme', job: job('s1', 'data-analyst', 'Acme Pvt Ltd') },
    { ...withCv[2], companyKey: 'acme', job: job('s2', 'data-analyst', 'ACME Private Limited') },
  ];
  const before = teamCvShared([{ ...cv(4, 'riya@ijf.in', job('s0', 'data-analyst', 'Acme'), '93456 7009'), companyKey: 'acme' }]);
  const [acme] = buildTree(spelled, (id) => names[id], before)[0].children[0].children;
  assert.deepEqual([acme.label, acme.id, acme.children.length, ...ratio(acme), acme.cvShared], ['Acme Pvt Ltd', 'p:riya@ijf.in/c:data-analyst/o:acme', 3, 1, 1, 1]);
  assert.deepEqual(ratio(countsOf(withCv)), [2, 1], 'the team: each company once, whoever found it');
  assert.deepEqual(ratio(countsOf(rows)), [2, 0], 'no CV shared yet');
  assert.deepEqual(ratio(countsOf([])), [0, 0]);

  // The same company however it is spelled: the server's companyKey ("Acme Pvt Ltd" = "ACME Private Limited").
  const acmeLtd = { ...rows[0], companyKey: 'acme', job: job('x1', 'data-analyst', 'Acme Pvt Ltd') };
  const acmePrivate = { ...rows[1], companyKey: 'acme', job: job('x2', 'data-analyst', 'ACME Private Limited') };
  assert.deepEqual(searchRatioOf([acmeLtd, acmePrivate]), { companies: 1, cvCompanies: 0 });
  // Two numbers with a CV shared at one company: one company.
  const both = [acmeLtd, acmePrivate].map((r) => ({ ...r, outcomes: [fu('Kavya', 'cv-shared')] }));
  assert.deepEqual(searchRatioOf(both), { companies: 1, cvCompanies: 1 });

  // A job with no company name, or a hidden one: each job is a company of its own (two "Confidential" jobs may be
  // two companies), from the server's key or, without it, the name.
  const hidden = [
    { ...rows[0], companyKey: 'confidential', job: job('h1', 'data-analyst', 'Confidential') },
    { ...rows[1], companyKey: 'confidential', job: job('h2', 'data-analyst', 'Company Confidential') },
    { ...rows[2], companyKey: '', job: job('h3', 'data-analyst', '') },
    { ...rows[3], job: job('h4', 'data-analyst', ' Undisclosed Company ') },
    { ...rows[4], companyKey: 'confidential hires', job: job('h5', 'data-analyst', 'Confidential Hires') },
  ];
  assert.deepEqual(hidden.map(companyOf), ['job:h1', 'job:h2', 'job:h3', 'job:h4', 'confidential hires']);
  assert.equal(searchRatioOf(hidden).companies, 5);

  // A CV shared on a call stays shared after a later remark on it (as with the points); a remark cleared isn't one.
  const later = { ...rows[0], outcomes: [{ ...fu('Kavya', 'other', 'Interview on Monday'), history: [{ status: 'cv-shared', note: '', at: null, by: null }, { status: 'other', note: 'Interview on Monday', at: null, by: null }] }] };
  assert.equal(cvEverShared(later), true);
  assert.equal(cvEverShared({ ...rows[0], outcomes: [fu('Kavya', 'dnp'), fu('Aman', 'busy')] }), false);
  assert.equal(cvEverShared(rows[0]), false, 'no follow-ups');
  assert.equal(searchRatioOf([later]).cvCompanies, 1);

  // A CV shared in the period on a number found before it: its points (the CV shared column), but not a company
  // searched in the period, so not in the ratio.
  const events = teamCvShared([cv(2, 'riya@ijf.in', job('z2', 'data-science', 'Zeta', 'Older Zeta job'), 'hr@zeta.in')]);
  const [riya] = buildTree(rows, (id) => names[id], events);
  assert.deepEqual([riya.cvShared, ...ratio(riya)], [1, 2, 0]);
});

test('the daily leaderboard: the most points first; the same points share a place; a CV shared counts for whoever found the number', () => {
  const day = [
    ...rows, // Riya 3 phones + 1 email = 5.5, Aman 1 email = 1
    row(6, 'neha@ijf.in', 'Neha', 'phone', zeta),
    row(7, 'neha@ijf.in', 'Neha', 'email', zeta),
    row(8, 'neha@ijf.in', 'Neha', 'email', acme1),
    row(9, 'neha@ijf.in', 'Neha', 'phone', acme1),
    row(10, 'dev@ijf.in', 'Dev', 'phone', acme2),
  ];
  assert.deepEqual(standings(day).map((p) => [p.name, p.points, p.total, p.rank]), [
    ['Riya Sharma', 5.5, 4, 1],
    ['Neha', 5, 4, 2],
    ['Dev', 1.5, 1, 3],
    ['Aman', 1, 1, 4],
  ]);
  // A CV shared today on a number Neha found earlier: +5, and she leads with the same number of contacts as Riya.
  // Tanvi found nothing today, but a CV was shared on her number: on the board with 5.
  const events = teamCvShared([cv(1, 'neha@ijf.in', zeta, '93456 7006'), cv(2, 'tanvi@ijf.in', acme1, 'hr@acme.in', 'Dev')]);
  assert.deepEqual(standings(day, events).map((p) => [p.name, p.points, p.total, p.cvShared, p.rank]), [
    ['Neha', 10, 4, 1, 1],
    ['Riya Sharma', 5.5, 4, 0, 2],
    ['tanvi@ijf.in', 5, 0, 1, 3],
    ['Dev', 1.5, 1, 0, 4],
    ['Aman', 1, 1, 0, 5],
  ]);
  // The same points share a place (then the most contacts first).
  const tied = standings([
    row(11, 'a@ijf.in', 'A', 'phone', zeta),
    row(12, 'a@ijf.in', 'A', 'phone', zeta),
    row(13, 'b@ijf.in', 'B', 'email', zeta),
    row(14, 'b@ijf.in', 'B', 'email', zeta),
    row(15, 'b@ijf.in', 'B', 'email', zeta),
    row(16, 'c@ijf.in', 'C', 'email', zeta),
  ]);
  assert.deepEqual(tied.map((p) => [p.name, p.points, p.rank]), [['B', 3, 1], ['A', 3, 1], ['C', 1, 3]]);
  const [riya] = standings(day);
  assert.equal(riya.email, 'riya@ijf.in', 'one person whatever the letter case of the email');
  assert.equal(riya.points, buildTree(day).find((p) => p.label === 'Riya Sharma').points, 'the same number as the report');
  assert.deepEqual(standings([]), []);
  assert.deepEqual([initials('Riya Sharma', 'riya@ijf.in'), initials('', 'aman@ijf.in'), initials('neha', 'neha')], ['RS', 'A', 'N']);
});

test('a number with several students: given, taken back, each call with its own remark, as the server does it', () => {
  const names = (list) => list.map((o) => [o.student, o.status, o.note]);
  let list = applyFollowUp([], { add: 'Kavya Rao' });
  list = applyFollowUp(list, { add: 'Aman Gupta' });
  assert.deepEqual(names(applyFollowUp(list, { add: 'kavya RAO' })), names(list), 'the same student, any case: once');
  list = applyFollowUp(list, { student: 'aman gupta', status: 'cv-shared' });
  list = applyFollowUp(list, { student: 'Kavya Rao', status: 'other', note: 'Call after 5 pm' });
  assert.deepEqual(names(list), [['Kavya Rao', 'other', 'Call after 5 pm'], ['Aman Gupta', 'cv-shared', '']]);
  assert.deepEqual(names(applyFollowUp(list, { student: 'Neha', status: 'busy' })).at(-1), ['Neha', 'busy', ''], 'a remark gives it to the student first');
  assert.deepEqual(names(applyFollowUp(list, { remove: 'KAVYA rao' })), [['Aman Gupta', 'cv-shared', '']], 'taken back: their remark goes too');
  // The number's own remark (no student has it); the first student given it takes it over.
  let loose = applyFollowUp([], { student: '', status: 'wrong' });
  assert.deepEqual(names(loose), [['', 'wrong', '']]);
  assert.deepEqual(names(applyFollowUp(loose, { add: 'Riya' })), [['Riya', 'wrong', '']]);
  assert.deepEqual(applyFollowUp(loose, { student: '', status: '' }), [], 'cleared: nothing left');
  // What the server is sent.
  assert.deepEqual(followUpBody({ add: 'Riya' }), { student: 'Riya', add: true });
  assert.deepEqual(followUpBody({ remove: 'Riya' }), { student: 'Riya', remove: true });
  assert.deepEqual(followUpBody({ student: 'Riya', status: 'dnp', note: 'x' }), { student: 'Riya', status: 'dnp', note: '' });
  // Given to anyone; no remark yet = none at all, or one of its students hasn't one.
  assert.deepEqual([hasStudent({ outcomes: list }), hasStudent({ outcomes: loose }), hasStudent({ outcomes: [] })], [true, false, false]);
  assert.deepEqual(
    [needsRemark({ outcomes: list }), needsRemark({ outcomes: [fu('A', 'dnp'), fu('B')] }), needsRemark({ outcomes: [] }), needsRemark({ outcomes: loose })],
    [false, true, true, false],
  );
});

test("a new remark is added after the call's earlier ones (they stay); the latest counts", () => {
  const remarks = (o) => remarkHistory(o).map((r) => [r.status, r.note, r.at]);
  // A follow-up from a server older than remark lists (or saved before them): its one remark.
  const old = { student: 'Kavya', status: 'dnp', note: '', updatedAt: '2026-11-20T05:00:00Z', updatedBy: { email: 'a@ijf.in' } };
  assert.deepEqual(remarks(old), [['dnp', '', '2026-11-20T05:00:00Z']]);
  assert.deepEqual(remarks({ ...old, status: '' }), [], 'no remark: none');
  // Each remark added (when: not known until the server answers); the same one again too.
  let list = applyFollowUp([old], { student: 'kavya', status: 'busy' });
  list = applyFollowUp(list, { student: 'Kavya', status: 'other', note: 'Call after 5 pm' });
  list = applyFollowUp(list, { student: 'Kavya', status: 'other', note: 'Call after 5 pm' });
  assert.deepEqual([list[0].status, list[0].note], ['other', 'Call after 5 pm'], 'the latest');
  assert.deepEqual(remarks(list[0]), [
    ['dnp', '', '2026-11-20T05:00:00Z'],
    ['busy', '', null],
    ['other', 'Call after 5 pm', null],
    ['other', 'Call after 5 pm', null],
  ]);
  // A student's first remark, a number's own remarks going to the first student given it, and clearing.
  assert.deepEqual(remarks(applyFollowUp([], { student: 'Neha', status: 'cv-shared' })[0]), [['cv-shared', '', null]]);
  let loose = applyFollowUp([], { student: '', status: 'wrong' });
  loose = applyFollowUp(loose, { student: '', status: 'dnp' });
  const riya = applyFollowUp(loose, { add: 'Riya' })[0];
  assert.deepEqual([riya.student, remarks(riya).map((r) => r[0])], ['Riya', ['wrong', 'dnp']]);
  assert.deepEqual(remarks(applyFollowUp(list, { student: 'Kavya', status: '' })[0]), [], 'cleared: none left');
  // In lists and spreadsheets: every remark, oldest first.
  assert.equal(remarksText({ field: 'email', outcomes: [{ ...list[0], history: [...list[0].history.slice(0, 2), { status: 'wrong', note: '', at: null, by: null }] }] }), 'DNP → Busy → Wrong email');
  assert.equal(remarksText({ field: 'phone', outcomes: [list[0], { ...old, student: 'Aman', status: 'cv-shared' }] }), 'Kavya: DNP → Busy → Others: Call after 5 pm → Others: Call after 5 pm; Aman: CV shared');
});

test('copying numbers and emails: each once, in order, with its company (not who found it), separated by commas', () => {
  // key: as the server makes it
  const r = (field, value, key = value.trim().toLowerCase(), company = 'Acme Analytics') => ({ field, value, key, job: { id: 'j1', company }, actor: { name: 'Not copied' } });
  const rows = [
    r('phone', '98100 00001', '9810000001'),
    r('email', ' HR@Acme.example '),
    r('phone', '+91 98100 00001', '9810000001'), // the same number written differently
    r('email', 'hr@acme.example'), // the same email in another case
    r('email', 'jobs@beta.example', undefined, 'Beta Labs'),
  ];
  assert.deepEqual(contactsText(rows), {
    text: '98100 00001 ---> Acme Analytics, HR@Acme.example ---> Acme Analytics, jobs@beta.example ---> Beta Labs',
    count: 3,
    repeats: 2,
  });
  assert.deepEqual(contactsText([]), { text: '', count: 0, repeats: 0 });
});

test('copying numbers: a contact is copied with the company of its job, "number ---> company"; one without is the number alone', () => {
  const r = (value, company, key = value.trim().toLowerCase()) => ({ field: 'phone', value, key, job: { id: 'j1', company } });
  const rows = [
    r('98100 00001', 'Acme Analytics'),
    r('98100 00002', ''), // the job has no company
    r('98100 00003', '  Beta Labs  '), // trimmed
    r('98100 00004', undefined),
    r('98100 00001', 'Gamma Works'), // the same number again: copied once, with its first company
  ];
  assert.deepEqual(contactsText(rows), {
    text: '98100 00001 ---> Acme Analytics, 98100 00002, 98100 00003 ---> Beta Labs, 98100 00004',
    count: 4,
    repeats: 1,
  });
});

test("one number at a company's openings for a course, added the same day: one row, the opening it was found at first, the others by city", () => {
  // A role posted city by city (its number found at Nagpur, copied to the others), the same number at another course's
  // opening, at the company's opening added another day, and at a hidden company's opening; and another number.
  const at = '2026-12-04T05:00:00Z'; // 10:30 IST
  const opening = (id, city, extra = {}) => ({
    record: `r-${id}`,
    at,
    actor: { email: 'riya@ijf.in', name: 'Riya', role: 'RESEARCH_TEAM' },
    job: { id, set: 'filtered', title: 'MIS Executive', company: 'Brightway Health', course: 'data-analyst' },
    field: 'phone',
    value: '94000 00001',
    key: '9400000001',
    companyKey: 'brightway health',
    cities: [city],
    outcomes: [],
    copied: true,
    ...extra,
  });
  const pune = opening('j2', 'Pune', { outcomes: [fu('Kabir', 'expired')] });
  const nagpur = opening('j1', 'Nagpur', { copied: false, outcomes: [fu('Kabir', 'cv-shared')] });
  const delhi = opening('j3', 'Delhi', { outcomes: [fu('kabir', 'cv-shared'), fu('Riya')] });
  const science = opening('j4', 'Pune', { job: { id: 'j4', set: 'filtered', title: 'Data Scientist', company: 'Brightway Health', course: 'data-science' } });
  const later = opening('j5', 'Indore', { at: '2026-12-05T19:00:00Z' }); // 6 Dec, 00:30 IST: another day
  const hidden1 = opening('h1', 'Pune', { job: { id: 'h1', title: 'MIS', company: 'Confidential', course: 'data-analyst' }, companyKey: 'confidential' });
  const hidden2 = opening('h2', 'Pune', { job: { id: 'h2', title: 'MIS', company: 'Confidential', course: 'data-analyst' }, companyKey: 'confidential' });
  const other = opening('j6', 'Pune', { value: '94000 00002', key: '9400000002' });
  assert.equal(numberKey(pune), numberKey(nagpur));
  assert.notEqual(numberKey(pune), numberKey(science), 'another course');
  assert.notEqual(numberKey(pune), numberKey(later), 'added another day (IST)');
  assert.equal(numberKey(nagpur), numberKey({ ...nagpur, at: '2026-12-04T18:29:00Z' }), 'the same IST day (23:59)');
  assert.notEqual(numberKey(hidden1), numberKey(hidden2), 'a hidden company name: each job on its own');

  const numbers = numberRows([pune, science, nagpur, later, delhi, hidden1, hidden2, other]);
  assert.deepEqual(numbers.map((r) => r.job.id), ['j1', 'j4', 'j5', 'h1', 'h2', 'j6'], 'each number where its first row was; the opening found at stands for it');
  const role = numbers[0];
  assert.deepEqual(role.openings.map((r) => r.job.id), ['j1', 'j3', 'j2'], 'then the others by city');
  assert.deepEqual(role.outcomes.map((o) => [o.student, o.status]), [['Kabir', 'cv-shared'], ['Riya', '']], 'who has it at any of them, each once');
  assert.equal(hasStudent(role), true);
  assert.equal(outcomeKey(role), outcomeKey(nagpur));
  assert.deepEqual(numbers[1].openings.map((r) => r.job.id), ['j4']);
  assert.equal(hasStudent(numbers[2]), false);
  // All copies (hiring again): the first stands for it.
  assert.deepEqual(numberRows([{ ...pune, outcomes: [] }, { ...delhi, outcomes: [] }]).map((r) => [r.job.id, r.openings.length]), [['j2', 2]]);

  // A change is made at all of them; a remark on a student's call at the ones where they have it (at all when none).
  assert.deepEqual(targetsOf(role.openings, { add: 'Aman' }).map((r) => r.job.id), ['j1', 'j3', 'j2']);
  assert.deepEqual(targetsOf(role.openings, { remove: 'Riya' }).map((r) => r.job.id), ['j1', 'j3', 'j2']);
  assert.deepEqual(targetsOf(role.openings, { student: 'RIYA', status: 'dnp' }).map((r) => r.job.id), ['j3']);
  assert.deepEqual(targetsOf(role.openings, { student: 'kabir', status: 'cv-shared' }).map((r) => r.job.id), ['j1', 'j3', 'j2']);
  assert.deepEqual(targetsOf(role.openings, { student: 'Neha', status: 'busy' }).map((r) => r.job.id), ['j1', 'j3', 'j2']);
  assert.deepEqual(targetsOf(role.openings, { student: '', status: 'wrong' }).map((r) => r.job.id), ['j1', 'j3', 'j2']);
});

test('where some openings are: each place once, a job title for one without a city, the rest counted', () => {
  const o = (cities, title = 'MIS Executive') => ({ cities, title });
  assert.equal(placesText([o(['Nagpur']), o(['Pune']), o(['Pune']), o(['Delhi', 'Noida']), o([]), o(undefined, '')]), 'Nagpur, Pune, Delhi/Noida, MIS Executive');
  assert.equal(placesText(['A', 'B', 'C', 'D', 'E', 'F'].map((c) => o([c]))), 'A, B, C, D and 2 more');
  assert.equal(placesText(['A', 'B', 'C', 'D', 'E', 'F'].map((c) => o([c])), Infinity), 'A, B, C, D, E, F');
});


test('five emails with two student assignments count as assigned without inventing students', () => {
  const emails = Array.from({ length: 5 }, (_, i) => ({ ...row(i, 'staff@ijf.in', 'Staff', 'email', acme1), key: `email${i}`, outcomes: i < 2 ? [fu('Student')] : [] }));
  const result = withEmailAssignments(emails);
  assert.equal(countsOf(result).assigned, 5);
  assert.equal(result.filter((r) => !hasStudent(r)).length, 0);
  assert.deepEqual(result[4].outcomes, []);
  assert.equal(countsOf(withEmailAssignments(emails.slice(0, 4))).assigned, 2);
  assert.equal(countsOf(withEmailAssignments(emails.map((r, i) => i === 1 ? { ...r, outcomes: [] } : r))).assigned, 1);
  assert.equal(countsOf(withEmailAssignments([...emails, { ...emails[4], field: 'phone' }, { ...emails[4], job: acme2 }])).assigned, 5);
  assert.equal(countsOf(withEmailAssignments([...emails.slice(0, 4), emails[0]])).assigned, 3);
});

test('email assignment threshold includes emails outside the report period and updates on removal', () => {
  const emailAssignments = Array.from({ length: 5 }, (_, i) => ({ key: `email${i}`, assigned: i < 2 }));
  const email = { ...row(1, 'staff@ijf.in', 'Staff', 'email', acme1), key: 'email4', outcomes: [], emailAssignments };
  assert.equal(hasStudent(withEmailAssignments([email])[0]), true);
  const removed = { ...email, key: 'email0' };
  assert.equal(hasStudent(withEmailAssignments([email, removed])[0]), false);
});
