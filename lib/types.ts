export interface StarredContact { field: 'phone' | 'email'; key: string }

// Shapes of the Express API responses (server/src/api/routes.js).

import type { DataView } from './dataView';

export type CourseId = 'data-analyst' | 'data-science' | 'data-engineering' | 'production-support';

export interface Course {
  id: CourseId;
  name: string;
}

export type CourseCounts = Partial<Record<CourseId, number>>;

export interface LastRun {
  startedAt: string;
  finishedAt?: string;
  status: 'running' | 'success' | 'partial' | 'failed';
  totals?: Record<string, number>;
  failedSearches: string[];
}

export interface Meta {
  courses: Course[];
  platforms: string[];
  cities: string[];
  scheduleLabel: string;
  filters: { experience: { min: number; max: number | null }; excludedCompanies: string[] }; // max null: no upper limit
  lastRun: LastRun | null;
  aiEnabled?: boolean; // IJF AI is set up on the server
  dataDays: { first: string | null; last: string }; // the oldest and newest IST day with stored jobs
  demo: boolean;
}

export interface Summary {
  productionSre?: { current: number; previous: number }; // distinct Production Support or SRE openings
  days: number;
  anchor: string;
  from: string; // the period's first and last IST day (both included)
  to: string;
  current: CourseCounts;
  previous: CourseCounts;
  comparable?: boolean; // the period before was collected every day too (else previous is {})
  withHrDetails?: CourseCounts; // of current, the jobs with HR details (the job list's hr=some; the rest hr=none)
}

export interface PlatformRow {
  platform: string;
  byCourse: CourseCounts;
  total: number;
}

export interface PlatformsResponse {
  days: number;
  anchor: string;
  multiPlatform: number; // jobs listed on two or more platforms (each counted once)
  platforms: PlatformRow[];
}

export type TrendPoint = { day: string } & Record<CourseId, number>;

export interface TrendsResponse {
  days: number;
  anchor: string;
  series: TrendPoint[];
  backfilledBefore: string | null; // days before this came from a one-off backfill (may be incomplete)
}

export interface NamedCount {
  name: string;
  count: number;
  byCourse?: CourseCounts; // the same count per course (the dashboard's top companies and cities)
}

export interface InsightsResponse {
  days: number;
  anchor: string;
  total: number;
  companies: NamedCount[];
  cities: NamedCount[];
  experience: Record<string, number>;
  experienceByCourse?: Record<string, CourseCounts>; // each experience level's jobs per course
  skills: Partial<Record<CourseId, NamedCount[]>>;
}

export type PostingAgeBucket = 'day' | '3days' | 'week' | 'month' | 'older' | 'unknown';

// GET /api/course/:id — everything about one course's new jobs in the period.
export interface CourseDetailResponse {
  course: Course;
  days: number;
  anchor: string;
  total: number;
  previous: number;
  platforms: { platform: string; counted: number; listed: number }[];
  multiPlatform: number;
  postingAge: Partial<Record<PostingAgeBucket, number>>;
  experience: Record<string, number>;
  salaryShown: number;
  companies: NamedCount[];
  cities: NamedCount[];
  skills: NamedCount[];
  freshness: {
    lastRefreshed: string | null;
    firstFoundInView: string | null;
    lastFoundInView: string | null;
    oldestKept: string | null;
    storedTotal: number;
    retentionDays: number;
  };
}

// One skill the course doesn't teach yet (counts are of `named` postings, see server/src/skillGaps.js).
export interface SkillGap {
  skill: string;
  asking: number; // postings that name it
  gained: number; // postings where it is the only named skill not taught: teaching it covers them
  coveredAfter: number; // coveredNow + gained
}

// Adding skills one after another (server/src/skillGaps.js skillPlan).
export interface SkillPlan {
  ladder: { skill: string; added: number; total: number }[]; // total: postings newly matched so far
  maxAdd: number; // jobs missing more untaught skills than this are out of reach
  jobs: PlanJob[]; // the jobs within reach, with the skills each one is missing
}

export interface PlanJob {
  id: string;
  title: string;
  company: string;
  cities: string[];
  platform: string;
  url: string;
  missing: string[];
}

// GET /api/skill-gaps?course=&days=
export interface SkillGapsResponse {
  course: Course;
  days: number;
  anchor: string;
  teaches: string[]; // the course's skills (server/src/config/courses.js)
  postings: number; // the course's new postings in the period (same as its tile)
  named: number; // of those, postings naming at least one tracked skill
  coveredNow: number; // named postings whose every named skill is taught
  skills: SkillGap[];
  plan: SkillPlan;
  trackedSkillCount: number;
  source: { platforms: string[]; firstSeenFrom: string | null; firstSeenTo: string | null; lastRefreshed: string | null };
}

export interface Job {
  isSre?: boolean; // uses the server's SRE title rules
  starredContact?: StarredContact | null;
  _id: string;
  title: string;
  company?: string;
  course: CourseId;
  cities?: string[];
  experienceMin?: number | null;
  experienceMax?: number | null;
  experienceText?: string;
  experienceBand?: string;
  salaryText?: string;
  skills?: string[];
  postedAt?: string | null;
  firstSeenAt: string;
  primaryPlatform: string;
  platforms: string[];
  links: Record<string, string>;
  contact: JobContact;
  leftOutBy?: LeftOutReason; // Non-filtered jobs only: why our filters leave it out
  sameCompany?: SameCompany; // only when the company's other jobs have something to say (server sameCompany.js)
  addedBy?: AddedBy; // added by hand by the team (its platform is TEAM_PLATFORM); missing: found by the scraper
}

// Who added a job by hand (an opening the scraper missed), and when. email: only on the Jobs added by the team page
// (GET /api/added-jobs); the job lists (/api/jobs and the like) are public, so they send the name alone.
export interface AddedBy {
  email?: string;
  name: string;
  at: string;
}

// What the same company's other jobs (kept and left out, however its name is spelled) say about a job.
export interface SameCompany {
  earlier: number; // its jobs first found on an earlier day than this one: "Hiring again" when 1 or more
  firstAt: string | null; // when the first of them was found
  hr: KnownHr | null; // this job has no HR contact typed in: the one saved on another of its jobs ("Use this HR")
}
export interface KnownHr {
  id: string; // the job it is saved on
  set: 'filtered' | 'nonfiltered';
  title: string;
  cities: string[];
  firstSeenAt: string;
  hrNames: string[];
  hrProfiles: string[];
  phone: string; // as stored: several separated by commas
  email: string;
  foundBy: string;
  savedAt: string | null;
}

// extra-search: passes the keep rules, but it came from the extra searches (server config/courses.js).
export type LeftOutReason = 'big-company' | 'experience' | 'senior' | 'no-experience' | 'extra-search';

// GET /api/partners: employers with several openings in the last 90 days.
export interface Partner {
  contactSources?: Record<string, string>;
  key: string; // which jobs are this company's (companies/jobs?key=)
  name: string;
  openings: number;
  courses: Partial<Record<CourseId, number>>;
  cities: string[];
  lastPosted: string;
  phones: string[];
  emails: string[];
}

export interface PartnersResponse {
  days: number;
  minOpenings: number;
  from: string | null;
  to: string;
  jobs: number;
  partners: Partner[];
  lastRefreshed: string | null;
}

// One role's openings (role-jobs?role=sre): the period's jobs with that role's titles in the view's set
// (Filtered, Non-filtered with each one's leftOutBy, or All), newest first, a page at a time; total is the
// view's, filtered and nonFiltered each set's.
export interface RoleJobsResponse {
  role: { id: string; name: string };
  view: DataView;
  days: number;
  from: string;
  to: string;
  total: number;
  filtered: number;
  nonFiltered: number;
  previous?: number | null; // the same count for the period before; null when it can't be compared
  comparable?: boolean;
  page: number;
  pageSize: number;
  pages: number;
  items: Job[];
}

// One company's openings (companies/jobs): every spelling of its name, newest first. days: only those
// found in the last N days (null: every stored job). total can be more than the items sent.
export interface CompanyJobsResponse {
  key: string;
  name: string;
  days: number | null;
  total: number;
  items: Job[];
}

// The search box (search?q=): companies whose name matches, and jobs with a matching HR name, email or
// phone number, kept and left-out alike. kind: 'phone' (digits were typed), 'text', or 'short' (too little).
export type SearchField = 'phone' | 'email' | 'hrName';

export interface SearchCompany {
  key: string;
  name: string;
  openings: number; // kept jobs
  leftOut: number; // jobs the keep rules leave out
  courses: Partial<Record<CourseId, number>>;
  lastPosted: string | null;
}

export interface SearchContact {
  job: Job;
  set: 'filtered' | 'nonfiltered';
  matches: { field: SearchField; value: string }[];
  companyKey?: string; // the job's company's key (GET /companies/jobs?key=)
}

export interface SearchResponse {
  q: string;
  kind: 'short' | 'phone' | 'text';
  companies: SearchCompany[];
  moreCompanies: number;
  contacts: SearchContact[];
  moreContacts: boolean;
}

// Where a phone or email shown for a job came from: typed in on the dashboard, or written in the
// job posting (found by the collector). null = none.
export type ContactSource = 'manual' | 'posting' | null;

export interface JobContact {
  hrNames?: string[]; // the HR people's names (typed in; missing from a server older than this dashboard)
  hrProfiles?: string[]; // links to their profiles, e.g. LinkedIn (always http/https)
  foundBy?: string; // where the HR contact was found (ContactForm FOUND_BY); '' or missing: not said
  phone: string;
  phoneSource: ContactSource;
  email: string;
  emailSource: ContactSource;
  remarks: string;
  assignedTo: string[]; // students this job is assigned to (typed in on the dashboard)
  updatedAt: string | null; // when the typed-in details were last saved
}

// What PUT /api/jobs/:id/follow-up accepts: one box per phone number (up to MAX_CONTACT_ENTRIES) and per email
// (up to MAX_CONTACT_EMAILS); empty boxes are ignored. Nothing entered clears a field.
export interface FollowUpInput {
  hrName: string[]; // one box per HR person
  hrProfile: string[]; // one box per profile link
  foundBy: string; // where the HR contact was found ('' = not chosen): needed when HR contacts are added or changed
  phone: string[];
  email: string[];
  remarks: string;
  assignedTo: string[]; // one box per student
}

// A save also sends `base`: the details as the page showed them when editing started. The server then makes only
// this person's changes, on the job's details as they are now, so a page opened a while ago doesn't undo what
// others saved since (30 Nov 2026).
export interface FollowUpSave extends FollowUpInput {
  base: FollowUpInput;
}

export const MAX_CONTACT_ENTRIES = 10; // the server's MAX_ENTRIES (api/followUp.js): numbers, HR names, profile links
export const MAX_CONTACT_EMAILS = 20; // the server's MAX_EMAILS: emails (10 until 30 Nov 2026)
export const MAX_STUDENTS = 20; // the server's MAX_STUDENTS

export interface JobsResponse {
  days: number;
  anchor: string;
  page: number;
  pageSize: number;
  total: number;
  withContact: number; // of `total`, jobs with an HR phone, email or note
  pages: number;
  items: Job[];
}

export interface ApiState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  reload?: () => void; // fetch again (Try again after an error); from useApi
}

// GET /api/activity: who changed which job's HR details, and what changed (server/src/activity.js).
export type ActivityAction = 'added' | 'edited' | 'removed';

export interface ActivityChange {
  // contactStudent / contactRemark: the performance report's follow-up of one number or email (contact)
  field: 'hrName' | 'hrProfile' | 'phone' | 'email' | 'foundBy' | 'assignedTo' | 'remarks' | 'contactStudent' | 'contactRemark';
  change: ActivityAction;
  before: string[]; // the values before (notes: one value)
  after: string[];
  added: string[]; // lists: values that are new...
  removed: string[]; // ...and values that are gone
  // Which number or email (contactStudent / contactRemark); student: whose call a remark is about ('' : the
  // number's own, before anyone had it; missing: recorded before a number could go to several students).
  contact?: { field: 'phone' | 'email'; value: string; student?: string };
  known?: string[]; // phone / email: of the values added, the ones the same company's other jobs already had (copied)
}

export interface ActivityEntry {
  _id: string;
  at: string;
  actor: { userId: string; email: string; name?: string; role?: string | null };
  action: ActivityAction;
  via?: 'ai'; // made with IJF AI (confirmed by the person)
  job: { id: string; set?: 'filtered' | 'nonfiltered'; title?: string; company?: string; course?: CourseId };
  changes: ActivityChange[];
  copiedFrom?: { id: string; set?: 'filtered' | 'nonfiltered'; title?: string; company?: string }; // "Use this HR"
  newJob?: { url: string; newCompany?: boolean }; // the job was added by hand (newCompany: the first job of its company)
  removedJob?: { url: string }; // a job added by hand was removed
}

export interface ActivityResponse {
  items: ActivityEntry[];
  next: string | null; // pass as ?before= for the next page
  total?: number; // first page only: records matching the filters
  people?: { email: string; name: string; count: number }[]; // first page only: everyone who made changes
}

// GET /api/performance: one row per HR phone number or email a person added (server routes.js).
export type OpeningContact = Omit<PerformanceRow, 'actor' | 'record' | 'at'>;

export interface PerformanceRow {
  starredContact?: StarredContact | null;
  emailAssignments?: { key: string; assigned: boolean }[];
  assignedByOpening?: boolean;
  record: string; // the activity record it came from
  at: string;
  actor: { email: string; name?: string; role?: string | null };
  job: ActivityEntry['job'];
  field: 'phone' | 'email';
  value: string;
  key: string; // what the number/email is matched by (bare digits / lower case): rows of the same one share it
  companyKey?: string; // the job's company's key: the same company however it is spelled (Assign numbers' calling companies)
  cities?: string[]; // the job's cities (none for a job removed since; absent from a server before 7 Dec 2026)
  outcomes: ContactOutcome[]; // its follow-ups: one per student it was given to, the first given first
  foundBy?: string; // where it was found ("Apollo": the job's Found by when it was added); '' = not recorded
  copied?: boolean; // copied from the same company's other job: not a new contact (sent only with ?copies=1)
}

// The follow-up of one number or email with one student (PUT /api/outcomes): the student it was given to, and
// how their call went. A number can go to several students, each with remarks of their own: a new remark is
// added to the ones before (they stay); the latest counts.
export type RemarkStatus = 'dnp' | 'busy' | 'switched-off' | 'wrong' | 'not-person' | 'cv-shared' | 'no-openings' | 'expired' | 'other';
export interface RemarkEntry {
  status: RemarkStatus;
  note: string; // the words of an "Others" remark
  at: string | null; // null: not known (shown at once, before the server answered)
  by: { email: string; name?: string } | null;
}
export interface ContactOutcome {
  student: string; // '' = a remark made before anyone was given the number
  status: RemarkStatus | ''; // the latest remark
  note: string; // the words of an "Others" remark
  history?: RemarkEntry[]; // every remark, oldest first (absent from a server older than 23 Nov 2026)
  updatedAt: string | null;
  updatedBy: { email: string; name?: string } | null;
}

// A CV shared, as GET /performance counts them for the points: the first time a student's call on a number or
// email got the remark "CV shared", in the period (by when the remark was recorded, not when the number was
// added). finder: who added the number to the job, whose points it is (null: from the job post, copied from the
// company's earlier job, or from before the record began: nobody's).
export interface CvSharedEvent {
  foundBy?: string;
  at: string;
  by: { email: string; name: string }; // who recorded the remark
  student: string; // whose call ('' : a remark from before anyone had the number)
  job: ActivityEntry['job'];
  companyKey?: string; // the job's company's key, as PerformanceRow's (absent from a server older than 30 Nov 2026)
  field: 'phone' | 'email';
  value: string;
  key: string;
  finder: { email: string; name?: string; role?: string | null } | null;
  addedAt: string | null; // when the number was added to the job
}

export interface PerformanceResponse {
  openingsByCourse?: Record<string, number>;
  days: number;
  cvShared?: CvSharedEvent[]; // the CVs shared in the period, for the points (absent from a server older than 26 Nov 2026)
  points?: { phone: number; email: number; cvShared: number }; // what each activity scores (lib/performance.ts POINTS)
  from: string; // IST days, both included
  to: string;
  since: string | null; // when the activity record began
  rows: PerformanceRow[]; // newest first
  truncated: boolean;
  students: string[]; // every student name used so far, to suggest
}

// The Review board (GET /review): each HR number or email given to a student, with feedback recorded, or added
// to a job by the team, in the period (people's work: the days end today).
export interface ReviewPerson {
  email: string;
  name: string;
}
// One number or email with one student it was given to (a number can go to several), or with no student: a
// number the team added that nobody has yet, or a remark made on it before anyone was given it.
// One of the openings a number is at on the Review board (the same number at a company's openings for a course,
// added to them the same day, is one number): the job, with its cities.
export interface ReviewOpening {
  id: string;
  set?: 'filtered' | 'nonfiltered';
  title?: string;
  company?: string;
  course?: CourseId;
  cities: string[];
}
export interface ReviewRow {
  companyKey?: string; // canonical company group; unnamed/confidential companies stay per-job
  companyHasAssignments?: boolean; // any contact ever assigned, across all jobs and dates
  starredContact?: StarredContact | null;
  foundBy?: string;
  id: string; // the number and the student (lower case): unique
  contact: string; // the number: its rows share it
  student: string; // '' = no student
  withStudents: number; // how many students have the number now (at any of its openings)
  job: { id: string; set?: 'filtered' | 'nonfiltered'; title?: string; company?: string; course?: CourseId };
  // The openings the student's calls on the number are at (a remark is saved at each), `job` first; absent from a
  // server before 7 Dec 2026 (then one: the job).
  openings?: ReviewOpening[];
  field: 'phone' | 'email';
  value: string; // as written
  key: string;
  // Who found it: the person who added it to the job ('team'), copied from the same company's other job ('copy'),
  // the job post ('post'), or before the activity record began ('earlier').
  found: { source: 'team' | 'copy' | 'post' | 'earlier'; by: ReviewPerson | null };
  added: { at: string; by: ReviewPerson } | null; // added to the job by the team in the period
  // The latest time it was given to the student up to the period's end (inPeriod: in the period itself); null:
  // taken back since, or given before the record began.
  given: { at: string; by: ReviewPerson; student: string; inPeriod: boolean } | null;
  // The feedback on the student's call recorded in the period (the latest); hours: since it was given to them
  // (null: not given before it).
  feedback: { at: string; by: ReviewPerson; label: string; status: RemarkStatus; note: string; hours: number | null } | null;
  // The student's follow-up today (null: none): the latest remark, and all of them, oldest first.
  now: { student: string; status: RemarkStatus | ''; note: string; history?: RemarkEntry[] } | null;
}
export interface ReviewResponse {
  days: number;
  from: string; // IST days, both included
  to: string;
  since: string | null; // when the activity record began
  rows: ReviewRow[]; // the latest first
  truncated: boolean;
}

// ---------- Interviews (GET /api/interviews: from the LMS's "Today's Interviews" since 11 Nov 2026, the staff's
// interview sheet before; source says which) ----------

export interface Interview {
  id: string; // the LMS's id; from the sheet: its tab and row ("OCTOBER 2026!27")
  date: string; // IST day
  course: CourseId | null; // from the block's course row (PS, DA, DS, DE)
  name: string; // the student, as written in the sheet
  time: string; // as written ("4:00 PM", "ANYTIME")
  minutes: number | null; // the time in minutes from midnight; null: no time
  company: string;
  round: string; // "R-01", "HR ROUND", "ASSESSMENT"…
  roundGroup: string; // the round for the filter: "Round 1" (R-01), "Assessment" (any spelling), "HR"…; '' when blank
  room: string; // a room number ("106") or a city ("HYDERABAD"), as written
  status: string; // written after the row ("PLACED", "RESCHEDULED FOR TOMORROW"), else ''
  placed: boolean;
  rescheduled: boolean; // moved to another time: listed, but not counted as an interview that day
  cancelled?: boolean; // called off ("CANCELLED"): listed, but not counted either
}
// An interview that doesn't go ahead that day: listed and marked, never counted.
export const notHeld = (i: Interview) => i.rescheduled || Boolean(i.cancelled);
export interface InterviewsResponse {
  days: number;
  from: string; // IST days, both included
  to: string;
  source?: 'lms' | 'sheet'; // where they come from: the LMS database (always current) or the interview sheet
  configured: boolean; // false: the sheet isn't connected on the server
  missing?: string[]; // when not connected: the server's empty settings, by name ("GOOGLE_PRIVATE_KEY")
  startedAt?: string; // when not connected: when the server last started (settings added later need a restart)
  items: Interview[]; // the latest day first, each day by time
  readAt: string | null; // when the sheet was last read
  error: string | null; // the latest reading failed (items are from the one before)
}

// ---------- Incoming calls (GET/POST /api/incoming-calls): HR calls to our students, logged by the team ----------

export type CallSource = 'naukri' | 'linkedin' | 'indeed' | 'glassdoor' | 'referral' | 'other';
export type CallOutcome = 'interview' | 'cv-shared' | 'call-back' | 'not-interested' | 'not-eligible' | 'other';
// A job a call is linked to (the opening it was about, or the one that has its number).
export interface CallJobRef {
  id: string;
  set: 'filtered' | 'nonfiltered';
  title: string;
}
export interface IncomingCall {
  id: string;
  at: string; // when the call came
  phone: string; // the HR's number, as written
  hrName: string;
  email: string;
  company: string;
  companyKey: string;
  inPortal: boolean; // the company is in our HR database (has stored jobs)
  job: (CallJobRef & { course: CourseId | '' }) | null; // the opening it was about
  course: CourseId;
  student: string; // who got the call ('' = not said)
  source: CallSource | '';
  outcome: CallOutcome | '';
  note: string;
  // The HR number in our HR database: added to the opening by this call, or already on a job; problem: why it
  // couldn't be added. null: not in it (no opening chosen, a new number).
  number: { added: boolean; job?: CallJobRef & { company: string }; problem?: string } | null;
  createdAt: string;
  createdBy: { email: string; name?: string } | null;
}
export interface IncomingCallsResponse {
  days: number;
  from: string;
  to: string;
  since: string | null; // when the first call was logged
  items: IncomingCall[]; // newest first
  truncated: boolean;
  students: string[]; // every student name used so far, to suggest
}
// What POST /api/incoming-calls takes.
export interface IncomingCallInput {
  at?: string;
  phone: string;
  hrName: string;
  email: string;
  company: string;
  jobId: string; // '' = none chosen
  course: CourseId | '';
  student: string;
  source: CallSource;
  outcome: CallOutcome | '';
  note: string;
  addToJob: boolean;
}
// GET /api/incoming-calls/hot: the companies in our HR database that called a student lately, and their numbers
// and emails added in the last 30 days (rows as in the Performance report).
export interface HotCompany {
  key: string;
  name: string;
  calls: number;
  lastAt: string;
  students: string[];
}
export interface HotCompaniesResponse {
  days: number;
  companies: HotCompany[];
  rows: PerformanceRow[];
}

// ---------- Jobs added by the team (/api/added-jobs): openings the scraper missed, added by hand ----------

// What POST /api/added-jobs takes. The HR boxes are optional (Found by is needed with any of them).
export interface AddedJobInput {
  company: string;
  title: string;
  url: string;
  course: CourseId;
  location?: string;
  experience?: string;
  hrName?: string[];
  hrProfile?: string[];
  phone?: string[];
  email?: string[];
  foundBy?: string;
}

// A job already stored that a new one may be (the same posting, or the same title at the same company).
export interface AddedJobMatch {
  _id: string;
  set: 'filtered' | 'nonfiltered';
  title: string;
  company: string;
  cities: string[];
  firstSeenAt: string;
  leftOutBy?: LeftOutReason;
  addedBy?: AddedBy;
}

// GET /api/added-jobs/check: what the server makes of the job as typed so far (each part only from what was given).
export interface AddedJobCheck {
  course: CourseId | null; // from the job title (null: no title, or no course matches it)
  site: 'LinkedIn' | 'Naukri' | 'Indeed' | 'Glassdoor' | null; // the job site the link is a listing of
  set: 'filtered' | 'nonfiltered';
  leftOutBy: 'big-company' | 'experience' | 'senior' | null; // why it will be saved under Non-filtered
  experience: { min: number; max: number | null } | null; // as read from the experience typed
  experienceUnreadable: boolean; // experience was typed, but can't be read
  knownCompany: boolean; // the company has jobs in our HR database
  duplicate: AddedJobMatch | null; // the same posting is stored already: it can't be added again
  similar: AddedJobMatch[]; // the same title at the same company in the last 30 days, newest first (up to 5)
}

// A job added by hand, in the set it is stored in.
export type AddedJob = Job & { set: 'filtered' | 'nonfiltered' };

// POST /api/added-jobs: the job as saved. known: the HR numbers and emails typed with it that the company's other
// jobs already had: saved, but not counted on the leaderboard again (missing: none).
export interface AddedJobSaved {
  job: Job;
  set: 'filtered' | 'nonfiltered';
  known?: { phone: string[]; email: string[] };
}

// GET /api/added-jobs?days= (or ?from=&to=): the jobs added by hand in the period (IST days ending today).
export interface AddedJobsResponse {
  from: string;
  to: string;
  total: number;
  filtered: number;
  nonfiltered: number;
  withHr: number; // added with HR details typed in
  people: { email: string; name: string; count: number }[]; // who added them, the most first
  items: AddedJob[]; // the latest added first (at most 500)
}

// ---------- IJF AI (/api/chat…) ----------

export type ChatPeriod = { days?: number; from?: string; to?: string };

// Cards shown beside an answer, with the real data (contacts included: they never go to the AI).
export interface ChatJobsCard {
  type: 'jobs';
  total: number;
  withHrDetails: number;
  period: ChatPeriod;
  view: DataView;
  items: { id: string; title: string; company: string; course: CourseId; cities: string[]; set: 'filtered' | 'nonfiltered' }[];
  links: { label: string; href: string; view: DataView }[];
}
export interface ChatContactsCard {
  type: 'contacts';
  jobs: {
    foundBy?: string;
    primaryPlatform?: string;
    id: string;
    title: string;
    company: string;
    course: CourseId;
    set: 'filtered' | 'nonfiltered';
    hrNames: string[];
    hrProfiles: string[];
    phones: string[];
    emails: string[];
    fromPost: { phone: boolean; email: boolean };
    students: string[];
  }[];
}
export interface ChatFollowUpsCard {
  type: 'followups';
  total: number;
  items: { foundBy?: string; jobId: string; job: string; company: string; course: CourseId; field: 'phone' | 'email'; contact: string; student: string; remark: string; addedBy: string; addedAt: string }[];
}
export type ChatCard = ChatJobsCard | ChatContactsCard | ChatFollowUpsCard;

// A change IJF AI proposed, done only when the person clicks Confirm.
export interface ChatAction {
  id?: string; // set once the answer is saved
  type: 'add-hr-details' | 'set-follow-up';
  summary: string;
  status: 'pending' | 'done' | 'failed' | 'cancelled';
  error?: string;
}

export interface ChatMessage {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  at?: string;
  cards: ChatCard[];
  actions: ChatAction[];
  feedback?: 'up' | 'down' | '';
  error?: string;
  pending?: boolean; // still being answered
  status?: string; // what it is looking up now
  retry?: string; // the question, when it can be asked again (the answer was cut off)
}

export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface ChatReminder {
  id: string;
  text: string;
  href?: string;
  ask: string;
}

export interface ChatUsage {
  since: string;
  model: string;
  people: { email: string; questions: number; promptTokens: number; completionTokens: number; activeDays: number; up: number; down: number }[];
  briefings: { count: number; promptTokens: number; completionTokens: number };
}
