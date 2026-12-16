'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { ApiError, sendJson } from '@/lib/api';
import type { ReviewRow } from '@/lib/types';
import styles from './ReviewAssignment.module.css';
import { useWorkingOn } from '@/lib/openingPresence';
import WorkingStatus from './WorkingStatus';

// An additive assignment: the existing students and their remarks are never sent back or replaced.
export default function ReviewAssignment({ row, students, onAssigned }: {
  row: ReviewRow;
  students: string[];
  onAssigned: (student: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [student, setStudent] = useState('');
  const [saving, setSaving] = useState(false);
  useWorkingOn(row.openings?.map((opening) => opening.id) ?? row.job.id, open || saving);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const another = Boolean(row.student || row.withStudents);

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = student.replace(/\s+/g, ' ').trim();
    if (!name || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    const body = {
      job: row.job.id,
      ...(row.openings && row.openings.length > 1 ? { jobs: row.openings.map((opening) => opening.id) } : {}),
      field: row.field,
      value: row.value,
      student: name,
      add: true,
    };
    try {
      try {
        await sendJson('outcomes', 'PUT', body);
      } catch (err) {
        // Match the Assign numbers page: the same student at a different opening requires confirmation.
        if (!(err instanceof ApiError && err.body?.code === 'already-has')) throw err;
        if (!window.confirm(`${err.message}\n\nGive it to them again?`)) return;
        await sendJson('outcomes', 'PUT', { ...body, again: true });
      }
      setStudent('');
      setOpen(false);
      onAssigned(name);
    } catch (err) {
      setError(`Not assigned: ${err instanceof Error ? err.message : 'Please try again.'}`);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <div className={styles.assignment}>
      {open && <WorkingStatus jobId={row.job.id} />}
      <button
        type="button"
        className="btn btn-sm"
        aria-expanded={open}
        aria-controls={`${id}-form`}
        aria-label={`Assign ${row.value} to ${another ? 'another' : 'a'} student`}
        disabled={saving}
        onClick={() => { setOpen(!open); setError(''); }}
      >
        {another ? '+ Assign another student' : '+ Assign a student'}
      </button>
      {open && (
        <form id={`${id}-form`} className={styles.form} onSubmit={assign} aria-busy={saving}>
          <label htmlFor={`${id}-student`}>Student name</label>
          <input
            id={`${id}-student`}
            className="followup-input student-input"
            list={`${id}-students`}
            value={student}
            onChange={(event) => setStudent(event.target.value)}
            placeholder="Search student names"
            maxLength={60}
            autoComplete="off"
            autoFocus
            required
            disabled={saving}
          />
          <datalist id={`${id}-students`}>
            {students.map((name) => <option key={name.toLowerCase()} value={name} />)}
          </datalist>
          <span className={styles.hint}>Student name only. Add the review after assigning.</span>
          <div className={styles.actions}>
            <button type="submit" className="btn btn-sm btn-primary" disabled={saving || !student.trim()}>
              {saving ? 'Assigning…' : 'Assign'}
            </button>
            <button type="button" className="btn btn-sm" disabled={saving} onClick={() => { setOpen(false); setStudent(''); setError(''); }}>
              Cancel
            </button>
          </div>
          {error && <span className="review-sub review-problem" role="alert">{error}</span>}
        </form>
      )}
    </div>
  );
}
