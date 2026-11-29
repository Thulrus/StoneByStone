import { Trans, useLingui } from '@lingui/react/macro';
import { formatDate, type Monument, type Person } from '../../domain';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { toast } from '../../ui/toast-store';
import { personName } from '../people/search';

export interface PublishedStoneProps {
  stone: Monument | undefined;
  people: readonly Person[];
  photos: readonly { id: string; role: string }[];
  photoUrl: (id: string, thumb?: boolean) => string;
  where: string;
  link: string;
  onNavigate: () => void;
  onClose: () => void;
}

function lifespan(p: Person): string {
  const born = p.birth && p.birth.qualifier !== 'calculated' ? formatDate(p.birth) : '';
  const died = p.death ? formatDate(p.death) : '';
  if (born && died) return `${born} – ${died}`;
  return born || died;
}

/** A published stone for visitors: names, dates, inscription, photos, link, directions. */
export function PublishedStone(props: PublishedStoneProps) {
  const { stone, people, photos, photoUrl, where, link } = props;
  const { t } = useLingui();
  const names = people.map((p) => personName(p) || t`Unnamed person`);

  const share = async () => {
    const title = names[0] ?? t`Grave`;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      toast({ title: t`Link copied` });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      toast({ title: t`Could not share the link`, description: link });
    }
  };

  return (
    <Sheet
      open={stone !== undefined}
      onOpenChange={(o) => {
        if (!o) props.onClose();
      }}
      title={names[0] ?? t`Stone`}
      description={where || undefined}
    >
      {stone ? (
        <div className="flex flex-col gap-3" data-testid="published-stone">
          <ul className="flex flex-col gap-1">
            {people.map((p, i) => (
              <li key={p.id}>
                <span className="font-semibold">{names[i]}</span>
                {lifespan(p) ? <span className="text-fg-muted"> · {lifespan(p)}</span> : null}
                {p.relationshipText ? (
                  <span className="block text-fg-muted">{p.relationshipText}</span>
                ) : null}
              </li>
            ))}
          </ul>
          {photos.length ? (
            <div className="flex gap-2 overflow-x-auto">
              {photos.map((f) => (
                <a key={f.id} href={photoUrl(f.id)} target="_blank" rel="noreferrer">
                  <img
                    src={photoUrl(f.id, true)}
                    alt={t`Photo of the stone`}
                    className="h-32 w-auto rounded-lg"
                    loading="lazy"
                  />
                </a>
              ))}
            </div>
          ) : null}
          {stone.inscription?.text ? (
            <p className="whitespace-pre-line">{stone.inscription.text}</p>
          ) : null}
          {stone.epitaph ? <p className="italic text-fg-muted">{stone.epitaph}</p> : null}
          <div className="flex flex-wrap gap-2">
            {stone.position ? (
              <Button size="lg" onClick={props.onNavigate}>
                <Trans>Take me there</Trans>
              </Button>
            ) : (
              <p className="text-fg-muted">
                <Trans>This stone has no position on the map.</Trans>
              </p>
            )}
            <Button variant="secondary" size="lg" onClick={() => void share()}>
              <Trans>Share link</Trans>
            </Button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}
