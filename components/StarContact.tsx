'use client';

import { cloneElement, useEffect, useRef, useState, type HTMLAttributes, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { sendJson } from '@/lib/api';
import { phoneKey } from '@/lib/addedJob';
import type { Job, StarredContact } from '@/lib/types';
import { useAccess } from './AuthGate';
import { useWorkingOn } from '@/lib/openingPresence';

const CHANGED = 'ijf-contact-star-changed';
const OPENED = 'ijf-contact-star-menu';
// Preserve a successful change when a report collapses/remounts a row from its loaded snapshot.
const savedStars = new Map<string, StarredContact | null>();

// Keeps the existing link/value and its source colour. The menu is also available with Shift+F10.
export default function StarContact({ jobId, field, value, starredContact, onSaved, children }: {
  jobId: string;
  field: 'phone' | 'email';
  value: string;
  starredContact?: StarredContact | null;
  onSaved?: (job: Job) => void;
  children: ReactElement<HTMLAttributes<HTMLElement>>;
}) {
  const mayEdit = useAccess()?.can('edit-hr-details') ?? false;
  const [star, setStar] = useState(() => savedStars.has(jobId) ? savedStars.get(jobId) : starredContact);
  const [menu, setMenu] = useState<{ x: number; y: number; host: Element; trigger: HTMLElement } | null>(null);
  const [saving, setSaving] = useState(false);
  useWorkingOn(jobId, Boolean(menu) || saving);
  const [error, setError] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const key = field === 'phone' ? phoneKey(value) : value.trim().toLowerCase();
  const starred = star?.field === field && star.key === key;

  useEffect(() => setStar(savedStars.has(jobId) ? savedStars.get(jobId) : starredContact), [jobId, starredContact?.field, starredContact?.key]);
  useEffect(() => {
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ jobId: string; star: StarredContact | null }>).detail;
      if (detail.jobId === jobId) setStar(detail.star);
    };
    const close = () => setMenu(null);
    window.addEventListener(CHANGED, changed);
    window.addEventListener(OPENED, close);
    return () => {
      window.removeEventListener(CHANGED, changed);
      window.removeEventListener(OPENED, close);
    };
  }, [jobId]);

  useEffect(() => {
    if (!menu) return;
    actionRef.current?.focus();
    const outside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const close = () => setMenu(null);
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  const open = (trigger: HTMLElement, x: number, y: number) => {
    window.dispatchEvent(new Event(OPENED));
    setError('');
    setMenu({ x: Math.max(8, Math.min(x, window.innerWidth - 244)), y: Math.max(8, Math.min(y, window.innerHeight - 140)), host: trigger.closest('dialog') ?? document.body, trigger });
  };
  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      const job = await sendJson<Job>(`jobs/${jobId}/starred-contact`, 'PUT', { field, value, remove: starred });
      savedStars.set(jobId, job.starredContact ?? null);
      window.dispatchEvent(new CustomEvent(CHANGED, { detail: { jobId, star: job.starredContact ?? null } }));
      onSaved?.(job);
      menu?.trigger.focus();
      setMenu(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the star. Try again.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  return <>
    {cloneElement(children, {
      ...(mayEdit ? {
        tabIndex: children.props.tabIndex ?? 0,
        'aria-haspopup': 'menu' as const,
        onContextMenu: (event) => {
          event.preventDefault();
          event.stopPropagation();
          open(event.currentTarget, event.clientX, event.clientY);
        },
        onKeyDown: (event) => {
          if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
            event.preventDefault();
            event.stopPropagation();
            const box = event.currentTarget.getBoundingClientRect();
            open(event.currentTarget, box.left, box.bottom);
          } else children.props.onKeyDown?.(event);
        },
      } : {}),
      children: <>{children.props.children}{starred && <span className="contact-star" role="img" aria-label="Starred contact" title="Starred contact">★</span>}</>,
    })}
    {menu && createPortal(
      <div ref={menuRef} className="contact-star-menu" role="menu" aria-label={`Contact options for ${value}`} style={{ left: menu.x, top: menu.y }}
        onClick={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key === 'Escape' || event.key === 'Tab') {
            event.preventDefault();
            event.stopPropagation();
            menu.trigger.focus();
            setMenu(null);
          }
        }}>
        <button ref={actionRef} type="button" role="menuitem" disabled={saving} onClick={save}>
          <span aria-hidden="true">★</span> {saving ? 'Saving…' : starred ? 'Remove Star' : 'Mark as Star'}
        </button>
        {error && <p role="alert">{error}</p>}
      </div>, menu.host,
    )}
  </>;
}
