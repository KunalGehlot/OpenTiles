// The learner's collections on the Library page (P5-08, ADR 0030): a row that shows the whole
// library or one collection, renames or deletes the one shown, and on each card a panel to put the
// piece in collections or take it out. Everything stays on this device: no export, no link.
import { useState } from 'react';
import { FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { Popover } from '../ui/Popover';
import {
  collectionsOf,
  deleteCollection,
  MAX_COLLECTION_NAME,
  renameCollection,
  setInCollection,
  spellingFor,
} from './collections';
import type { LibraryRow } from '../storage/db';
import { t } from '../i18n';

/** The filter row: the whole library, or one collection, with its rename and delete. */
export function CollectionFilter({
  names,
  shown,
  onShow,
}: {
  names: { name: string; count: number }[];
  /** The collection shown, or null for the whole library. */
  shown: string | null;
  onShow: (name: string | null) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  if (names.length === 0) return null;
  return (
    <>
      <div className="chips collection-filter" role="group" aria-label={t('Collections')}>
        <button aria-pressed={shown === null} onClick={() => onShow(null)}>
          {t('All pieces')}
        </button>
        {names.map(({ name, count }) => (
          <button
            key={name}
            aria-pressed={shown === name}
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
        (renaming === shown ? (
          <RenameForm
            name={shown}
            onDone={(to) => {
              setRenaming(null);
              if (to === null) return;
              const name = spellingFor(
                to,
                names.map((n) => n.name).filter((n) => n !== shown),
              );
              void renameCollection(shown, name).then(() => onShow(name));
            }}
          />
        ) : (
          <div className="row collection-actions">
            <button className="quiet" onClick={() => setRenaming(shown)}>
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
                  void deleteCollection(shown).then(() => onShow(null));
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
}: {
  row: LibraryRow;
  id: number;
  /** Every collection in the library. */
  names: string[];
}) {
  const mine = collectionsOf(row);
  const [draft, setDraft] = useState('');
  // A box shows what it was set to at once, until the piece's row comes back changed from the
  // database (a few milliseconds), so it does not flick back in between.
  const base = mine.join('\u0000');
  const [optimistic, setOptimistic] = useState<{ base: string; checked: Record<string, boolean> }>({
    base,
    checked: {},
  });
  const overrides = optimistic.base === base ? optimistic.checked : {};
  const add = () => {
    const name = spellingFor(draft, names);
    if (name === '') return;
    setDraft('');
    void setInCollection(id, name, true);
  };
  return (
    <Popover
      label={t('Collections')}
      icon={<FolderPlus />}
      align="start"
      title={t('Put “{title}” in a collection', { title: row.title })}
    >
      {names.length > 0 && (
        <fieldset className="collection-choices">
          <legend className="field__label">{t('In these collections')}</legend>
          {names.map((name) => (
            <label key={name} className="check">
              <input
                type="checkbox"
                checked={overrides[name] ?? mine.includes(name)}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setOptimistic({ base, checked: { ...overrides, [name]: checked } });
                  void setInCollection(id, name, checked);
                }}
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
