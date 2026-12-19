// The learner's collections on the Library page (P5-08, ADR 0030): a row that shows the whole
// library or one collection, renames or deletes the one shown, and on each card a panel to put the
// piece in collections or take it out. Everything stays on this device: no export, no link.
import { useEffect, useRef, useState } from 'react';
import { FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { Popover } from '../ui/Popover';
import {
  collectionKey,
  collectionsOf,
  MAX_COLLECTION_NAME,
  sameCollection,
  setInCollection,
  spellingFor,
} from './collections';
import { db } from '../storage/db';
import type { LibraryRow } from '../storage/db';
import { t } from '../i18n';

/** The filter row: the whole library, or one collection, with its rename and delete. */
export function CollectionFilter({
  names,
  shown,
  onShow,
  onRename,
  onDelete,
  onMoveFocus,
}: {
  names: { name: string; count: number }[];
  /** The collection shown, or null for the whole library. */
  shown: string | null;
  onShow: (name: string | null) => void;
  /** Renames the shown collection and keeps it shown under its new name. */
  onRename: (from: string, to: string) => void;
  /** Deletes the shown collection, shows the whole library and moves the focus to the row. */
  onDelete: (name: string) => void;
  /** After a rename, asks for the focus to go to the row once the page shows the new name. */
  onMoveFocus: () => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  // The focus goes back to Rename once the form that had it is gone.
  const focusRename = useRef(false);
  const renameButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (focusRename.current && renameButton.current) {
      renameButton.current.focus();
      focusRename.current = false;
    }
  });
  if (names.length === 0) return null;
  return (
    <>
      <div className="chips collection-filter" role="group" aria-label={t('Collections')}>
        <button aria-pressed={shown === null} onClick={() => onShow(null)}>
          {t('All pieces')}
        </button>
        {names.map(({ name, count }) => (
          <button
            // By its key, so a rename that changes only the letter case keeps the button (and the
            // focus on it).
            key={collectionKey(name)}
            aria-pressed={shown !== null && sameCollection(shown, name)}
            onClick={() => {
              setRenaming(null);
              onShow(name);
            }}
          >
            <span className="collection-filter__name">{name}</span>{' '}
            <span className="badge">{count}</span>
          </button>
        ))}
      </div>
      {shown !== null &&
        (renaming !== null && sameCollection(renaming, shown) ? (
          <RenameForm
            name={shown}
            onDone={(to) => {
              setRenaming(null);
              if (to === null) {
                focusRename.current = true;
                return;
              }
              const name = spellingFor(
                to,
                names.map((n) => n.name).filter((n) => !sameCollection(n, shown)),
              );
              // Saved as it was: nothing changes, so it ends like Cancel, back on Rename.
              if (name === shown) {
                focusRename.current = true;
                return;
              }
              onMoveFocus();
              onRename(shown, name);
            }}
          />
        ) : (
          <div className="row collection-actions">
            <button ref={renameButton} className="quiet" onClick={() => setRenaming(shown)}>
              <Pencil /> {t('Rename collection')}
            </button>
            <button
              className="danger quiet"
              onClick={() => {
                if (
                  confirm(
                    t('Delete the collection “{name}”? Its pieces stay in your library.', {
                      name: shown,
                    }),
                  )
                ) {
                  onDelete(shown);
                }
              }}
            >
              <Trash2 /> {t('Delete collection')}
            </button>
          </div>
        ))}
    </>
  );
}

function RenameForm({ name, onDone }: { name: string; onDone: (to: string | null) => void }) {
  const [value, setValue] = useState(name);
  return (
    <form
      className="row collection-actions"
      onSubmit={(e) => {
        e.preventDefault();
        onDone(value.trim() === '' ? null : value);
      }}
    >
      <label className="field">
        <span className="field__label">{t('Collection name')}</span>
        <input
          value={value}
          maxLength={MAX_COLLECTION_NAME}
          autoFocus
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onDone(null);
          }}
        />
      </label>
      <button className="primary" type="submit">
        {t('Save')}
      </button>
      <button type="button" onClick={() => onDone(null)}>
        {t('Cancel')}
      </button>
    </form>
  );
}

/** A card's panel: a box per collection, and a field for a new one. */
export function CardCollections({
  row,
  id,
  names,
  shown,
  onMoveFocus,
  onWrite,
  onError,
}: {
  row: LibraryRow;
  id: number;
  /** Every collection in the library. */
  names: string[];
  /** The collection the library shows, which this piece leaves the view with when taken out. */
  shown: string | null;
  /**
   * Asks for the focus to go to the filter row once the page has been drawn with the change, or
   * (false) takes the request back when nothing changed.
   */
  onMoveFocus: (move: boolean) => void;
  /** A write starts (the page's last error goes) or failed (the page says so). */
  onWrite: () => void;
  onError: () => void;
}) {
  const mine = collectionsOf(row);
  const [draft, setDraft] = useState('');
  // A box shows what it was set to at once, while the write is on its way and until the piece's
  // row comes back changed, so it does not flick back in between. When the row changes, or the
  // write changed nothing (the piece is gone, or at its limit), the row is what is shown again.
  const base = mine.map(collectionKey).join('\u0000');
  const [optimistic, setOptimistic] = useState<{ base: string; checked: Record<string, boolean> }>({
    base,
    checked: {},
  });
  if (optimistic.base !== base && Object.keys(optimistic.checked).length > 0) {
    setOptimistic({ base, checked: {} });
  }
  const overrides = optimistic.base === base ? optimistic.checked : {};
  const set = (name: string, inside: boolean) => {
    setOptimistic({ base, checked: { ...overrides, [collectionKey(name)]: inside } });
    onWrite();
    // Taken out of the collection shown, the card leaves the page with the focus in it.
    const leaves = !inside && shown !== null && sameCollection(shown, name);
    if (leaves) onMoveFocus(true);
    const settle = async () => {
      const now = await db.library.get(id);
      const after = (now ? collectionsOf(now) : []).map(collectionKey).join('\u0000');
      if (after !== base) return;
      setOptimistic({ base, checked: {} });
      if (leaves) onMoveFocus(false);
    };
    void setInCollection(id, name, inside).then(settle, () => {
      setOptimistic({ base, checked: {} });
      if (leaves) onMoveFocus(false);
      onError();
    });
  };
  const add = () => {
    const name = spellingFor(draft, names);
    if (name === '') return;
    setDraft('');
    set(name, true);
  };
  return (
    <Popover
      label={t('Collections')}
      name={t('Collections for {title}', { title: row.title })}
      icon={<FolderPlus />}
      align="start"
      title={t('Put “{title}” in a collection', { title: row.title })}
    >
      {names.length > 0 && (
        <fieldset className="collection-choices">
          <legend className="field__label">{t('In these collections')}</legend>
          {names.map((name) => (
            <label key={collectionKey(name)} className="check">
              <input
                type="checkbox"
                checked={
                  overrides[collectionKey(name)] ?? mine.some((n) => sameCollection(n, name))
                }
                onChange={(e) => set(name, e.target.checked)}
              />
              {name}
            </label>
          ))}
        </fieldset>
      )}
      <form
        className="collection-new"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label className="field">
          <span className="field__label">{t('New collection')}</span>
          <input
            value={draft}
            maxLength={MAX_COLLECTION_NAME}
            placeholder={t('For example: This week')}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <button type="submit" disabled={draft.trim() === ''}>
          {t('Add')}
        </button>
      </form>
    </Popover>
  );
}
