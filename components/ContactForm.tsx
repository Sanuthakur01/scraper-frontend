import { useId, type ReactNode } from 'react';
import { useApi } from '@/lib/api';
import { webUrl } from '@/lib/addedJob';
import { MAX_CONTACT_EMAILS, MAX_CONTACT_ENTRIES, MAX_STUDENTS, type FollowUpInput, type JobContact } from '@/lib/types';
import { CloseIcon, LinkIcon, MailIcon, NoteIcon, PhoneIcon, PlusIcon, TargetIcon, UserIcon, UsersIcon } from './Icons';

// The HR details the team types in for a job (the HR people's names and profile links, phone numbers,
// emails, the students it is assigned to and notes), as edited in the job's details window. The server checks everything again
// (server/src/api/followUp.js); the checks here follow its rules, so a mistake is shown next to the
// right box straight away.

export type ListKey = 'hrName' | 'hrProfile' | 'phone' | 'email' | 'assignedTo';
export type FieldKey = ListKey | 'remarks';
export const LIST_ORDER: ListKey[] = ['hrName', 'hrProfile', 'phone', 'email', 'assignedTo'];
export const FIELD_ORDER: FieldKey[] = [...LIST_ORDER, 'remarks'];

export const PHONE_EXISTS = 'This number already exists.'; // the server's PHONE_EXISTS

// Where the research team found a job's HR contact (the server's HR_SOURCES): needed to save HR contact details
// that are added or changed.
export const FOUND_BY: { id: string; label: string }[] = [
  { id: 'signalhire', label: 'SignalHire' },
  { id: 'apollo', label: 'Apollo' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'naukri', label: 'Naukri' },
  { id: 'indeed', label: 'Indeed' },
  { id: 'apify', label: 'Apify' }, // company office/HR contact found from a Google Maps listing via Apify
  { id: 'incoming-call', label: 'Incoming call' }, // the HR called a student (logged on the Incoming calls form)
];
export const foundByLabel = (id?: string) => FOUND_BY.find((o) => o.id === id)?.label ?? '';
// What can have a problem: each field, and Found by; in the form's order (the first one gets the cursor).
export type ErrorKey = FieldKey | 'foundBy';
export const ERROR_ORDER: ErrorKey[] = ['hrName', 'hrProfile', 'phone', 'email', 'foundBy', 'assignedTo', 'remarks'];
export const REMARKS_LIMIT = 1000;
const NAME_LIMIT = 60;
const EMAIL_LIMIT = 120;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/i;
const HR_NAME_LIMIT = 80;
const PROFILE_LIMIT = 300;

// "linkedin.com/in/riya" -> "https://linkedin.com/in/riya", or null when it is not a web address (lib/addedJob.ts,
// shared with the job links of the jobs added by hand).
export const profileUrl = webUrl;
const profileKey = (url: string) => url.toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '');

// A profile link as shown: "linkedin.com/in/riya-sharma" (no "https://www." or trailing slash).
export const profileLabel = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');

// How each list of boxes is labelled, and how many boxes it may have.
export const LISTS: Record<
  ListKey,
  { label: string; name: string; first: string; other: string; add: string; max: number; type: 'tel' | 'text'; mode: 'tel' | 'email' | 'text' | 'url' }
> = {
  hrName: { label: 'HR names', name: 'HR name', first: 'e.g. Riya Sharma', other: 'Another HR person', add: 'Add another HR name', max: MAX_CONTACT_ENTRIES, type: 'text', mode: 'text' },
  hrProfile: { label: 'HR profile links', name: 'HR profile link', first: 'linkedin.com/in/…', other: 'Another profile link', add: 'Add another profile link', max: MAX_CONTACT_ENTRIES, type: 'text', mode: 'url' },
  phone: { label: 'Phone numbers', name: 'Phone number', first: '98765 43210', other: 'Another number', add: 'Add another number', max: MAX_CONTACT_ENTRIES, type: 'tel', mode: 'tel' },
  email: { label: 'Email addresses', name: 'Email ID', first: 'hr@company.com', other: 'Another email', add: 'Add another email', max: MAX_CONTACT_EMAILS, type: 'text', mode: 'email' },
  assignedTo: { label: 'Assigned to', name: 'Student', first: 'Student name', other: 'Another student', add: 'Add another student', max: MAX_STUDENTS, type: 'text', mode: 'text' },
};

// The icon beside each list of boxes while editing.
export const LIST_ICONS: Record<ListKey, ReactNode> = {
  hrName: <UserIcon size={14} />,
  hrProfile: <LinkIcon size={14} />,
  phone: <PhoneIcon size={14} />,
  email: <MailIcon size={14} />,
  assignedTo: <UsersIcon size={14} />,
};

// "98765 43210, 080 4123 4567" -> ["98765 43210", "080 4123 4567"]
export const splitList = (value: string) => value.split(/\s*,\s*/).filter(Boolean);

const boxesFor = (values: string[]) => (values.length ? [...values] : ['']);

// A job's saved details as editable boxes: one per value, or one empty box.
export const draftFrom = (contact: JobContact): FollowUpInput => ({
  hrName: boxesFor(contact.hrNames ?? []),
  hrProfile: boxesFor(contact.hrProfiles ?? []),
  foundBy: contact.foundBy ?? '',
  phone: boxesFor(splitList(contact.phone)),
  email: boxesFor(splitList(contact.email)),
  assignedTo: boxesFor(contact.assignedTo),
  remarks: contact.remarks,
});

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
const cleanRemarks = (value: string) => value.replace(/\r\n?/g, '\n').trim();

// Whether two drafts would save the same thing (empty boxes and extra spaces don't count).
const normalized = (draft: FollowUpInput) =>
  JSON.stringify({
    hrName: draft.hrName.map(clean).filter(Boolean),
    hrProfile: draft.hrProfile.map(clean).filter(Boolean),
    foundBy: draft.foundBy,
    phone: draft.phone.map(clean).filter(Boolean),
    email: draft.email.map(clean).filter(Boolean),
    assignedTo: draft.assignedTo.map(clean).filter(Boolean),
    remarks: cleanRemarks(draft.remarks),
  });
export const sameDraft = (a: FollowUpInput, b: FollowUpInput) => normalized(a) === normalized(b);

// The HR contact details alone, compared the way the server does (a number by its digits, an email in any case).
const contactsKey = (draft: FollowUpInput) =>
  JSON.stringify([
    draft.hrName.map(clean).filter(Boolean).map((v) => v.toLowerCase()),
    draft.hrProfile.map(clean).filter(Boolean).map((v) => v.toLowerCase()),
    draft.phone.map(clean).filter(Boolean).map((v) => v.replace(/\D/g, '').slice(-10)),
    draft.email.map(clean).filter(Boolean).map((v) => v.toLowerCase()),
  ]);

// A field's problem: the message, sometimes a second line, and which box (if one is to blame).
export interface FieldError {
  message: string;
  detail?: string;
  index?: number;
}
export type FieldErrors = Partial<Record<ErrorKey, FieldError>>;

const quote = (text: string) => `"${text.length > 40 ? `${text.slice(0, 40)}…` : text}"`;
const unique = (values: string[], key: (v: string) => string) => new Set(values.map(key)).size;

// Checks a draft the way the server will. Returns the first problem of each field (none: {}). original: the
// details as saved; HR contacts added or changed need Found by (without it: always, if there are contacts).
export function validateDraft(draft: FollowUpInput, original?: FollowUpInput): FieldErrors {
  const errors: FieldErrors = {};
  const digits = (p: string) => p.replace(/\D/g, '').length;

  const hrNames: string[] = [];
  draft.hrName.forEach((box, index) => {
    for (const name of box.split(/[,;\n]/).map(clean).filter(Boolean)) {
      if (!errors.hrName && name.length > HR_NAME_LIMIT) {
        errors.hrName = { message: `${quote(name)} is too long for a name (at most ${HR_NAME_LIMIT} characters).`, index };
      }
      hrNames.push(name);
    }
  });
  if (!errors.hrName && unique(hrNames, (n) => n.toLowerCase()) > MAX_CONTACT_ENTRIES) {
    errors.hrName = { message: `At most ${MAX_CONTACT_ENTRIES} names per job.` };
  }

  const links: string[] = [];
  draft.hrProfile.forEach((box, index) => {
    for (const part of box.split(/[\s,;]+/).filter(Boolean)) {
      const url = part.length <= PROFILE_LIMIT ? profileUrl(part) : null;
      if (!errors.hrProfile && !url) {
        errors.hrProfile = { message: `${quote(part)} is not a web link. Enter it like linkedin.com/in/name.`, index };
      }
      if (url) links.push(url);
    }
  });
  if (!errors.hrProfile && unique(links, profileKey) > MAX_CONTACT_ENTRIES) {
    errors.hrProfile = { message: `At most ${MAX_CONTACT_ENTRIES} links per job.` };
  }

  const phones: string[] = [];
  draft.phone.forEach((box, index) => {
    for (const part of box.split(/[,;/]/).map(clean).filter(Boolean)) {
      if (!errors.phone && (!/^\+?[\d\s().-]+$/.test(part) || digits(part) < 7 || digits(part) > 15)) {
        errors.phone = { message: `${quote(part)} is not a phone number. Enter it like 98765 43210.`, index };
      }
      phones.push(part);
    }
  });
  if (!errors.phone && unique(phones, (p) => p.replace(/\D/g, '').slice(-10)) > MAX_CONTACT_ENTRIES) {
    errors.phone = { message: `At most ${MAX_CONTACT_ENTRIES} numbers per job.` };
  }

  const emails: string[] = [];
  draft.email.forEach((box, index) => {
    for (const part of box.split(/[,;]/).map(clean).filter(Boolean)) {
      const addresses = part.split(' ').every((e) => EMAIL.test(e)) ? part.split(' ') : [part];
      for (const address of addresses) {
        if (!errors.email && (!EMAIL.test(address) || address.length > EMAIL_LIMIT)) {
          errors.email = { message: `${quote(address)} is not an email address. Enter it like hr@company.com.`, index };
        }
        emails.push(address);
      }
    }
  });
  if (!errors.email && unique(emails, (e) => e.toLowerCase()) > MAX_CONTACT_EMAILS) {
    errors.email = { message: `At most ${MAX_CONTACT_EMAILS} addresses per job.` };
  }

  const names: string[] = [];
  draft.assignedTo.forEach((box, index) => {
    for (const name of box.split(/[,;\n]/).map(clean).filter(Boolean)) {
      if (!errors.assignedTo && name.length > NAME_LIMIT) {
        errors.assignedTo = { message: `${quote(name)} is too long for a name (at most ${NAME_LIMIT} characters).`, index };
      }
      names.push(name);
    }
  });
  if (!errors.assignedTo && unique(names, (n) => n.toLowerCase()) > MAX_STUDENTS) {
    errors.assignedTo = { message: `At most ${MAX_STUDENTS} students per job.` };
  }

  const hasContacts = hrNames.length || links.length || phones.length || emails.length;
  if (hasContacts && !draft.foundBy && (!original || contactsKey(draft) !== contactsKey(original))) {
    errors.foundBy = { message: 'Choose where the HR contact was found.' };
  }

  if (cleanRemarks(draft.remarks).length > REMARKS_LIMIT) {
    errors.remarks = { message: `Notes are too long (at most ${formatLimit(REMARKS_LIMIT)} characters).` };
  }
  return errors;
}

const formatLimit = (n: number) => n.toLocaleString('en-IN');

// A refusal from the server, put next to the field it is about ({} when it is about none, e.g. the
// network). "Phone: "12345" is not a phone number…" -> the phone box holding 12345.
export function errorFromServer(message: string, detail: string, draft: FollowUpInput): FieldErrors {
  const boxWith = (key: ListKey, text?: string) => {
    if (!text) return undefined;
    const index = draft[key].findIndex((box) => box.includes(text.replace(/…$/, '')));
    return index >= 0 ? index : undefined;
  };
  if (message === PHONE_EXISTS) {
    return { phone: { message, detail, index: boxWith('phone', detail.split(' is already')[0]) } };
  }
  const quoted = message.match(/"([^"]+)"/)?.[1];
  const prefixes: [string, ErrorKey][] = [
    ['Found by:', 'foundBy'],
    ['HR name:', 'hrName'],
    ['HR profile:', 'hrProfile'],
    ['Phone:', 'phone'],
    ['Email:', 'email'],
    ['Assign to:', 'assignedTo'],
    ['Remarks', 'remarks'],
  ];
  for (const [prefix, key] of prefixes) {
    if (!message.startsWith(prefix)) continue;
    const text = key === 'remarks' ? message.replace(/^Remarks/, 'Notes') : message.slice(prefix.length).trim();
    return { [key]: { message: text, detail, index: key === 'remarks' || key === 'foundBy' ? undefined : boxWith(key, quoted) } };
  }
  return {};
}

// The boxes for a job's HR names, profile links, phone numbers, emails or assigned students: one per value, × to remove one,
// and "+ Add another" below (up to the list's max). A problem shows under the boxes and marks its box.
export function EntryList({
  kind,
  values,
  jobTitle,
  error,
  labelledBy,
  onChange,
  onAdd,
}: {
  kind: ListKey;
  values: string[];
  jobTitle: string;
  error?: FieldError;
  labelledBy: string;
  onChange: (values: string[]) => void;
  onAdd: () => void;
}) {
  const list = LISTS[kind];
  const errorId = useId();
  const listId = useId();
  const students = useApi<string[]>('student-suggestions', undefined, { skip: kind !== 'assignedTo' });
  const selected = new Set(values.map((name) => name.trim().toLowerCase()));
  return (
    <div className="entry-list" role="group" aria-labelledby={labelledBy}>
      {kind === 'assignedTo' && (
        <datalist id={listId}>
          {students.data?.filter((name) => !selected.has(name.toLowerCase())).map((name) => <option key={name} value={name} />)}
        </datalist>
      )}
      {values.map((value, i) => {
        const invalid = Boolean(error) && (error?.index === undefined || error.index === i);
        return (
          <div className="entry" key={i}>
            <input
              className="contact-input"
              data-entry={`${kind}-${i}`}
              list={kind === 'assignedTo' ? listId : undefined}
              onPaste={kind === 'assignedTo' ? (event) => {
                const pasted = event.clipboardData.getData('text');
                if (!/[\r\n]/.test(pasted)) return;
                event.preventDefault();
                const names = pasted.split(/[\r\n]+/).map((name) => name.trim()).filter(Boolean);
                if (names.length) onChange([...values.slice(0, i), ...names, ...values.slice(i + 1)]);
              } : undefined}
              type={list.type}
              inputMode={list.mode}
              autoComplete="off"
              value={value}
              onChange={(e) => onChange(values.map((v, j) => (j === i ? e.target.value : v)))}
              placeholder={i === 0 ? list.first : list.other}
              aria-label={`${list.name}${i > 0 ? ` ${i + 1}` : ''} for ${jobTitle}`}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
            />
            {values.length > 1 && (
              <button
                type="button"
                className="entry-remove"
                onClick={() => onChange(values.filter((_, j) => j !== i))}
                aria-label={`Remove ${list.name.toLowerCase()} ${i + 1}`}
                title="Remove"
              >
                <CloseIcon size={13} />
              </button>
            )}
          </div>
        );
      })}
      {error && (
        <p className="field-error" id={errorId} role="alert">
          {error.message}
          {error.detail && <span className="field-error-detail">{error.detail}</span>}
        </p>
      )}
      {students.error && <p className="cell-hint" role="status">Suggestions unavailable. Enter the full name.</p>}
      {values.length < list.max && (
        <button type="button" className="entry-add" onClick={onAdd}>
          <PlusIcon size={13} /> {list.add}
        </button>
      )}
    </div>
  );
}

// Where the HR contact was found (FOUND_BY): needed to save HR names, profile links, numbers and emails that are
// added or changed. Its select is found by data-entry="foundBy-0" (to put the cursor in it).
export function FoundByField({ id, value, error, onChange }: { id: string; value: string; error?: FieldError; onChange: (value: string) => void }) {
  return (
    <div className="edit-field">
      <label className="edit-label" htmlFor={id}>
        <TargetIcon size={14} />
        Found by
        <span className="required-mark" aria-hidden="true">
          *
        </span>
      </label>
      <select
        id={id}
        data-entry="foundBy-0"
        className={`select found-by-select ${error ? 'has-error' : ''} ${value ? '' : 'is-empty'}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={`${id}-note`}
      >
        <option value="">Choose where you found the HR contact…</option>
        {FOUND_BY.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      {error ? (
        <p className="field-error" id={`${id}-note`} role="alert">
          {error.message}
        </p>
      ) : (
        <p className="edit-hint" id={`${id}-note`}>
          Needed to save HR names, profile links, phone numbers and emails.
        </p>
      )}
    </div>
  );
}

// What a job's HR details hold, in numbers: "1 HR name, 2 phone numbers, 1 email, 3 students, a note".
export function contactSummary(contact: JobContact) {
  const counts = {
    hrNames: contact.hrNames?.length ?? 0,
    profiles: contact.hrProfiles?.length ?? 0,
    phones: splitList(contact.phone).length,
    emails: splitList(contact.email).length,
    students: contact.assignedTo.length,
    note: Boolean(contact.remarks),
  };
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const parts = [
    counts.hrNames && plural(counts.hrNames, 'HR name', 'HR names'),
    counts.profiles && plural(counts.profiles, 'profile link', 'profile links'),
    counts.phones && plural(counts.phones, 'phone number', 'phone numbers'),
    counts.emails && plural(counts.emails, 'email', 'emails'),
    counts.students && plural(counts.students, 'student', 'students'),
    counts.note && 'a note',
  ].filter(Boolean) as string[];
  return { ...counts, any: parts.length > 0, text: parts.join(', ') };
}

// The same as small icons with counts (job list rows, other openings). Nothing when there are none.
export function ContactIcons({ contact }: { contact: JobContact }) {
  const c = contactSummary(contact);
  if (!c.any) return null;
  return (
    <span className="contact-icons" title={c.text}>
      {c.hrNames > 0 && (
        <span>
          <UserIcon size={12} /> {c.hrNames}
        </span>
      )}
      {c.profiles > 0 && (
        <span>
          <LinkIcon size={12} /> {c.profiles}
        </span>
      )}
      {c.phones > 0 && (
        <span>
          <PhoneIcon size={12} /> {c.phones}
        </span>
      )}
      {c.emails > 0 && (
        <span>
          <MailIcon size={12} /> {c.emails}
        </span>
      )}
      {c.students > 0 && (
        <span>
          <UsersIcon size={12} /> {c.students}
        </span>
      )}
      {c.note && (
        <span>
          <NoteIcon size={12} />
        </span>
      )}
    </span>
  );
}
