'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchJob, JOB_NOT_STORED, OFFLINE, useApi, type QueryParams } from '@/lib/api';
import { contactSourceClass } from '@/lib/contactSource';
import { hasStudent, outcomeKey } from '@/lib/performance';
import type { Course, Job, OpeningContact } from '@/lib/types';
import { useFollowUps } from '@/lib/useFollowUps';
import type { Opening } from './ContactList';
import { formatDateTime } from '@/lib/format';
import type { RemarkEntry } from '@/lib/types';
import { FollowUps, RemarkLog } from './FollowUpControls';
import { CloseIcon, MailIcon, PhoneIcon } from './Icons';
import { CopyButton } from './JobDetailsModal';
import RetryCalls from './RetryCalls';
import StarContact from './StarContact';

type Review = { job?: Job } | null;
type Field = OpeningContact['field'];
const progress = (rows: OpeningContact[]) => rows.filter(hasStudent).length + ' of ' + rows.length;

type PastAssignment = {
  student: string;
  assignedAt?: string;
  assignedBy?: { name?: string; email: string };
  endedAt: string;
  history: RemarkEntry[];
};

function PreviousAssignments({ row }: { row: OpeningContact }) {
  const [open, setOpen] = useState(false);
  const past = useApi<PastAssignment[]>('assignment-history', {
    job: row.job.id, field: row.field, key: row.key,
  }, { skip: !open });
  return (
    <details className="assignment-history" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Past assignments</summary>
      {past.error ? <button className="btn btn-sm" onClick={past.reload}>Retry history</button>
        : past.loading ? 'Loading...' : past.data?.length ? past.data.map((item, i) => (
          <div key={i}>
            <strong>{item.student}</strong>
            {item.assignedAt && <small>Assigned {formatDateTime(item.assignedAt)} by {item.assignedBy?.name || item.assignedBy?.email}</small>}
            <small>Ended {formatDateTime(item.endedAt)}</small>
            {item.history.length
              ? <RemarkLog field={row.field} history={item.history} label={item.student} />
              : <small>No review recorded</small>}
          </div>
        )) : 'No archived assignments.'}
    </details>
  );
}

export default function OpeningContacts({ courses, params, review, onReview, onAssigned, onOpen }: {
  courses: Course[];
  params: QueryParams;
  review: Review;
  onReview: (review: Review) => void;
  onAssigned: (id: string, names: string[]) => void;
  onOpen: (job: Job) => void;
}) {
  const contacts = useApi<{ rows: OpeningContact[]; students: string[] }>('opening-contacts', params);
  const [hidden, setHidden] = useState(false);
  const [opening, setOpening] = useState<Opening | null>(null);
  const [retryRevision, setRetryRevision] = useState(0);
  const [field, setField] = useState<Field | null>(null);
  const [limit, setLimit] = useState(25);
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef(false);
  const titleId = useId();
  const listId = useId();
  const { rows, students, saves, save } = useFollowUps(contacts.data, (row, op, names) => {
    if (names) onAssigned(row.job.id, names);
    if ('status' in op) setRetryRevision((n) => n + 1);
  }, 'opening-outcomes');

  useEffect(() => {
    setField(null);
    setLimit(25);
    if (review && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [review]);

  const openJob = async (id: string, ref: OpeningContact['job']) => {
    setOpening({ id, problem: '' });
    try {
      const job = await fetchJob(ref.id, ref.set);
      if (!job) return setOpening({ id, problem: JOB_NOT_STORED });
      setOpening(null);
      onOpen(job);
    } catch {
      setOpening({ id, problem: OFFLINE });
    }
  };
  const scoped = review?.job ? rows.filter((r) => r.job.id === review.job?._id) : rows;
  const groups = { phone: scoped.filter((r) => r.field === 'phone'), email: scoped.filter((r) => r.field === 'email') };
  const active = field ?? (groups.phone.length ? 'phone' : 'email');
  const shown = groups[active];
  const assigned = rows.filter(hasStudent).length;

  return (
    <>
      <RetryCalls key={retryRevision} endpoint="opening-retries" courses={courses} opening={opening} onOpenJob={openJob} />
      {!hidden && contacts.data && !contacts.error && !contacts.loading && createPortal(
        <div className="assignment-band">
          <button type="button" onClick={() => onReview({})} aria-haspopup="dialog">
            <span aria-live="polite">{assigned} of {rows.length} contacts assigned</span>
            <progress value={assigned} max={rows.length || 1} aria-label="Assigned contacts" />
          </button>
          <button type="button" aria-label="Hide assignment progress" onClick={() => setHidden(true)}><CloseIcon size={16} /></button>
        </div>, document.body,
      )}
      {review && (
        <dialog
          className="job-modal assignment-modal"
          ref={dialog}
          aria-labelledby={titleId}
          onClose={() => onReview(null)}
          onPointerDown={(event) => { backdropPress.current = event.target === event.currentTarget; }}
          onClick={(event) => {
            if (backdropPress.current && event.target === event.currentTarget) event.currentTarget.close();
          }}
        >
          <section className="card opening-review">
            <div className="opening-review-head">
              <strong id={titleId}>{review.job ? review.job.company + ' · ' + review.job.title : 'All matching openings'}</strong>
              {review.job && <button className="btn btn-sm" onClick={() => onReview({})}>All contacts</button>}
              <button autoFocus type="button" className="btn btn-sm" onClick={() => dialog.current?.close()}><CloseIcon size={14} /> Close</button>
            </div>
            {contacts.error ? (
              <p>Could not load contacts. <button className="btn btn-sm" onClick={contacts.reload}>Try again</button></p>
            ) : contacts.loading ? <p>Loading contacts…</p> : (
              <>
                <div className="opening-review-tabs">
                  {(['phone', 'email'] as const).map((key) => (
                    <button key={key} type="button" aria-pressed={active === key} className={active === key ? 'btn btn-primary' : 'btn'}
                      onClick={() => { setField(key); setLimit(25); }}>
                      {key === 'phone' ? <><PhoneIcon /> Phones</> : <><MailIcon /> Emails</>} · {progress(groups[key])} assigned
                    </button>
                  ))}
                </div>
                <span className="muted">Choose a student for each contact. Once assigned, record DNP, CV shared or another result beside their name. Use Others for notes.</span>
                <datalist id={listId}>{students.map((name) => <option key={name} value={name} />)}</datalist>
                <div className="opening-review-list" key={(review.job?._id ?? 'all') + active}>
                  <table>
                    <thead><tr><th className="row-index" scope="col" aria-label="Index">#</th><th>Contact</th><th>Opening</th><th>Student &amp; remarks</th></tr></thead>
                    <tbody>
                      {shown.slice(0, limit).map((row, index) => (
                        <tr key={outcomeKey(row)}>
                          <td className="row-index">{index + 1}</td>
                          <td>
                            <StarContact jobId={row.job.id} field={row.field} value={row.value} starredContact={row.starredContact}>
                              <span className={'perf-value ' + contactSourceClass(row.foundBy)}>{row.value}</span>
                            </StarContact>
                            <CopyButton value={row.value} what={row.field === 'phone' ? 'phone number' : 'email'} />
                            <PreviousAssignments key={row.outcomes.map((o) => o.student).join('|')} row={row} />
                            {row.assignedByOpening && !row.outcomes.some((o) => o.student) && <small>Counted as assigned via opening</small>}
                          </td>
                          <td><strong>{row.job.company}</strong><small>{row.job.title}</small></td>
                          <td><FollowUps row={row} listId={listId} save={saves[outcomeKey(row)]} onChange={(op) => save(row, op)} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!shown.length && <p className="empty">No {active === 'phone' ? 'phone numbers' : 'emails'} in these openings.</p>}
                  {shown.length > limit && <button className="btn" onClick={() => setLimit(limit + 25)}>Show more ({shown.length - limit} remaining)</button>}
                </div>
              </>
            )}
          </section>
        </dialog>
      )}
    </>
  );
}
