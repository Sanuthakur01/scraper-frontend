import type { RemarkStatus } from './types';
import type { FeedCourse } from './useHotFeed';

export interface Assignment {
  id: string;
  post: string;
  position: string;
  company: string;
  hrName: string;
  closed: boolean;
  view: 'filtered' | 'nonfiltered';
  courses: FeedCourse[];
  field: 'phone' | 'email';
  key: string;
  value: string;
  student: string;
  staff: string;
  assignedAt: string;
  endedAt: string | null;
  endedBy: string;
  history: {status: RemarkStatus; note: string; by: string; at: string}[];
}

export type FeedReport = { from: string; to: string; updatedAt: string; rows: Assignment[] };
export const latest = (r: Assignment) => r.history.at(-1);
export const contactId = (r: Assignment) => r.field + ':' + r.key;
export const pairId = (r: Assignment) => r.student.trim().toLowerCase() + ':' + contactId(r);
export const needsFeedback = (r: Assignment) => !r.endedAt && !latest(r)?.status;
export const shared = (r: Assignment) => latest(r)?.status === 'cv-shared';
export const postLink = (r: Assignment) => 'https://www.linkedin.com/feed/update/urn:li:activity:' + r.post + '/';

export function totals(rows: Assignment[]) {
  const active = rows.filter(r => !r.endedAt);
  const pending = active.filter(needsFeedback);
  const phones = active.filter(r => r.field === 'phone').length;
  const reviewed = active.length - pending.length;
  const unique = (get: (r: Assignment) => string) => new Set(active.map(get)).size;
  return {
    active, phones, emails: active.length - phones, reviewed, pending,
    removed: rows.length - active.length, cv: active.filter(shared).length,
    students: unique(r => r.student.trim().toLowerCase()), contacts: unique(contactId),
    posts: unique(r => r.post), pairs: unique(pairId),
    donePending: pending.filter(r => r.closed).length,
    pendingPhones: pending.filter(r => r.field === 'phone').length,
    completion: active.length ? 100 * reviewed / active.length : 0,
  };
}

// Compute the overall totals directly so a student or contact in both sets counts once.
export function reportSummary(rows: Assignment[]) {
  return {
    all: totals(rows),
    filtered: totals(rows.filter(r => r.view === 'filtered')),
    nonfiltered: totals(rows.filter(r => r.view === 'nonfiltered')),
  };
}

// Each assignment contributes to just one row per breakdown, including
// combined course labels for multi-role posts.
export function breakdown(rows: Assignment[], label: (r: Assignment) => string) {
  const groups = new Map<string, Assignment[]>();
  for (const r of rows) {
    if (r.endedAt) continue;
    const key = label(r);
    const group = groups.get(key);
    if (group) group.push(r);
    else groups.set(key, [r]);
  }
  return [...groups].map(([name, members]) => ({ name, ...totals(members) }))
    .sort((a,b) => b.pending.length - a.pending.length || b.active.length - a.active.length || a.name.localeCompare(b.name));
}
