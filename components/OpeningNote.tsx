import { NoteIcon } from './Icons';

export default function OpeningNote({ text }: { text?: string }) {
  if (!text?.trim()) return null;
  return (
    <div className="opening-note">
      <span className="opening-note-label"><NoteIcon size={13} /> Notes</span>
      <p>{text}</p>
    </div>
  );
}
