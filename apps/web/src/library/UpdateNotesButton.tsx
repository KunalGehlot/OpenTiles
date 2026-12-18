// "Update" on a library piece with notes (P5-13): reads its kept file again with today's importers,
// or a newer MIDI or score file of it, shows the usual import review in update mode in a modal
// dialog, and replaces the piece's notes while its progress, tags and sheet music stay. Like
// "Add the MIDI or score file", it carries its own picker, rights check and review.
import { useEffect, useRef, useState } from 'react';
import { FileUp, RefreshCw } from 'lucide-react';
import { SUPPORTED_EXTENSIONS } from '@opentiles/song-model';
import { href } from '../lib/router';
import { getSetting, setSetting } from '../storage/db';
import type { LibraryItem, LibraryRow } from '../storage/db';
import { getLibraryItem } from '../storage/library';
import { t } from '../i18n';
import { ImportReview } from './ImportReview';
import { pieceNotes, readScoreBytes, readScoreFile, saveErrorMessage } from './pending';
import type { Pending } from './pending';
import { RightsDialog } from './RightsDialog';
import { replaceNotes } from './store';
import { prepareUpdate } from './update';
import type { UpdateTarget } from './update';

type Step =
  | { kind: 'choose' }
  | { kind: 'rights' }
  | { kind: 'review'; pending: Pending; target: UpdateTarget }
  | { kind: 'error'; message: string };

/**
 * A recording's notes would have to be transcribed again, which only the import does; and a piece
 * whose file went missing has nothing to read.
 */
function canReadAgain(item: Pick<LibraryRow, 'format' | 'size'>): boolean {
  return item.format !== 'audio' && item.size > 0;
}

export function UpdateNotesButton({
  item,
}: {
  item: Pick<LibraryRow, 'title' | 'format' | 'size'> & { id: number };
}) {
  const [rightsConfirmed, setRightsConfirmed] = useState<boolean | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const again = canReadAgain(item);

  // A modal <dialog> sits above the library, and Escape closes it.
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (step && !d.open) d.showModal();
    if (!step && d.open) d.close();
  }, [step]);

  /** Reads a file for the review; `read` gets the piece as stored, which the review starts from. */
  const review = async (
    read: (stored: LibraryItem & { id: number }) => Promise<Pending>,
    sameFile: boolean,
  ) => {
    setBusy(true);
    try {
      const stored = await getLibraryItem(item.id);
      if (!stored) throw new Error(t('This piece is not in your library on this device.'));
      const { pending, target } = await prepareUpdate(await read(stored), stored, sameFile);
      setStep({ kind: 'review', pending, target });
    } catch (e) {
      // Import errors from the shared packages are in English; t() shows them translated.
      setStep({ kind: 'error', message: e instanceof Error ? t(e.message) : String(e) });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const chooseFile = () => {
    if (!rightsConfirmed) {
      setStep({ kind: 'rights' });
      return;
    }
    input.current?.click();
  };

  const save = async (pending: Pending, target: UpdateTarget) => {
    try {
      await replaceNotes(target.id, pieceNotes(pending));
    } catch (e) {
      setStep({ kind: 'error', message: saveErrorMessage(e) });
      return;
    }
    setStep(null);
    // The piece opens with its new notes, at the address it had.
    window.location.hash = href({ name: 'practice', source: 'library', id: String(target.id) });
  };

  const name = t('Update the notes of {title}', { title: item.title });
  return (
    <>
      <button
        className="quiet"
        aria-label={name}
        title={name}
        onClick={() => {
          setStep({ kind: 'choose' });
          // Read when the dialog opens rather than by every card on the page; until it is known,
          // "Choose a newer file…" asks for the confirmation, which is safe.
          if (rightsConfirmed === null) {
            void getSetting('rightsConfirmed', false).then(setRightsConfirmed);
          }
        }}
      >
        <RefreshCw /> {t('Update')}
      </button>
      <dialog ref={dialog} className="import-dialog" onClose={() => setStep(null)}>
        {/* Inside the dialog, so the picker is not behind the modal's inert backdrop. */}
        <input
          ref={input}
          type="file"
          hidden
          accept={SUPPORTED_EXTENSIONS.join(',')}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void review(() => readScoreFile(file), false);
          }}
        />
        {step?.kind === 'choose' && (
          <div className="panel stack" aria-labelledby={`update-${item.id}`} aria-busy={busy}>
            <h2 id={`update-${item.id}`}>{t('Update “{title}”', { title: item.title })}</h2>
            <p className="muted">
              {again
                ? t(
                    'Read the file it was imported from again with today’s OpenTiles, which may read more from it, or choose a newer MIDI or score file of the piece, such as one you corrected in your notation program.',
                  )
                : t(
                    'Choose a newer MIDI or score file of the piece, such as one you corrected in your notation program.',
                  )}{' '}
              {t(
                'Its progress, tags and sheet music stay, and you can check the notes before anything changes.',
              )}
            </p>
            <div className="row">
              {again && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    void review((stored) => readScoreBytes(stored.fileName, stored.bytes), true)
                  }
                >
                  <RefreshCw /> {t('Read the kept file again')}
                </button>
              )}
              <button
                className={again ? undefined : 'primary'}
                disabled={busy}
                onClick={chooseFile}
              >
                <FileUp /> {t('Choose a newer file…')}
              </button>
              <button disabled={busy} onClick={() => setStep(null)}>
                {t('Cancel')}
              </button>
            </div>
            {busy && (
              <p className="muted" role="status">
                {t('Loading…')}
              </p>
            )}
          </div>
        )}
        {step?.kind === 'rights' && (
          <RightsDialog
            onConfirm={async () => {
              await setSetting('rightsConfirmed', true);
              setRightsConfirmed(true);
              setStep({ kind: 'choose' });
              input.current?.click();
            }}
            onCancel={() => setStep({ kind: 'choose' })}
          />
        )}
        {step?.kind === 'review' && (
          <ImportReview
            pending={step.pending}
            update={step.target}
            onChange={(pending) => setStep({ ...step, pending })}
            onSave={() => void save(step.pending, step.target)}
            onCancel={() => setStep(null)}
          />
        )}
        {step?.kind === 'error' && (
          <div className="panel stack" role="alert">
            <p className="error">{step.message}</p>
            <div className="row">
              <button onClick={() => setStep(null)}>{t('Close')}</button>
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
