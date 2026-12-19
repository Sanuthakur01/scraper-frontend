'use client';

import { canOpenPage } from '@/lib/access';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useAccess, UserMenu } from './AuthGate';
import DataViewToggle from './DataViewToggle';
import ThemeToggle from './ThemeToggle';

// short: the tab's label (the five pages' full names don't fit the bar at any width; label is its title,
// shown on hover). The tabs are words only: with icons too, a longer role badge pushed tabs out of the bar.
// Dashboard opens Home (/, today's numbers; a sixth tab didn't fit on phones and tablets), and stays marked on the
// pages its boxes open: the jobs dashboard (/dashboard), the course pages, Interviews and the jobs added by the team.
const PAGES: { href: string; label: string; short: string; matches: (path: string) => boolean }[] = [
  {
    href: '/',
    label: "Dashboard: today's numbers",
    short: 'Dashboard',
    matches: (path) => path === '/' || ['/dashboard', '/course', '/interviews', '/added-jobs'].some((page) => path.startsWith(page)),
  },
  { href: '/hot-feed', label: 'Hot Feed', short: 'Hot Feed', matches: (path) => path.startsWith('/hot-feed') },
  { href: '/performance', label: 'Performance report', short: 'Performance', matches: (path) => path.startsWith('/performance') },
  { href: '/partners', label: 'Hot Desk', short: 'Hot Desk', matches: (path) => path.startsWith('/partners') || path.startsWith('/servicenow') },
  { href: '/activity', label: 'Activity', short: 'Activity', matches: (path) => path.startsWith('/activity') },
  {
    href: '/review',
    label: 'Review board',
    short: 'Review',
    matches: (path) => ['/review', '/assign', '/cv-shared', '/incoming-calls'].some((page) => path.startsWith(page)),
  },
];

// The bar across the top of every page: the product name (opens Home), the five main pages, light/dark, the
// signed-in person's role and account menu (profile, sign out), and the Filtered / Non-filtered switch
// (on phones it gets a row of its own).
export default function AppHeader() {
  const path = usePathname() ?? '/';
  const access = useAccess();
  return (
    <header className="app-header">
      <div className="app-header-inner">
        <Link href="/" className="brand" aria-label="IJF HR Database: home" title="Home: today's numbers">
          <span className="brand-mark" aria-hidden="true">
            IJF
          </span>
          <span className="brand-text">
            <span className="brand-name">HR Database</span>
            <span className="brand-tag">India hiring insights</span>
          </span>
        </Link>
        <nav className="app-nav" aria-label="Pages">
          {PAGES.filter((page) => canOpenPage(access?.role ?? null, page.href)).map((page) => (
            <Link key={page.href} href={page.href} aria-current={page.matches(path) ? 'page' : undefined} title={page.label}>
              {page.short}
            </Link>
          ))}
        </nav>
        <div className="app-header-end">
          <ThemeToggle />
          {access && (
            <span className="role-badge" title={`Signed in as ${access.label}`}>
              {access.label}
            </span>
          )}
          <span className="user-menu">
            <UserMenu />
          </span>
        </div>
        <Suspense fallback={null}><HeaderView path={path} /></Suspense>
      </div>
    </header>
  );
}

function HeaderView({path}: {path:string}) {
  const params = useSearchParams();
  if (path.startsWith('/review') && params.get('report') === 'hot-feed') return null;
  return <div className="app-header-view"><DataViewToggle /></div>;
}
