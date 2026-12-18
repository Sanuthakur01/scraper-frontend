'use client';

import StarContact from './StarContact';

import { contactSourceClass } from '@/lib/contactSource';

import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useApi } from '@/lib/api';
import { ROLE_LABELS, roleFrom } from '@/lib/access';
import { COURSE_COLORS, formatDate, formatDateTime, formatNumber, formatUpdated, istDayOf, percent, periodFrom, periodParams, shareText, type Period } from '@/lib/format';
import { ACTIVITY_PERIODS, allIds, buildTree, countsOf, cvSharedOn, formatPoints, hasRemark, hasStudent, needsRemark, outcomeKey, performanceCsv, POINTS, REMARKS, teamCvShared, type Counts, type PerfNode } from '@/lib/performance';
import type { Meta, PerformanceResponse, PerformanceRow, RemarkStatus } from '@/lib/types';
import { useFollowUps } from '@/lib/useFollowUps';
import { useAccess } from './AuthGate';
import Avatar from './Avatar';
import ContactList, { useJobWindow } from './ContactList';
import { FollowUps } from './FollowUpControls';
import { BriefcaseIcon, BuildingIcon, ChartIcon, CheckIcon, ChevronRightIcon, DownloadIcon, ExternalIcon, ListIcon, MailIcon, PhoneIcon, SearchIcon, TrophyIcon, UsersIcon } from './Icons';
import Leaderboard from './Leaderboard';
import { CardHeader, PageError, PageHeader, PageSkeleton, SectionError, Segmented } from './PageParts';
import PeriodTabs from './PeriodTabs';

// "today", "in the last 7 days", "on 9–12 Oct"
const periodWords = (p: Period) => (p.from ? `on ${p.label}` : p.days === 1 ? 'today' : `in the ${p.label.toLowerCase()}`);

// "Mostly found by": where most of a level's numbers and emails were found (two tied: both; more: "Mixed"), and
// how many of them; the whole split in its tooltip. "—" when none says (added before Found by was asked for).
const NOT_RECORDED = (
  <span className="muted" title="Not recorded: added before Found by was asked for">
    —
  </span>
);
function mostlyFound(sources: Counts['sources'], total: number) {
  if (!sources.length) return NOT_RECORDED;
  const top = sources.filter((s) => s.count === sources[0].count);
  const notRecorded = total - sources.reduce((n, s) => n + s.count, 0);
  const split = [...sources.map((s) => `${s.source} ${formatNumber(s.count)}`), ...(notRecorded ? [`Not recorded ${formatNumber(notRecorded)}`] : [])];
  return (
    <span className="found-by-cell" title={split.join(' · ')}>
      <span className="found-by-top">{top.length > 2 ? 'Mixed' : top.map((s) => s.source).join(', ')}</span>
      <span className="found-by-share">
        {top.length > 2
          ? `${top.length} sources, ${formatNumber(top[0].count)} each`
          : `${formatNumber(top[0].count)}${top.length > 1 ? ' each' : ''} of ${formatNumber(total)}`}
      </span>
    </span>
  );
}

// "Unique search ratio" (lib/performance.ts searchRatioOf): of the different companies where the numbers and emails
// were found, the share with a CV shared on one of them so far: "9.2%" over "35 of 382" (companies: in its tooltip).
// A company's row says whether it is one of them; a job's, nothing (its company's row says).
const RATIO_TITLE =
  'Of the different companies where they found numbers and emails in this period (each company once, however it is spelled), the share where a CV has been shared on one of those numbers or emails so far. A job with no company name, or "Confidential", counts as its own company.';
function searchRatio(counts: Pick<Counts, 'companies' | 'cvCompanies'>, level: PerfNode['level'] | 'all') {
  if (level === 'job') return null;
  if (!counts.companies) return <span className="muted">—</span>;
  if (level === 'company') {
    return counts.cvCompanies ? (
      <span className="ratio-yes" title="A CV has been shared on a number or email they found here">
        <CheckIcon size={13} />
        CV shared
      </span>
    ) : (
      <span className="muted" title="No CV shared yet on the numbers and emails they found here">
        —
      </span>
    );
  }
  const companies = `${formatNumber(counts.companies)} ${counts.companies === 1 ? 'company' : 'companies'}`;
  return (
    <span className="ratio-cell" title={`A CV shared at ${formatNumber(counts.cvCompanies)} of the ${companies} where these numbers and emails were found`}>
      <span className="ratio-pct">{shareText(counts.cvCompanies, counts.companies)}</span>
      <span className="ratio-share">
        {formatNumber(counts.cvCompanies)} of {formatNumber(counts.companies)}
      </span>
    </span>
  );
}

const NEXT_LEVEL = { person: 'courses', course: 'companies', company: 'jobs', job: 'numbers and emails' } as const;

// The "All contacts" list's filters: everything, what still needs doing (no remark on a call yet; given to no
// student yet), or one remark (on any of its calls).
type Filter = 'all' | 'no-remark' | 'unassigned' | RemarkStatus;
const matches = (row: PerformanceRow, filter: Filter) =>
  filter === 'all' ? true : filter === 'no-remark' ? needsRemark(row) : filter === 'unassigned' ? !hasStudent(row) : hasRemark(row, filter);
const filterName = (filter: Filter) =>
  filter === 'all' ? 'All' : filter === 'no-remark' ? 'No remark yet' : filter === 'unassigned' ? 'Not assigned' : (REMARKS.find((r) => r.id === filter)?.label ?? filter);
// What the list's search looks in: the number/email, company, job, its students and notes, and who added it.
const searchText = (row: PerformanceRow) =>
  [row.value, row.job.company, row.job.title, ...row.outcomes.flatMap((o) => [o.student, o.note]), row.actor.name, row.actor.email].join(' ').toLowerCase();


// One row of the drill-down: a person, a course, a company or a job, with its counts. Its toggle shows
// the level below; a job shows each number and email added to it (the final grain).
function NodeLabel({ node }: { node: PerfNode }) {
  if (node.level === 'person' && node.person) {
    const role = roleFrom({ role: node.person.role ?? '' });
    return (
      <>
        <Avatar name={node.person.name} email={node.person.email} className="activity-avatar perf-avatar" />
        <span className="perf-person">
          <strong>{node.label}</strong>
          {node.label !== node.person.email && <span className="muted perf-email">{node.person.email}</span>}
        </span>
        {role && <span className="activity-role">{ROLE_LABELS[role]}</span>}
      </>
    );
  }
  if (node.level === 'course') {
    return (
      <span className="perf-course" style={{ '--course': node.course ? COURSE_COLORS[node.course] : 'var(--border-strong)' } as CSSProperties}>
        <span className="dot" aria-hidden="true" />
        {node.label}
      </span>
    );
  }
  if (node.level === 'company') {
    return (
      <span className="perf-company">
        <BuildingIcon size={14} />
        {node.label}
      </span>
    );
  }
  return (
    <span className="perf-job">
      <BriefcaseIcon size={14} />
      <span>{node.label}</span>
      {node.job?.set === 'nonfiltered' && <span className="badge-muted">Non-filtered</span>}
    </span>
  );
}

// The performance report: who added how many HR phone numbers and emails (a drill-down, person →
// course → company → job → each number and email), and their follow-up by the calling team: the students
// each number/email was given to and how each call went, edited in place (each choice saves at once). "All
// contacts" lists every number and email once, to work through without opening any level.
export default function PerformanceReport() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const period = periodFrom(searchParams, ACTIVITY_PERIODS);
  const meta = useApi<Meta>('meta');
  const [reload, setReload] = useState(0); // bumped after a save in a job's window: the counts may change
  const perf = useApi<PerformanceResponse>('performance', { ...periodParams(period), r: reload || undefined }, { auth: true });
  const mayRecord = useAccess()?.can('record-outcomes') ?? false;
  const studentsId = useId();
  // ?show=contacts&filter=no-remark (a link from IJF AI's reminders) opens "All contacts" with that filter.
  const linkedShow = searchParams.get('show') === 'contacts' ? 'contacts' : null;
  const linkedFilter = searchParams.get('filter') ?? '';
  const [view, setView] = useState<'people' | 'contacts'>(linkedShow ?? 'people');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>((linkedFilter as Filter) || 'all');
  useEffect(() => {
    if (linkedShow) setView(linkedShow);
    if (linkedFilter) setFilter(linkedFilter as Filter);
  }, [linkedShow, linkedFilter]);
  const [search, setSearch] = useState('');
  const [course, setCourse] = useState(''); // "All contacts": one course's numbers/emails ('' = all)
  // Follow-ups changed here are shown at once, before the server answers (lib/useFollowUps.ts).
  const data = perf.data;
  // A CV shared recorded here is 5 points for whoever found the contact: the report and the leaderboard count it
  // as soon as the server has it.
  const { rows, students, saves, save } = useFollowUps(data, (_row, op) => {
    if ('status' in op && op.status === 'cv-shared') setReload((n) => n + 1);
  });
  // A job opened from its row (in its window), or why it couldn't be.
  const jobWindow = useJobWindow(meta.data?.courses, () => setReload((n) => n + 1));
  // The period's CVs shared on contacts the team found: 5 points each, to the finder (lib/performance.ts POINTS).
  const cvShared = useMemo(() => teamCvShared(data?.cvShared), [data]);
  const tree = useMemo(() => buildTree(rows, (id) => meta.data?.courses.find((c) => c.id === id)?.name ?? id, cvShared), [rows, meta.data, cvShared]);
  // Every number and email once (the newest time it was added), for "All contacts".
  const contacts = useMemo(() => {
    const seen = new Map<string, PerformanceRow>();
    for (const row of rows) if (!seen.has(outcomeKey(row))) seen.set(outcomeKey(row), row);
    return [...seen.values()];
  }, [rows]);

  // Which contacts the list shows is worked out when the course, the filter, the search or the data
  // changes, not when a follow-up is saved: a number given a remark under "No remark yet" stays in view
  // until then.
  const inCourse = (row: PerformanceRow) => !course || row.job.course === course;
  const [shown, setShown] = useState<{ course: string; filter: Filter; search: string; data: PerformanceResponse | null; keys: Set<string> } | null>(null);
  let listKeys = shown?.keys ?? new Set<string>();
  if (!shown || shown.course !== course || shown.filter !== filter || shown.search !== search || shown.data !== data) {
    const words = search.trim().toLowerCase();
    listKeys = new Set(contacts.filter((row) => inCourse(row) && matches(row, filter) && (!words || searchText(row).includes(words))).map(outcomeKey));
    setShown({ course, filter, search, data, keys: listKeys });
  }

  if (meta.error) return <PageError title="Could not load the performance report" error={meta.error} />;
  if (!meta.data) return <PageSkeleton />;

  const courses = meta.data.courses;
  const courseName = (id: string) => courses.find((c) => c.id === id)?.name ?? id;
  const totals = countsOf(rows, cvShared);
  const jobsWithTotal = (jobs: number, courseIds: string[]) => {
    const available = data?.openingsByCourse;
    if (!available) return formatNumber(jobs);
    const total = [...new Set(courseIds)].reduce((sum, id) => sum + (available[id] ?? 0), 0);
    return <span className="nowrap" title="Jobs with contacts added / openings first found in the selected period and view. Contacts can belong to older openings.">{formatNumber(jobs)} <span className="muted">/ {formatNumber(total)}</span></span>;
  };
  const since = data?.since ?? null;
  const today = istDayOf(new Date().toISOString());
  const startsBeforeTracking = since && data && data.from < istDayOf(since);
  const listed = contacts.filter((row) => listKeys.has(outcomeKey(row)));
  const filters: Filter[] = ['all', 'no-remark', 'unassigned', ...REMARKS.map((r) => r.id)];
  // The chips count within the chosen course.
  const countOf = (f: Filter) => contacts.filter((row) => inCourse(row) && matches(row, f)).length;
  const inCourseCount = (id: string) => contacts.filter((row) => row.job.course === id).length;

  const toggle = (id: string) =>
    setOpen((ids) => {
      const next = new Set(ids);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const download = () => {
    const blob = new Blob([performanceCsv(rows, courseName, cvShared)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `performance-${data?.from}${data && data.to !== data.from ? `-to-${data.to}` : ''}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // The follow-ups of one number/email: its students and the remark on each one's call (what they say, for a
  // role that can't change them).
  const followUps = (row: PerformanceRow, className = '') => (
    <FollowUps row={row} listId={studentsId} save={saves[outcomeKey(row)]} onChange={(op) => save(row, op)} readOnly={!mayRecord} className={className} />
  );


  let visibleRow = 0;
  const renderNode = (node: PerfNode): ReactNode => {
    const isOpen = open.has(node.id);
    const depth = { '--depth': node.depth } as CSSProperties;
    return (
      <Fragment key={node.id}>
        <tr className={`perf-row level-${node.level} ${isOpen ? 'is-open' : ''}`}>
          <td className="row-index">{++visibleRow}</td>
          <th scope="row">
            <div className="perf-name" style={depth}>
              <button
                type="button"
                className="perf-toggle"
                aria-expanded={isOpen}
                onClick={() => toggle(node.id)}
                title={`${isOpen ? 'Hide' : 'Show'} the ${NEXT_LEVEL[node.level]}`}
              >
                <ChevronRightIcon size={15} className="perf-chevron" />
                <NodeLabel node={node} />
              </button>
              {node.level === 'job' && node.job && (
                <button type="button" className="perf-open" onClick={() => node.job && jobWindow.openJob(node.id, node.job)} aria-haspopup="dialog" title="Open this job">
                  <ExternalIcon size={13} />
                  <span className="sr-only">Open {node.label}</span>
                </button>
              )}
            </div>
            {jobWindow.opening?.id === node.id && jobWindow.opening.problem && (
              <p className="field-error perf-problem" style={depth} role="status">
                {jobWindow.opening.problem}
              </p>
            )}
          </th>
          <td className="num hide-sm">{formatNumber(node.phones)}</td>
          <td className="num hide-sm">{formatNumber(node.emails)}</td>
          <td className="num">
            <span className="strong">{formatNumber(node.total)}</span>
          </td>
          <td className="num">{node.level === 'course' ? jobsWithTotal(node.jobs, [node.course!]) : node.level === 'person' ? jobsWithTotal(node.jobs, node.children.map((c) => c.course!)) : formatNumber(node.jobs)}</td>
          <td className={`num given-col ${node.assigned ? '' : 'is-zero'}`}>{formatNumber(node.assigned)}</td>
          <td className={`num cv-col ${node.cvShared ? '' : 'is-zero'}`}>{formatNumber(node.cvShared)}</td>
          <td className="num ratio-col">{searchRatio(node, node.level)}</td>
          <td className="num points-col">
            <span className={node.level === 'person' ? 'big-num' : 'strong'}>{formatPoints(node.points)}</span>
          </td>
          <td className="found-col">{mostlyFound(node.sources, node.total)}</td>
        </tr>
        {isOpen && node.children.map(renderNode)}
        {isOpen &&
          node.level === 'job' &&
          node.rows.map((row, i) => {
            // The period's CVs shared on this number (on its first line, if it was added twice), and its points.
            const cvs = node.rows.findIndex((r) => r.field === row.field && r.key === row.key) === i ? cvSharedOn(node.events, row) : [];
            const points = POINTS[row.field] + POINTS.cvShared * cvs.length;
            return (
              <tr key={`${row.record}-${row.field}-${row.value}`} className="perf-leaf">
                <td className="row-index">{++visibleRow}</td>
                <td colSpan={5}>
                  <div className="perf-name" style={{ '--depth': node.depth + 1 } as CSSProperties}>
                    <span className={`perf-kind ${row.field}`}>
                      {row.field === 'phone' ? <PhoneIcon size={13} /> : <MailIcon size={13} />}
                      {row.field === 'phone' ? 'Phone' : 'Email'}
                    </span>
                    <StarContact jobId={String(row.job.id)} field={row.field} value={row.value} starredContact={row.starredContact}><span className={`perf-value ${contactSourceClass(row.foundBy)}`}>{row.value}</span></StarContact>
                    <time className="muted perf-time" dateTime={row.at} title={formatDateTime(row.at)}>
                      added {formatUpdated(row.at)}
                    </time>
                  </div>
                  <div className="leaf-followup" style={{ '--depth': node.depth + 1 } as CSSProperties}>
                    {followUps(row)}
                  </div>
                </td>
                <td className={`num given-col ${hasStudent(row) ? '' : 'is-zero'}`}>{hasStudent(row) ? '1' : '—'}</td>
                <td className={`num cv-col ${cvs.length ? '' : 'is-zero'}`}>{cvs.length ? formatNumber(cvs.length) : '—'}</td>
                <td className="ratio-col" />
                <td className="num points-col">{formatPoints(points)}</td>
                <td className="found-col">{row.foundBy || NOT_RECORDED}</td>
              </tr>
            );
          })}
        {isOpen &&
          node.level === 'job' &&
          node.events
            .filter((e) => !node.rows.some((r) => r.field === e.field && r.key === e.key))
            .map((e) => (
              // A CV shared on a number found before the period: its own line, with its points.
              <tr key={`cv-${e.at}-${e.field}-${e.key}-${e.student}`} className="perf-leaf perf-cv-leaf">
                <td className="row-index">{++visibleRow}</td>
                <td colSpan={5}>
                  <div className="perf-name" style={{ '--depth': node.depth + 1 } as CSSProperties}>
                    <span className="perf-kind cv">
                      <CheckIcon size={13} />
                      CV shared
                    </span>
                    <span className={`perf-value ${contactSourceClass(e.foundBy)}`}>{e.value}</span>
                    <time className="muted perf-time" dateTime={e.at} title={formatDateTime(e.at)}>
                      {e.student ? `${e.student}'s call · ` : ''}
                      {formatUpdated(e.at)}
                      {e.addedAt ? ` · found ${formatUpdated(e.addedAt)}` : ''}
                    </time>
                  </div>
                </td>
                <td className={`num given-col ${e.student ? '' : 'is-zero'}`}>{e.student ? '1' : '—'}</td>
                <td className="num cv-col">1</td>
                <td className="ratio-col" />
                <td className="num points-col">{formatPoints(POINTS.cvShared)}</td>
                <td className="found-col">
                  <span className="muted">—</span>
                </td>
              </tr>
            ))}
      </Fragment>
    );
  };

  return (
    <main className="page">
      <PageHeader
        eyebrow={`Team · ${period.label}`}
        title="Performance report"
        subtitle="Each person's points: 1.5 for a phone number found, 1 for an email, 5 for a CV shared on a contact they found. With what each one added and where, and for each number, the students it was given to and how each call went."
        actions={
          <PeriodTabs
            period={period}
            periods={ACTIVITY_PERIODS}
            first={since ? istDayOf(since) : null}
            last={today}
            data="changes"
            onChange={(query) => router.replace(`/performance?${query}`, { scroll: false })}
          />
        }
      >
        {since && <span className="status-pill">Counted since {formatDate(since)}, when the activity record began</span>}
      </PageHeader>

      <section className={`kpis kpis-6 ${perf.loading ? 'is-loading' : ''}`} aria-label="Points and contact details added">
        {[
          {
            icon: <TrophyIcon size={16} />,
            name: 'Points',
            value: formatPoints(totals.points),
            note: `${formatPoints(POINTS.phone)} a phone number · ${formatPoints(POINTS.email)} an email · ${formatPoints(POINTS.cvShared)} a CV shared`,
          },
          { icon: <UsersIcon size={16} />, name: 'Contact details added', value: formatNumber(totals.total), note: period.title },
          { icon: <PhoneIcon size={16} />, name: 'Phone numbers', value: formatNumber(totals.phones), note: `${percent(totals.phones, totals.total)} of them` },
          { icon: <MailIcon size={16} />, name: 'Emails', value: formatNumber(totals.emails), note: `${percent(totals.emails, totals.total)} of them` },
          { icon: <CheckIcon size={16} />, name: 'CVs shared', value: formatNumber(totals.cvShared), note: 'on contacts the team found: points to whoever found them' },
          { icon: <BriefcaseIcon size={16} />, name: 'Jobs', value: formatNumber(totals.jobs), note: `with new details, by ${formatNumber(tree.length)} ${tree.length === 1 ? 'person' : 'people'}` },
        ].map((card) => (
          <div className="kpi" key={card.name}>
            <div className="kpi-top">
              <span className="kpi-badge" aria-hidden="true">
                {card.icon}
              </span>
              <span className="kpi-name">{card.name}</span>
            </div>
            <p className="kpi-value">{data ? card.value : '—'}</p>
            <p className="kpi-period">{card.note}</p>
          </div>
        ))}
      </section>

      <Leaderboard refresh={reload} />

      <section className="card card-flush perf-card">
        <CardHeader
          icon={view === 'people' ? <ChartIcon /> : <ListIcon />}
          title={
            <>
              {view === 'people' ? 'Who added what' : 'All contacts'}{' '}
              {data && <span className="count-badge">{formatNumber(view === 'people' ? tree.length : contacts.length)}</span>}
            </>
          }
          description={
            view === 'people'
              ? "Jobs shows jobs with contacts added / openings first found in the selected period and view. Each person's total covers their listed courses. Contacts may belong to older openings. Most first. Each number and email counts once; one already in the job post doesn't count. CV shared: the CVs shared on them so far. Unique search ratio: of the different companies they found contacts at, the share with a CV shared."
              : 'Every number and email once, newest first. Give each to one or more students and pick the remark on each call: each saves by itself.'
          }
          actions={
            rows.length > 0 && (
              <div className="perf-actions">
                <Segmented
                  label="Show"
                  value={view}
                  onChange={setView}
                  options={[
                    { value: 'people', label: 'By person' },
                    { value: 'contacts', label: 'All contacts' },
                  ]}
                />
                {view === 'people' && (
                  <>
                    <button type="button" className="btn btn-sm" onClick={() => setOpen(new Set(allIds(tree)))}>
                      Expand all
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setOpen(new Set())} disabled={!open.size}>
                      Collapse all
                    </button>
                  </>
                )}
                <button type="button" className="btn btn-sm" onClick={download}>
                  <DownloadIcon /> Download CSV
                </button>
              </div>
            )
          }
        />

        {data?.truncated && <p className="note-warning perf-note">Only the newest {formatNumber(rows.length)} are counted. Choose fewer days to see them all.</p>}
        <datalist id={studentsId}>
          {students.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        {perf.error ? (
          <SectionError what="the report" error={perf.error} onRetry={perf.reload} />
        ) : !data ? (
          <div className="activity-skeleton" aria-busy="true" aria-label="Loading the report">
            {[0, 1, 2].map((i) => (
              <span key={i} className="skeleton" />
            ))}
          </div>
        ) : !rows.length ? (
          <div className="activity-empty">
            <span className="auth-icon" aria-hidden="true">
              <ChartIcon size={22} />
            </span>
            <p>
              <strong>{since ? `No HR phone numbers or emails were added ${periodWords(period)}.` : 'Nothing recorded yet.'}</strong>
            </p>
            <p className="muted">
              {since
                ? startsBeforeTracking
                  ? `Counting began on ${formatDate(since)}; work before that wasn't recorded.`
                  : 'Try a longer period.'
                : 'Counting starts with the first HR phone number or email someone adds after signing in.'}
            </p>
          </div>
        ) : view === 'people' ? (
          <div className={`table-wrap ${perf.loading ? 'is-loading' : ''}`}>
            <table className="data-table perf-table">
              <thead>
                <tr>
                  <th className="row-index" scope="col" aria-label="Index">#</th>
                  <th scope="col">Person, then course, company and job</th>
                  <th scope="col" className="num hide-sm">
                    Phones
                  </th>
                  <th scope="col" className="num hide-sm">
                    Emails
                  </th>
                  <th scope="col" className="num">
                    Total
                  </th>
                  <th scope="col" className="num">
                    Jobs
                  </th>
                  <th scope="col" className="num given-col" title="How many of these numbers and emails are given to at least one student">
                    Given to students
                  </th>
                  <th scope="col" className="num cv-col" title="CVs shared in the period on numbers and emails they found: each student's call once, counted on the day the CV was shared">
                    CV shared
                  </th>
                  <th scope="col" className="num ratio-col" title={RATIO_TITLE}>
                    Unique search ratio
                  </th>
                  <th
                    scope="col"
                    className="num points-col"
                    title={`${formatPoints(POINTS.phone)} for each phone number found, ${formatPoints(POINTS.email)} for each email, ${formatPoints(POINTS.cvShared)} for each CV shared on a contact they found`}
                  >
                    Points
                  </th>
                  <th scope="col" className="found-col" title="Where most of these numbers and emails were found: the Found by chosen when adding them">
                    Mostly found by
                  </th>
                </tr>
              </thead>
              <tbody>{tree.map(renderNode)}</tbody>
              <tfoot>
                <tr>
                  <td className="row-index" />
                  <th scope="row">All</th>
                  <td className="num hide-sm">{formatNumber(totals.phones)}</td>
                  <td className="num hide-sm">{formatNumber(totals.emails)}</td>
                  <td className="num">{formatNumber(totals.total)}</td>
                  <td className="num">{jobsWithTotal(totals.jobs, courses.map((c) => c.id))}</td>
                  <td className={`num given-col ${totals.assigned ? '' : 'is-zero'}`}>{formatNumber(totals.assigned)}</td>
                  <td className={`num cv-col ${totals.cvShared ? '' : 'is-zero'}`}>{formatNumber(totals.cvShared)}</td>
                  <td className="num ratio-col">{searchRatio(totals, 'all')}</td>
                  <td className="num points-col">
                    <span className="strong">{formatPoints(totals.points)}</span>
                  </td>
                  <td className="found-col">{mostlyFound(totals.sources, totals.total)}</td>
                </tr>
              </tfoot>
            </table>
            {startsBeforeTracking && <p className="perf-footnote muted">Counting began on {formatDate(since)}; work before that wasn&apos;t recorded.</p>}
          </div>
        ) : (
          <div className={`contacts-view ${perf.loading ? 'is-loading' : ''}`}>
            <div className="toolbar contacts-toolbar">
              <label className="search">
                <SearchIcon />
                <input
                  type="search"
                  placeholder="Search number, company, job or student"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search number, email, company, job or student"
                />
              </label>
              <select className="select course-select" value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Course">
                <option value="">All courses · {formatNumber(contacts.length)}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {formatNumber(inCourseCount(c.id))}
                  </option>
                ))}
              </select>
              <div className="filter-chips" role="group" aria-label="Show contacts">
                {filters
                  .filter((f) => f === 'all' || f === 'no-remark' || f === 'unassigned' || countOf(f) > 0)
                  .map((f) => (
                    <button key={f} type="button" className={`filter-chip ${f}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
                      {filterName(f)} <span className="chip-count">{formatNumber(countOf(f))}</span>
                    </button>
                  ))}
              </div>
            </div>
            {listed.length ? (
              <ContactList rows={listed} courses={courses} opening={jobWindow.opening} onOpenJob={jobWindow.openJob} followUps={(row) => followUps(row, 'ci-followups')} />
            ) : (
              <div className="activity-empty">
                <p>
                  <strong>Nothing here.</strong>
                </p>
                <p className="muted">
                  No number or email {course ? `for ${courseName(course)} ` : ''}matches {search.trim() ? 'this search' : `"${filterName(filter)}"`}. Pick another
                  course or filter, or clear the search.
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {jobWindow.modal}
    </main>
  );
}
