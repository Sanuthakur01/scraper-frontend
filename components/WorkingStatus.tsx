'use client';

import { useOpeningWorkers } from '@/lib/openingPresence';
import { UsersIcon } from './Icons';

export default function WorkingStatus({ jobId }: { jobId: string }) {
  const workers = useOpeningWorkers(jobId);
  if (!workers.length) return null;
  const names = workers.map((worker) => worker.name).join(', ');
  return <span className="working-status" role="status" title={`${names} is working on this opening. You can choose another opening.`}>
    <UsersIcon size={13} /> <strong>Already Working...</strong> <span>{names}</span>
  </span>;
}
