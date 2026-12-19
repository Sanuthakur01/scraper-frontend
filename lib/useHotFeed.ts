import { useCallback, useEffect, useRef, useState } from 'react';
import { apiUrl, ApiError, sendJson } from './api';
import { sessionToken, signInHeader } from './session';
import type { ContactOutcome, CourseId, LeftOutReason } from './types';
import type { ExperienceRange } from './format';

type Person = { name?: string; email: string };
export type FeedContact = {
  field: 'phone' | 'email'; key: string; value: string; source: 'LinkedIn' | 'Apollo';
  email?: string; lookup?: 'ready' | 'offline' | 'pending' | 'failed' | 'missing'; retryAt?: string;
  outcomes: (ContactOutcome & { assignedBy: Person; assignedAt: string })[];
};
export type FeedCourse = Exclude<CourseId, 'data-engineering'>;
export type FeedPost = {
  company: string; hrName: string;
  courses: FeedCourse[]; isSre: boolean; cities: string[];
  experienceMin: number | null; experienceMax: number | null; experienceBand: string;
  leftOutBy: LeftOutReason | 'no-course' | 'india-unconfirmed' | null;
  id: string; version: number; url: string; author: string; profile: string; headline: string;
  postedAt: string; position: string; text: string; hottest: boolean; review: boolean;
  closed: boolean; contacts: FeedContact[];
  notes: { text: string; at: string; by: Person }[];
  archived: { field: FeedContact['field']; key: string; student: string; endedAt: string; endedBy: Person; history: NonNullable<ContactOutcome['history']> }[];
};
type Feed = { posts: FeedPost[]; apollo: boolean; experience: ExperienceRange };
type Active = { id: string; name: string };

export function useHotFeed(active: string | null) {
  const [data, setData] = useState<Feed>();
  const [people, setPeople] = useState<Active[]>([]);
  const [live, setLive] = useState(false);
  const [error, setError] = useState('');
  const socket = useRef<WebSocket | null>(null);
  const selected = useRef<string | null>(null);
  const reload = useRef<() => Promise<void>>(async () => {});
  const replace = useCallback((post: FeedPost) => {
    setData(old => old && { ...old, posts: old.posts.map(p => p.id === post.id && p.version < post.version ? post : p) });
  }, []);

  useEffect(() => {
    const announce = () => {
      selected.current = document.hidden ? null : active;
      const ws = socket.current;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ post: selected.current }));
    };
    announce();
    const heartbeat = setInterval(announce, 20000);
    document.addEventListener('visibilitychange', announce);
    return () => { clearInterval(heartbeat); document.removeEventListener('visibilitychange', announce); };
  }, [active]);

  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout>;
    let connected = false;
    let failed = false;
    let generation = 0;
    async function fetchFeed() {
      const id = ++generation;
      try {
        const response = await fetch(apiUrl('hot-feed'), { headers: await signInHeader() });
        if (!response.ok) throw new Error('Could not load Hot Feed. Check your sign-in and retry.');
        const next: Feed = await response.json();
        if (stopped || id !== generation) return;
        setData(old => {
          const previous = new Map(old?.posts.map(p => [p.id, p]));
          return { ...next, posts: next.posts.map(p => {
            const current = previous.get(p.id);
            return current && current.version > p.version ? current : p;
          }) };
        });
        failed = false;
        setError('');
      } catch {
        if (!stopped && id === generation) {
          failed = true;
          setError('Could not update the feed. Retrying automatically.');
        }
      }
    }
    reload.current = fetchFeed;
    void fetchFeed();
    function connect() {
      if (stopped) return;
      const url = new URL(apiUrl('hot-feed/live'), location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(url);
      ws.onopen = async () => {
        const token = await sessionToken();
        if (stopped || !token) return ws.close();
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({token}));
      };
      ws.onmessage = event => {
        if (stopped) return;
        const message = JSON.parse(event.data);
        if (message.type === 'ready') {
          socket.current = ws;
          ws.send(JSON.stringify({ post: selected.current }));
          if (!connected) void fetchFeed();
          connected = true;
          setLive(true);
        } else if (message.type === 'refresh') void fetchFeed();
        else if (message.type === 'presence') setPeople(message.rows);
        else if (message.type === 'post') replace(message.post);
      };
      ws.onclose = () => {
        if (stopped) return;
        connected = false;
        setLive(false);
        setPeople([]);
        retry = setTimeout(connect, 3000);
      };
      closeSocket = () => ws.close();
    }
    let closeSocket = () => {};
    connect();
    const timer = setInterval(() => { if (!connected || failed) void fetchFeed(); }, 15000);
    return () => { stopped = true; clearTimeout(retry); clearInterval(timer); closeSocket(); socket.current = null; };
  }, [replace]);

  async function change(post: FeedPost, action: Record<string, unknown>) {
    const save = (again: boolean) => sendJson<FeedPost>('hot-feed/' + post.id, 'PUT', { ...action, version: post.version, again });
    try {
      replace(await save(false));
    } catch (err) {
      if (err instanceof ApiError && err.body?.code === 'already-has' && window.confirm(err.message + ' Assign again?')) {
        replace(await save(true));
      } else {
        reload.current();
        throw err;
      }
    }
  }
  async function lookup(post: FeedPost, contact: FeedContact) {
    try {
      await sendJson('hot-feed/' + post.id + '/apollo', 'POST', {
        email: contact.value, retryAt: contact.retryAt,
      });
    } finally {
      // Lookups are shared by email and don't increment a post's edit version.
      await reload.current();
    }
  }
  return { data, live, people, error, change, lookup, reload: () => reload.current() };
}
