import type { DataView } from './dataView';
import type { FeedCourse, FeedPost } from './useHotFeed';

export const courseNames: Record<FeedCourse, string> = {
  'production-support': 'Production + SRE',
  'data-analyst': 'Data Analytics',
  'data-science': 'Data Science',
};

export function matchesCourse(post: FeedPost, course: string) {
  if (!course) return true;
  if (course === 'sre') return post.isSre;
  if (course === 'unclassified') return !post.courses.length;
  return post.courses.some(id => id === course);
}

export function inView(post: FeedPost, view: DataView) {
  return view === 'all' || (view === 'filtered' ? !post.leftOutBy : !!post.leftOutBy);
}

// Only the four shareable fields. Notes and student assignments stay in Hot Feed.
export function contactBlock(post: FeedPost) {
  const values = (field: 'phone' | 'email') => post.contacts
    .filter(c => c.field === field && c.value.trim())
    .map(c => c.value.trim() + (c.source === 'Apollo' ? ' (Apollo)' : ''))
    .join(', ');
  return [
    ['Phone no.', values('phone')],
    ['Email', values('email')],
    ['Company name', post.company],
    ['HR name', post.hrName],
  ].filter(([, value]) => value).map(([label, value]) => label + ' -- ' + value).join('\n');
}

export function selectedContacts(posts: FeedPost[], checked: ReadonlySet<string>) {
  const blocks = posts.filter(p => checked.has(p.id)).map(contactBlock).filter(Boolean);
  return { count: blocks.length, text: blocks.map((block, i) => (i + 1) + '. ' + block).join('\n\n') };
}

export function filterPosts(posts: FeedPost[], { course, city, exp, hours, now, search }: {
  course: string; city: string; exp: string; hours: number; now: number; search: string;
}) {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return posts.filter(p => {
    if (!matchesCourse(p, course) || (city && !p.cities.includes(city)) || (exp && p.experienceBand !== exp)) return false;
    if (hours && Date.parse(p.postedAt) < now - hours * 3600000) return false;
    if (!words.length) return true;
    const text = [p.position, p.author, p.company, p.hrName, p.headline, p.text, p.url, ...p.cities, ...p.notes.map(n => n.text),
      ...p.contacts.flatMap(c => [c.source, c.value, c.key, ...c.outcomes.map(o => o.student)])].join(' ').toLowerCase();
    return words.every(w => text.includes(w));
  });
}
