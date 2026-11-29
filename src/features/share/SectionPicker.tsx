import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { useLiveQuery } from 'dexie-react-hooks';
import { useStore } from '../../app/store-context';
import type { ID } from '../../domain';
import type { SectionKey } from '../../data/format/sections';
import { estimateBytes, sectionChoices } from '../../data/section-files';
import { formatBytes } from '../settings/storage';
import type { SectionSelection } from './sections';

/**
 * "Whole cemetery" or some sections (plan §14), with each choice's stone count and the
 * estimated file size. Shows nothing when the cemetery has no sections.
 */
export function SectionPicker({
  cemeteryId,
  value,
  onChange,
  photos,
  name,
}: {
  cemeteryId: ID;
  value: SectionSelection;
  onChange: (next: SectionSelection) => void;
  /** Whether full-size photos go, for the estimate. */
  photos: boolean;
  /** Radio group name, unique on the page. */
  name: string;
}) {
  const { i18n } = useLingui();
  const store = useStore();
  const choices = useLiveQuery(() => sectionChoices(store, cemeteryId), [store, cemeteryId]);
  if (!choices || !choices.some((c) => c.key !== null)) return null;

  const picked = value === undefined ? choices : choices.filter((c) => value.includes(c.key));
  const toggle = (k: SectionKey, on: boolean) => {
    const set = new Set(value ?? []);
    if (on) set.add(k);
    else set.delete(k);
    // Keep the cemetery's order, so file names and keys are stable.
    onChange(choices.map((c) => c.key).filter((c) => set.has(c)));
  };
  const size = formatBytes(estimateBytes(picked, photos), i18n.locale);

  return (
    <fieldset className="flex flex-col gap-1" data-testid="section-picker">
      <legend className="text-sm font-medium">
        <Trans>Which part</Trans>
      </legend>
      <label className="flex min-h-12 items-center gap-3">
        <input
          type="radio"
          name={name}
          className="size-5 accent-primary"
          checked={value === undefined}
          onChange={() => onChange(undefined)}
        />
        <Trans>Whole cemetery</Trans>
      </label>
      <label className="flex min-h-12 items-center gap-3">
        <input
          type="radio"
          name={name}
          className="size-5 accent-primary"
          checked={value !== undefined}
          onChange={() => onChange([])}
        />
        <Trans>Some sections</Trans>
      </label>
      {value !== undefined ? (
        <ul className="flex flex-col ps-8">
          {choices.map((c) => (
            <li key={c.key ?? ''}>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={value.includes(c.key)}
                  onChange={(e) => toggle(c.key, e.currentTarget.checked)}
                />
                <span>
                  {c.key === null ? <Trans>No section</Trans> : c.name}{' '}
                  <span className="text-sm text-fg-muted">
                    (<Plural value={c.stones} one="# stone" other="# stones" />)
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-sm text-fg-muted" data-testid="section-estimate">
        <Trans>About {size}</Trans>
      </p>
    </fieldset>
  );
}
