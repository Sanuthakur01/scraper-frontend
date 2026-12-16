'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiUrl } from './api';
import { signInHeader } from './session';
import { useAccess } from '@/components/AuthGate';

type Worker = { job: string; name: string; mine: boolean; expiresAt: string };
type LiveWorker = Worker & { until: number };
type Presence = {
  workers: LiveWorker[];
  watch: (job: string) => () => void;
  report: (session: string, failed: boolean) => void;
};
const PresenceContext = createContext<Presence | null>(null);
const HEARTBEAT_MS = 20_000;
const IDLE_MS = 5 * 60_000;

async function requestPresence<T>(path: string, body: unknown, keepalive = false, auth?: Record<string, string>): Promise<T> {
  const headers = { 'Content-Type': 'application/json', ...(auth ?? await signInHeader()) };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(apiUrl(path), {
      method: 'POST', headers, body: JSON.stringify(body), keepalive, signal: controller.signal,
    });
    if (!response.ok) throw new Error('Could not update working status');
    return await response.json() as T;
  } finally { clearTimeout(timeout); }
}

// One polling loop for every visible opening, including tables, dialogs and contact reviews.
export function OpeningPresenceProvider({ children }: { children: ReactNode }) {
  const enabled = useAccess()?.can('edit-hr-details') ?? false;
  const watched = useRef(new Map<string, number>());
  const refresh = useRef(() => {});
  const [workers, setWorkers] = useState<LiveWorker[]>([]);
  const [failures, setFailures] = useState<Set<string>>(new Set());
  const report = useCallback((session: string, failed: boolean) => {
    setFailures((previous) => {
      if (previous.has(session) === failed) return previous;
      const next = new Set(previous);
      if (failed) next.add(session); else next.delete(session);
      return next;
    });
  }, []);
  const watch = useCallback((job: string) => {
    watched.current.set(job, (watched.current.get(job) ?? 0) + 1);
    refresh.current();
    return () => {
      const count = (watched.current.get(job) ?? 1) - 1;
      if (count) watched.current.set(job, count); else watched.current.delete(job);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let busy = false;
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      if (busy || stopped || document.visibilityState === 'hidden') return;
      const jobs = [...watched.current.keys()];
      if (!jobs.length) {
        setWorkers([]);
        report('read', false);
        return;
      }
      busy = true;
      try {
        const next: LiveWorker[] = [];
        for (let i = 0; i < jobs.length; i += 200) {
          const data = await requestPresence<{ workers: Worker[]; serverTime: string }>('opening-presence/read', { jobs: jobs.slice(i, i + 200) });
          // Use remaining server lifetime, so an incorrectly set computer clock cannot leave a stale badge.
          const now = Date.now();
          next.push(...data.workers.map((worker) => ({ ...worker, until: now + Date.parse(worker.expiresAt) - Date.parse(data.serverTime) })));
        }
        if (!stopped) { setWorkers(next); report('read', false); }
      } catch {
        if (!stopped) report('read', true);
      } finally { busy = false; }
    };
    const schedule = () => {
      clearTimeout(scheduled);
      scheduled = setTimeout(() => void read(), 0);
    };
    refresh.current = schedule;
    schedule();
    const poll = setInterval(() => void read(), 5_000);
    const expire = setInterval(() => setWorkers((list) => list.some((w) => w.until <= Date.now()) ? list.filter((w) => w.until > Date.now()) : list), 1_000);
    document.addEventListener('visibilitychange', schedule);
    return () => {
      stopped = true;
      refresh.current = () => {};
      clearTimeout(scheduled);
      clearInterval(poll);
      clearInterval(expire);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [enabled, report]);
  const value = useMemo(() => ({ workers, watch, report }), [workers, watch, report]);
  return <PresenceContext.Provider value={value}>
    {children}
    {enabled && failures.size > 0 && <p className="presence-notice" role="status">Working status is temporarily unavailable. Another user may be editing this opening.</p>}
  </PresenceContext.Provider>;
}

export function useOpeningWorkers(job: string) {
  const presence = useContext(PresenceContext);
  const watch = presence?.watch;
  useEffect(() => job ? watch?.(job) : undefined, [job, watch]);
  return (presence?.workers ?? []).filter((worker) => worker.job === job && !worker.mine);
}

// Each mounted editor has its own lease. Closing one tab/editor cannot clear another one's status.
// Serialize release behind pending heartbeats to avoid resurrecting a closed editor on a slow connection.
export function useWorkingOn(jobIds: string | string[] | undefined, active: boolean) {
  const enabled = useAccess()?.can('edit-hr-details') ?? false;
  const report = useContext(PresenceContext)?.report;
  const jobsKey = [...new Set((Array.isArray(jobIds) ? jobIds : [jobIds]).filter((id): id is string => Boolean(id)))].sort().join(',');
  useEffect(() => {
    if (!enabled || !active || !jobsKey) return;
    const jobs = jobsKey.split(',');
    const session = crypto.randomUUID();
    let stopped = false;
    let away = false;
    let lastAction = Date.now();
    let queue = Promise.resolve();
    let pending = false;
    let auth: Record<string, string> | undefined;
    const send = async (working: boolean) => {
      auth = await signInHeader();
      await Promise.all(jobs.map((job) =>
        requestPresence(`jobs/${job}/presence`, { session, active: working }, !working, auth)));
    };
    const update = (working: boolean) => {
      if (working && pending) return;
      if (working) pending = true;
      queue = queue.then(async () => {
        try {
          if (working && (stopped || away)) return;
          await send(working);
          if (!stopped) report?.(session, false);
        } catch {
          if (!stopped) report?.(session, true);
        } finally { if (working) pending = false; }
      });
    };
    const heartbeat = () => {
      if (!away && Date.now() - lastAction < IDLE_MS) update(true);
      else update(false);
    };
    const interact = () => {
      const wasIdle = Date.now() - lastAction >= IDLE_MS;
      lastAction = Date.now();
      if (wasIdle) heartbeat();
    };
    const leave = () => {
      away = true;
      // Start keepalive requests synchronously during pagehide; waiting for a fresh token can lose them
      // when the tab is destroyed. Expiry remains the fallback when the browser cannot send a release.
      if (auth) for (const job of jobs) {
        void requestPresence(`jobs/${job}/presence`, { session, active: false }, true, auth).catch(() => {});
      }
      update(false);
    };
    const returnToPage = () => { away = false; lastAction = Date.now(); heartbeat(); };
    heartbeat();
    const timer = setInterval(heartbeat, HEARTBEAT_MS);
    window.addEventListener('pointerdown', interact);
    window.addEventListener('keydown', interact);
    window.addEventListener('focus', interact);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', returnToPage);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('pointerdown', interact);
      window.removeEventListener('keydown', interact);
      window.removeEventListener('focus', interact);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', returnToPage);
      report?.(session, false);
      update(false);
    };
  }, [jobsKey, active, enabled, report]);
}
