import type { Job } from '@/lib/types';

// The same SRE classification as the merged list, including titles spelling the role out in full.
export default function OpeningTitle({ job }: { job: Pick<Job, 'title' | 'isSre'> }) {
  if (!job.isSre) return <>{job.title}</>;
  const parts = job.title.split(/(\bsre\b)/i);
  if (parts.length > 1) return <>{parts.map((part, index) => index % 2
    ? <mark key={index} className="sre-opening-label" title="Site Reliability Engineering">{part}</mark>
    : part)}</>;
  return <><span className="sre-opening-label" title="Site Reliability Engineering">SRE</span>{' '}{job.title}</>;
}
