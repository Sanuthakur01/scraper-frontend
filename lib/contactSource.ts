// Contact provenance accepts stored IDs and the labels returned by reports.
export function contactSourceClass(source?: string) {
  const id = source?.trim().toLowerCase();
  return id === 'naukri' || id === 'linkedin' ? `contact-source-${id}` : '';
}
