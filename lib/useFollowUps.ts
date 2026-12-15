'use client';

import { useMemo, useRef, useState } from 'react';
import { ApiError, sendJson } from './api';
import { applyFollowUp, withEmailAssignments, followUpBody, outcomeKey, targetsOf, type FollowUpOp } from './performance';
import type { ContactOutcome, OpeningContact } from './types';

export type SaveState = { state: 'saving' | 'saved' | 'error'; message?: string };

type Waiting = { id: number; op: FollowUpOp };
type Entry = { confirmed: ContactOutcome[]; waiting: Waiting[] }; // the server's last answer, and the changes still on their way
type Answer = { assignedTo?: string[]; outcomes: ContactOutcome[]; jobs?: Record<string, { outcomes: ContactOutcome[] }> };

// The follow-ups of GET /performance's numbers and emails, with the changes made on this page since it loaded:
// shown at once, before the server answers. A number's saves go one after another, in the order they were made,
// and what it shows is the server's last answer with the changes still on their way on top (one refused is just
// left out). Loading the report again starts from what the server has. Used by the Performance report and the
// Assign numbers page. onSaved: called once the server has taken a change (e.g. to count a CV shared at once).
// A row standing for a number at several openings (numberRows) saves at them together: `openings`, sent in one
// change (targetsOf). A student given a number they already have at another opening: the person is asked first.
export function useFollowUps<T extends OpeningContact>(
  data: { rows: T[]; students: string[] } | null,
  onSaved?: (row: T, op: FollowUpOp, assignedTo?: string[]) => void,
  endpoint = 'outcomes',
) {
  const [changes, setChanges] = useState<{ base: typeof data; map: Record<string, Entry> }>({ base: null, map: {} });
  const [saves, setSaves] = useState<Record<string, SaveState | undefined>>({});
  const [added, setAdded] = useState<string[]>([]); // students named here, for the suggestions
  const queue = useRef<Record<string, Promise<void>>>({});
  const lastId = useRef(0);
  const inFlight = useRef<Record<string, number>>({});
  const failed = useRef<Record<string, string>>({}); // a save of this burst refused: its message stays

  const rows = useMemo(() => {
    const all = data?.rows ?? [];
    const map = changes.base === data ? changes.map : null;
    if (!map) return withEmailAssignments(all);
    return withEmailAssignments(all.map((row) => {
      const entry = map[outcomeKey(row)];
      return entry ? { ...row, outcomes: entry.waiting.reduce((list, w) => applyFollowUp(list, w.op), entry.confirmed) } : row;
    }));
  }, [data, changes]);

  // Every student named so far, each once (in any case), A–Z.
  const students = useMemo(() => {
    const names = new Map<string, string>();
    for (const name of [...(data?.students ?? []), ...added]) if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  }, [data, added]);

  // openings: the rows the row stands for (itself first); the change is made at targetsOf them.
  const save = (row: T, op: FollowUpOp, openings: T[] = [row]) => {
    if (!data) return;
    const base = data;
    const key = outcomeKey(row); // the row's saves go one after another; its save state shows on it
    const targets = targetsOf(openings, op);
    const keys = targets.map(outcomeKey);
    const id = ++lastId.current;
    setChanges((c) => {
      const map = c.base === base ? { ...c.map } : {};
      for (const k of keys) {
        const entry = map[k] ?? { confirmed: base.rows.find((r) => outcomeKey(r) === k)?.outcomes ?? [], waiting: [] };
        map[k] = { ...entry, waiting: [...entry.waiting, { id, op }] };
      }
      return { base, map };
    });
    // The change is done with: the server's answer for each opening (null: refused) replaces what it had.
    const settle = (answer: Answer | null) =>
      setChanges((c) => {
        if (c.base !== base) return c; // loaded again since: the report shows what the server has
        const map = { ...c.map };
        targets.forEach((target, i) => {
          const entry = map[keys[i]];
          if (!entry) return;
          const jobId = String(target.job.id);
          const confirmed = answer?.jobs?.[jobId]?.outcomes ?? (jobId === String(targets[0].job.id) ? answer?.outcomes : undefined);
          map[keys[i]] = { confirmed: confirmed ?? entry.confirmed, waiting: entry.waiting.filter((w) => w.id !== id) };
        });
        return { base, map };
      });

    if (!inFlight.current[key]) delete failed.current[key];
    inFlight.current[key] = (inFlight.current[key] ?? 0) + 1;
    setSaves((s) => ({ ...s, [key]: { state: 'saving' } }));
    // declined: the person said not to give it again (nothing saved, nothing to say).
    const finish = (declined: boolean) => {
      inFlight.current[key] -= 1;
      if (inFlight.current[key]) return;
      if (failed.current[key]) {
        setSaves((s) => ({ ...s, [key]: { state: 'error', message: failed.current[key] } }));
        return;
      }
      if (declined) {
        setSaves((s) => ({ ...s, [key]: undefined }));
        return;
      }
      setSaves((s) => ({ ...s, [key]: { state: 'saved' } }));
      setTimeout(() => setSaves((s) => (s[key]?.state === 'saved' ? { ...s, [key]: undefined } : s)), 2500);
    };
    const body = {
      job: targets[0].job.id,
      ...(targets.length > 1 ? { jobs: targets.map((target) => target.job.id) } : {}),
      field: row.field,
      value: row.value,
      ...followUpBody(op),
    };
    const send = async () => {
      let declined = false;
      try {
        let answer: Answer;
        try {
          answer = await sendJson<Answer>(endpoint, 'PUT', body);
        } catch (err) {
          // The student has it already at another opening (the server says where): given again only if asked for.
          if (!(err instanceof ApiError && err.body?.code === 'already-has')) throw err;
          if (!window.confirm(`${err.message}\n\nGive it to them again?`)) {
            declined = true;
            settle(null);
            return;
          }
          answer = await sendJson<Answer>(endpoint, 'PUT', { ...body, again: true });
        }
        settle(answer);
        const named = 'add' in op ? op.add : 'remove' in op ? '' : op.student;
        if (named) setAdded((names) => (names.includes(named) ? names : [...names, named]));
        onSaved?.(row, op, answer.assignedTo);
      } catch (err) {
        settle(null);
        failed.current[key] = `Not saved: ${err instanceof ApiError || err instanceof Error ? err.message : 'try again'}`;
      } finally {
        finish(declined);
      }
    };
    queue.current[key] = (queue.current[key] ?? Promise.resolve()).then(send);
  };

  return { rows, students, saves, save };
}
