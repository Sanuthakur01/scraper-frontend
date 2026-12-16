import { useState } from 'react';
import { adderFirstName, adderName } from '@/lib/addedJob';
import { COURSE_COLORS, formatDate, formatDateTime, formatExperience, formatPosted, LEFT_OUT_LABELS, listingOrder, listingTitle, shownCities } from '@/lib/format';
import type { AddedBy, Job } from '@/lib/types';
import ContactCell, { CONTACT_COLUMNS, EXTRA_COLUMNS, NOTES_COLUMN, type ContactColumn } from './ContactCell';
import { contactSummary, ContactIcons } from './ContactForm';
import { BriefcaseIcon, ExternalIcon, MapPinIcon, PlusIcon } from './Icons';
import { HiringAgain } from './KnownHr';
import WorkingStatus from './WorkingStatus';
import OpeningTitle from './OpeningTitle';

const SKILLS_SHOWN = 3;

// A job the team added by hand (an opening the scraper missed): "Added by Asha", who and when on hover.
export function AddedByPill({ by }: { by?: AddedBy }) {
  if (!by) return null;
  const what = `Added by ${adderName(by)} on ${formatDateTime(by.at)}`;
  return (
    <span className="added-pill" title={what}>
      <PlusIcon size={11} /> Added by {adderFirstName(by)}
      <span className="sr-only">: {what}</span>
    </span>
  );
}

// A job's skills (Expand): the first few and "+7"; clicking them shows every skill as a tag, and
// "Show less" folds them again.
function Skills({ skills, jobTitle }: { skills: string[]; jobTitle: string }) {
  const [open, setOpen] = useState(false);
  if (!skills.length) return <span className="muted">—</span>;
  const more = skills.length - SKILLS_SHOWN;
  if (more <= 0) return <>{skills.join(', ')}</>;
  if (!open) {
    return (
      <button
        type="button"
        className="skills-toggle"
        onClick={() => setOpen(true)}
        aria-expanded="false"
        aria-label={`Show all ${skills.length} skills for ${jobTitle}`}
        title="Show all skills"
      >
        {skills.slice(0, SKILLS_SHOWN).join(', ')} <span className="skills-more">+{more}</span>
      </button>
    );
  }
  return (
    <div className="skills-all">
      <ul className="skill-tags" aria-label={`Skills for ${jobTitle}`}>
        {skills.map((skill) => (
          <li key={skill}>{skill}</li>
        ))}
      </ul>
      <button type="button" className="btn-link skills-less" onClick={() => setOpen(false)} aria-expanded="true">
        Show less
      </button>
    </div>
  );
}

interface Props {
  rowNumber: number;
  job: Job;
  courseName?: string; // shown under the title when the list has several courses
  expanded: boolean; // also show salary, skills, when we found it and HR profile links
  onOpen: (job: Job) => void; // the company name was clicked: open the job's details window
  mayEdit: boolean; // the signed-in person's role may edit HR details
  editing: string | null; // the key of the HR column being edited in this row, if any
  onEdit: (column: string | null) => void; // open one of this row's HR cells (null: close it)
  onReview?: (job: Job) => void;
  onSaved: (job: Job) => void;
}

// One job in the job list: what the job is, then its HR details in columns that are edited right
// there (ContactCell). The company name opens the job's details window with everything about it; small
// icons under the name say which HR details the job already has. On phones each row is a card, and
// data-label names each cell.
export default function JobRow({ rowNumber, job, courseName, expanded, onOpen, mayEdit, editing, onEdit, onSaved, onReview }: Props) {
  const summary = contactSummary(job.contact);
  const company = job.company || 'Company not shown';
  const cell = (column: ContactColumn) => (
    <ContactCell
      key={column.key}
      job={job}
      column={column.key === 'contact' && editing === 'remarks' ? NOTES_COLUMN : column}
      mayEdit={mayEdit && (column.key !== 'assignedTo' || Boolean(onReview && (job.contact.phone || job.contact.email)))}
      editing={editing === column.key || (column.key === 'contact' && editing === 'remarks')}
      onEdit={() => column.key === 'assignedTo' ? onReview?.(job) : onEdit(column.key)}
      onNotes={column.key === 'contact' ? () => onEdit('remarks') : undefined}
      onClose={() => onEdit(null)}
      onSaved={onSaved}
    />
  );

  return (
    <tr className="opening-row">
      <td className="row-index" data-label="Index">{rowNumber}</td>
      <td className="job-cell">
        <div className="opening-identity">
          <span className="opening-avatar" aria-hidden="true">
            {job.company?.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase() || <BriefcaseIcon size={16} />}
          </span>
          <div className="opening-heading">
            <button type="button" className="job-title opening-title" onClick={() => onOpen(job)} aria-haspopup="dialog" title="View opening details">
              <OpeningTitle job={job} />
            </button>
            <button type="button" className="company-link opening-company" onClick={() => onOpen(job)} aria-haspopup="dialog" title="View company and opening details">
              {company}
            </button>
            {shownCities(job.cities).length > 0 && (
              <span className="opening-location"><MapPinIcon size={12} />{shownCities(job.cities).join(', ')}</span>
            )}
            {courseName && (
              <span className="job-course opening-course">
                <span className="dot" style={{ background: COURSE_COLORS[job.course] }} aria-hidden="true" />
                {courseName}
              </span>
            )}
          </div>
        </div>
        <WorkingStatus jobId={job._id} />
        {Boolean(job.leftOutBy || summary.any || job.sameCompany?.earlier || job.addedBy) && (
          <span className="job-tags">
            {job.leftOutBy && <span className="reason-pill">{LEFT_OUT_LABELS[job.leftOutBy]}</span>}
            <AddedByPill by={job.addedBy} />
            <HiringAgain same={job.sameCompany} />
            {onReview && (job.contact.phone || job.contact.email) && (
              <button type="button" className="btn btn-sm" aria-haspopup="dialog" onClick={() => onReview(job)}>Review contacts</button>
            )}
            {summary.any && (
              <button
                type="button"
                className="contact-icons-btn"
                onClick={() => onOpen(job)}
                aria-haspopup="dialog"
                aria-label={`${summary.text}. Open ${company}`}
              >
                <ContactIcons contact={job.contact} />
              </button>
            )}
          </span>
        )}
      </td>
      <td className="nowrap" data-label="Experience">
        <span className="opening-experience"><BriefcaseIcon size={13} />{formatExperience(job)}</span>
      </td>
      <td data-label="Found on">
        <ul className="listings">
          {listingOrder(job).map((platform) => (
            <li key={platform}>
              <a className="site-chip" href={job.links[platform]} target="_blank" rel="noopener noreferrer" title={listingTitle(platform)}>
                {platform}
                <ExternalIcon size={12} />
              </a>
            </li>
          ))}
        </ul>
      </td>
      <td className="nowrap muted" data-label="Posted">
        {formatPosted(job.postedAt ?? job.firstSeenAt)}
      </td>

      {CONTACT_COLUMNS.map(cell)}

      {expanded && (
        <>
          <td className="extra-cell" data-label="Salary">
            {job.salaryText || <span className="muted">Not shown</span>}
          </td>
          <td className="extra-cell skills-cell" data-label="Skills">
            <Skills skills={job.skills ?? []} jobTitle={job.title} />
          </td>
          <td className="nowrap muted" data-label="Found by us">
            {formatDate(job.firstSeenAt)}
          </td>
          {EXTRA_COLUMNS.map(cell)}
        </>
      )}
    </tr>
  );
}
