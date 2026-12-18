// A library piece's preview before it is opened (P5-08, ADR 0030): what it is, how long it takes,
// its key, hands and range, a picture of its notes, how the learner has done, and Practise or
// Listen from there. Built from the row the library already holds, so it loads no engraver, PDF
// or audio, and nothing leaves the device.
import { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, Eye, Headphones, Play } from 'lucide-react';
import { noteMarks } from '../practice/overview';
import { previewFacts } from './preview';
import { collectionsOf } from './collections';
import { appSettings } from '../settings/store';
import { db } from '../storage/db';
import type { LibraryRow, Progress } from '../storage/db';
import { href } from '../lib/router';
import { isSheetOnly } from './sheet';
import { locale, t } from '../i18n';

/** The notes as a small picture: time across, pitch up, the hands in their colours. */
function NotePicture({ row }: { row: LibraryRow }) {
  const marks = noteMarks(row.song);
  if (marks.length === 0) return null;
  return (
    <svg
      className="piece-preview__notes"
      viewBox="0 0 1000 100"
      preserveAspectRatio="none"
      role="img"
      aria-label={t('The notes of {title}', { title: row.title })}
    >
      {marks.map((m, i) => (
        <rect
          key={i}
          className={m.hand === 'left' ? 'piece-preview__left' : 'piece-preview__right'}
          x={m.x * 1000}
          y={m.y * 92}
          width={Math.max(2, m.width * 1000)}
          height={8}
        />
      ))}
    </svg>
  );
}

function PreviewPanel({
  row,
  id,
  headingId,
  onListen,
  onClose,
}: {
  row: LibraryRow;
  id: number;
  headingId: string;
  onListen: () => void;
  onClose: () => void;
}) {
  // Undefined until it is read; null when there is none. The row shows once it is known.
  const [progress, setProgress] = useState<Progress | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    void db.progress
      .get(`library:${id}`)
      .then((p) => !cancelled && setProgress(p ?? null))
      .catch(() => {
        // Not read: the row stays away rather than say the piece was never practised.
      });
    return () => {
      cancelled = true;
    };
  }, [id]);
  const sheetOnly = isSheetOnly(row);
  const facts = previewFacts(row.song, appSettings().noteSpelling);
  const practice = href({ name: 'practice', source: 'library', id: String(id) });
  const hands = {
    both: t('Both hands'),
    right: t('Right hand'),
    left: t('Left hand'),
    none: t('None'),
  }[facts.hands];
  const collections = collectionsOf(row);
  const rows: [string, string][] = [
    ...(row.song.composer ? ([[t('Composer'), row.song.composer]] as [string, string][]) : []),
    // A sheet-only piece's song holds no notes and placeholder timing: nothing to tell from it.
    ...(sheetOnly
      ? []
      : ([
          ...(facts.key ? [[t('Key'), facts.key]] : []),
          ...(facts.time ? [[t('Time signature'), facts.time]] : []),
          ...(facts.bpm !== undefined
            ? [[t('Tempo'), t('{bpm} beats a minute', { bpm: facts.bpm })]]
            : []),
          [t('Bars'), String(facts.bars)],
          [t('Length'), facts.length],
          [t('Hands'), hands],
          ...(facts.range ? [[t('Range'), facts.range]] : []),
        ] as [string, string][])),
    [t('Sheet music'), row.sheet ? row.sheet.fileName : t('None')],
    ...(row.tags.length > 0 ? ([[t('Tags'), row.tags.join(' · ')]] as [string, string][]) : []),
    ...(collections.length > 0
      ? ([[t('Collections'), collections.join(' · ')]] as [string, string][])
      : []),
    ...(progress === undefined
      ? []
      : ([
          [
            t('Your best'),
            progress && progress.runs > 0
              ? t('{percent} %, last practised on {date}', {
                  percent: Math.round(progress.bestAccuracy * 100),
                  date: new Date(progress.lastPlayedAt).toLocaleDateString(locale()),
                })
              : t('Not practised yet'),
          ],
        ] as [string, string][])),
  ];
  return (
    <div className="panel stack piece-preview">
      <h2 id={headingId}>{row.title}</h2>
      {sheetOnly ? (
        <p className="muted">{t('Sheet only — add the MIDI file to practise')}</p>
      ) : (
        <NotePicture row={row} />
      )}
      <dl className="piece-preview__facts">
        {rows.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="row">
        <a className="button primary" href={practice}>
          {sheetOnly ? <BookOpen /> : <Play />} {sheetOnly ? t('Open') : t('Practise')}
        </a>
        {!sheetOnly && (
          <button onClick={onListen}>
            <Headphones /> {t('Listen')}
          </button>
        )}
        <button onClick={onClose}>{t('Close')}</button>
      </div>
    </div>
  );
}

/** The card's Preview button and its dialog; Escape or Close returns to the button. */
export function PreviewButton({
  row,
  id,
  onListen,
}: {
  row: LibraryRow;
  id: number;
  onListen: () => void;
}) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <>
      <button
        ref={button}
        className="quiet"
        aria-label={t('Preview {title}', { title: row.title })}
        title={t('Preview')}
        onClick={() => setOpen(true)}
      >
        <Eye /> {t('Preview')}
      </button>
      <dialog
        ref={dialog}
        className="import-dialog preview-dialog"
        aria-labelledby={headingId}
        onClose={() => {
          setOpen(false);
          button.current?.focus();
        }}
      >
        {open && (
          <PreviewPanel
            row={row}
            id={id}
            headingId={headingId}
            onListen={onListen}
            onClose={() => setOpen(false)}
          />
        )}
      </dialog>
    </>
  );
}
