import { useState, type ReactNode } from 'react';
import { signInHeader } from '@/lib/session';

export default function CsvDownload({ url, className, children }: { url: string; className: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const response = await fetch(url, { headers: await signInHeader() });
      if (!response.ok) throw new Error();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? new URL(url, location.href).pathname.split('/').pop()!;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      window.alert('Could not download the CSV. Check your sign-in and connection, then try again.');
    } finally {
      setBusy(false);
    }
  };
  return <button type="button" className={className} disabled={busy} onClick={download}>{children}</button>;
}
