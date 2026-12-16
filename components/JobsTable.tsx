import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import JobDetailsModal from '@/components/JobDetailsModal';
import OpeningContacts from './OpeningContacts';
import JobRow from '@/components/JobRow';
import AddJobForm from './AddJobForm';
import { useAccess } from './AuthGate';
import { CONTACT_COLUMNS, EXTRA_COLUMNS, hrHead } from './ContactCell';
import CsvDownload from './CsvDownload';
import { useApi, useApiUrl } from '@/lib/api';
import { useDataView } from '@/lib/dataView';
import { experienceBands, formatNumber, isShownCity, periodParams, periodQuery, type Period } from '@/lib/format';
import { filterChips, type JobFilters, type JobFilterState } from '@/lib/jobFilters';
import type { Course, Job, JobsResponse, Meta } from '@/lib/types';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  ColumnsIcon,
  DownloadIcon,
  ListIcon,
  PlusIcon,
  SearchIcon,
} from './Icons';
import { CardHeader, SectionError } from './PageParts';

// The same test as the server's count (GET /api/jobs withContact): a phone, email or note.
const hasContact = ({ contact }: Job) => Boolean(contact.hrNames?.length || contact.hrProfiles?.length || contact.phone || contact.email || contact.remarks);

// A dropdown's choices, plus the current value when a chart set one that isn't among them.
const withValue = (options: string[], value: string) => (value && !options.includes(value) ? [...options, value] : options);

// "HR details for 12 of 2,559 jobs", over a thin bar: how far the team has got with this list.
function ContactProgress({ done, total }: { done: number; total: number }) {
  return (
    <div className="contact-progress" title="Jobs in this list with a phone, email or note (typed in by the team, or found in the job post)">
      <span>
        HR details for <strong>{formatNumber(done)}</strong> of {formatNumber(total)} jobs
      </span>
      <span className="progress-track" aria-hidden="true">
        {done > 0 && <span style={{ width: `${Math.min(100, (done / total) * 100)}%` }} />}
      </span>
    </div>
  );
}


// A filter that has no dropdown (set by a card or a chart): its name, and × to remove it.
function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="filter-chip">
      {label}
      <button type="button" onClick={onRemove} aria-label={`Remove filter: ${label}`} title="Remove this filter">
        <CloseIcon size={13} />
      </button>
    </span>
  );
}

// The ← → buttons: whether the table can scroll each way, and scrolling it by most of its width.
function useSideScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const update = () => setEdges({ left: box.scrollLeft > 1, right: box.scrollLeft + box.clientWidth < box.scrollWidth - 1 });
    update();
    box.addEventListener('scroll', update, { passive: true });
    // The table gets wider on Expand and when rows load; the box narrower when the window does.
    const observer = new ResizeObserver(update);
    observer.observe(box);
    const table = box.querySelector('table');
    if (table) observer.observe(table);
    return () => {
      box.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, []);

  const scroll = (direction: 1 | -1) => {
    const box = ref.current;
    if (!box) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollBy({ left: direction * Math.max(240, box.clientWidth * 0.6), behavior: still ? 'auto' : 'smooth' });
  };

  return { ref, ...edges, scroll };
}

interface Props {
  courses: Course[];
  meta: Meta;
  period: Period;
  filterState: JobFilterState; // from useJobFilters() in the page
  lockedCourse?: Course['id']; // on a course page: only that course, no course filter
  title?: string;
  dashboardRevision?: number; // Dashboard owns the add form and refreshes this list after saves.
  onAdded?: () => void;
}

// The job list: search and filters, one row per job (each job once, however many sites list it).
// "HR contact" (names, numbers, emails) and "Assigned to" are edited in place with the pencil; clicking a
// company name opens the job's details window with everything about it. It fits a laptop's width as it
// opens; Expand adds salary, skills, notes and more, and ← → scroll to them. On phones each
// job is a card.
export default function JobsTable({ courses, meta, period, filterState, lockedCourse, title = 'Jobs', dashboardRevision, onAdded }: Props) {
  const { filters, setFilters, search, setSearch, show } = filterState;
  const [review, setReview] = useState<{ job?: Job } | null>(null);
  const [contactRevision, setContactRevision] = useState(0);
  const [page, setPage] = useState(1);
  // Expand: also show salary, skills and when we found each job.
  const [expanded, setExpanded] = useState(false);
  // Rows as saved since this list loaded (HR contact typed in), shown instead of the loaded copy.
  const [savedRows, setSavedRows] = useState<Record<string, Job>>({});
  // The job whose details window is open (its newest copy is in savedRows).
  const [detail, setDetail] = useState<Job | null>(null);
  // Saves since the list last loaded that added (+1) or removed (-1) a job's HR details, so the
  // progress line moves at once. A reload's count already includes them, so it counts from zero again.
  const [contactChange, setContactChange] = useState<{ base: JobsResponse | null; n: number }>({ base: null, n: 0 });
  const side = useSideScroll();
  // The HR cell being edited (one at a time: a row and a column key), and whether this person may edit.
  const [editingCell, setEditingCell] = useState<{ jobId: string; column: string } | null>(null);
  const access = useAccess();
  const mayEdit = access?.can('edit-hr-details') ?? false;
  // "Add a job" (an opening the scraper missed): its window, and how many were added, so the list loads again.
  const mayAdd = dashboardRevision === undefined && access?.can('add-jobs');
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(0);
  const section = useRef<HTMLElement>(null);

  // Previous / Next: show the new page from its first job. The buttons are at the bottom of the list,
  // so without this the next page would open scrolled to its end. Only when the list's top is out of
  // view (its scroll-margin-top keeps it clear of the sticky top bar).
  const goToPage = (next: number) => {
    setPage(next);
    const box = section.current;
    if (!box || box.getBoundingClientRect().top >= 0) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  };
  const { view } = useDataView();
  const apiUrl = useApiUrl();

  const periodKey = periodQuery(period);
  useEffect(() => {
    setPage(1);
    setReview(null);
  }, [filters, periodKey]);

  const params = { ...filters, ...(lockedCourse ? { course: lockedCourse } : {}), ...periodParams(period) };
  const jobs = useApi<JobsResponse>('jobs', { ...params, page, limit: 25, r: dashboardRevision || added || undefined });
  const data = jobs.data;
  const courseName = Object.fromEntries(courses.map((c) => [c.id, c.name]));
  const withContact = (data?.withContact ?? 0) + (contactChange.base === data ? contactChange.n : 0);

  const onSaved = (job: Job) => {
    const before = savedRows[job._id] ?? data?.items.find((j) => j._id === job._id);
    setContactRevision((n) => n + 1);
    const change = before ? Number(hasContact(job)) - Number(hasContact(before)) : 0;
    setContactChange((c) => ({ base: data, n: (c.base === data ? c.n : 0) + change }));
    setSavedRows((rows) => ({ ...rows, [job._id]: job }));
  };
  const setFilter = (key: keyof JobFilters) => (event: ChangeEvent<HTMLSelectElement>) =>
    setFilters((f) => ({ ...f, [key]: event.target.value }));
  const clearFilter = (key: keyof JobFilters) => () => setFilters((f) => ({ ...f, [key]: '' }));
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <>
    {mayEdit && (
      <OpeningContacts
        courses={courses}
        params={{ ...params, r: dashboardRevision || added || undefined, revision: contactRevision }}
        review={review}
        onReview={setReview}
        onOpen={setDetail}
        onAssigned={(id, assignedTo) => {
          const loaded = data?.items.find((j) => j._id === id);
          setSavedRows((rows) => {
            const job = rows[id] ?? loaded;
            return job ? { ...rows, [id]: { ...job, contact: { ...job.contact, assignedTo } } } : rows;
          });
        }}
      />
    )}
    <section ref={section} className="card card-flush jobs-card" id="jobs">
      <CardHeader
        icon={<ListIcon />}
        title={
          <>
            {filters.course === 'sre' ? 'SRE openings' : filters.course === 'production-sre' ? 'Production + SRE openings' : title}
            {data && <span className="count-badge">{formatNumber(data.total)}</span>}
          </>
        }
        description="Browse openings, review HR contacts, and manage student assignments. Select an opening to view its details."
        actions={
          <>
            {data && data.total > 0 && <ContactProgress done={withContact} total={data.total} />}
            {mayEdit && <button type="button" className="btn" aria-haspopup="dialog" onClick={() => setReview({})}>Review contacts</button>}
            <CsvDownload className="btn" url={apiUrl('jobs.csv', params)}>
              <DownloadIcon /> Download CSV
            </CsvDownload>
            {mayAdd && (
              <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
                <PlusIcon /> Add a job
              </button>
            )}
          </>
        }
      />

      <div className="toolbar">
        <label className="search">
          <SearchIcon />
          <input
            type="search"
            placeholder="Search job, company, HR or student"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search job title, company, HR name or assigned student"
          />
        </label>
        {!lockedCourse && (
          <select className="select" value={filters.course} onChange={setFilter('course')} aria-label="Course">
            <option value="">All courses</option>
            {filters.course === 'production-support' && <option value="production-support">Production Support</option>}
            {courses.map((c) => (
              <option key={c.id} value={c.id === 'production-support' ? 'production-sre' : c.id}>
                {c.id === 'production-support' ? 'Production + SRE' : c.name}
              </option>
            ))}
            <option value="sre">SRE only</option>
          </select>
        )}
        <select className="select" value={filters.platform} onChange={setFilter('platform')} aria-label="Site">
          <option value="">All sites</option>
          {withValue(meta.platforms, filters.platform).map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select className="select" value={filters.city} onChange={setFilter('city')} aria-label="City">
          <option value="">All cities</option>
          {withValue(meta.cities.filter(isShownCity), filters.city).map((city) => (
            <option key={city}>{city}</option>
          ))}
        </select>
        <select className="select" value={filters.exp} onChange={setFilter('exp')} aria-label="Experience">
          <option value="">Any experience</option>
          {experienceBands(meta.filters.experience, view).map((b) => (
            <option key={b.id} value={b.id}>
              {b.id === '5+' ? '5+ yrs (more than 5)' : b.label}
            </option>
          ))}
        </select>
        {filterChips(filters).map((chip) => (
          <FilterChip key={chip.key} label={chip.label} onRemove={clearFilter(chip.key)} />
        ))}
        {hasFilters && (
          <button type="button" className="btn-link" onClick={() => show({})}>
            Clear filters
          </button>
        )}
        <div className="toolbar-end">
          <button type="button" className="btn" aria-pressed={expanded} onClick={() => setExpanded((v) => !v)}>
            <ColumnsIcon /> {expanded ? 'Fewer columns' : 'Expand'}
          </button>
          <div className="scroll-arrows" role="group" aria-label="Scroll the table sideways">
            <button
              type="button"
              className="btn btn-icon"
              onClick={() => side.scroll(-1)}
              disabled={!side.left}
              aria-label="Scroll the table left"
              title="Scroll left"
            >
              <ChevronLeftIcon size={18} />
            </button>
            <button
              type="button"
              className="btn btn-icon"
              onClick={() => side.scroll(1)}
              disabled={!side.right}
              aria-label="Scroll the table right"
              title="Scroll right"
            >
              <ChevronRightIcon size={18} />
            </button>
          </div>
        </div>
      </div>

      {jobs.error && <SectionError what="the jobs" error={jobs.error} onRetry={jobs.reload} />}

      <div
        ref={side.ref}
        className={`table-wrap ${side.left || side.right ? 'overflows' : ''} ${side.left ? 'scrolled' : ''} ${jobs.loading ? 'is-loading' : ''}`}
      >
        <table className={`data-table jobs-table ${expanded ? 'expanded' : ''}`}>
          <thead>
            <tr>
              <th className="row-index" scope="col" aria-label="Index">#</th>
              <th scope="col">Job</th>
              <th scope="col">Experience</th>
              <th scope="col">Found on</th>
              <th scope="col">Posted</th>
              {CONTACT_COLUMNS.map(hrHead)}
              {expanded && (
                <>
                  <th scope="col">Salary</th>
                  <th scope="col">Skills</th>
                  <th scope="col">Found by us</th>
                  {EXTRA_COLUMNS.map(hrHead)}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {data?.items.map((loaded, index) => {
              const job = savedRows[loaded._id] ?? loaded;
              return (
                <JobRow
                  rowNumber={(data.page - 1) * data.pageSize + index + 1}
                  key={job._id}
                  job={job}
                  courseName={lockedCourse ? undefined : courseName[job.course]}
                  expanded={expanded}
                  onOpen={setDetail}
                  mayEdit={mayEdit}
                  editing={editingCell?.jobId === job._id ? editingCell.column : null}
                  onEdit={(column) => setEditingCell(column ? { jobId: job._id, column } : null)}
                  onReview={mayEdit ? (job) => setReview({ job }) : undefined}
                  onSaved={onSaved}
                />
              );
            })}
          </tbody>
        </table>
        {data && data.total === 0 && <p className="empty">No jobs match these filters.</p>}
      </div>

      {detail && (
        <JobDetailsModal
          job={savedRows[detail._id] ?? detail}
          courses={courses}
          saved={savedRows}
          onClose={() => setDetail(null)}
          onSaved={onSaved}
          onOpenJob={(job) => setDetail(savedRows[job._id] ?? job)}
        />
      )}

      {adding && (
        <AddJobForm
          courses={courses}
          defaultCourse={lockedCourse}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdded((n) => n + 1);
            onAdded?.();
          }}
          onOpenJob={(job) => setDetail(savedRows[job._id] ?? job)}
        />
      )}

      {data && data.total > 0 && (
        <div className="pager">
          <span>
            {formatNumber((data.page - 1) * data.pageSize + 1)}–{formatNumber(Math.min(data.page * data.pageSize, data.total))} of{' '}
            {formatNumber(data.total)}
          </span>
          <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
            Previous
          </button>
          <button type="button" className="btn btn-sm" disabled={page >= data.pages} onClick={() => goToPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </section>
    </>
  );
}
