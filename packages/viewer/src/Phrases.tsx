import type { Move, Phrase } from "@skein/core";

const cap = (s: string) => s && s[0].toUpperCase() + s.slice(1);

export type Path = NonNullable<Move["path"]>;

/** Whether a move is the first, or the last, that a phrase asks for. */
function atEdge(edge: "first" | "last", p: Phrase, [here, ...rest]: Path, move: Move): boolean {
  const first = edge === "first", { run, within } = move, end = (q: { at: number; of: number } | undefined) => !q || q.at === (first ? 1 : q.of);
  if (!rest.length) return end(run) && end(within);
  if (here.of !== undefined && here.at !== (first ? 1 : here.of)) return false;
  const inner = p.phrases!.filter((q) => !q.edge && q.item !== undefined), next = inner[first ? 0 : inner.length - 1];
  return next?.item === rest[0].item && atEdge(edge, next, rest, move);
}

/** Where each phrase of a list stands: in hand, made, or still to come. Words and symbols both go by this. */
export function standing(all: Phrase[], path: Path | undefined, move: Move | undefined, over: boolean): { here: boolean; past: boolean; /** The path within a block in hand. */ inside?: Path }[] {
  const at = path?.[0], now = at ? all.findIndex((p) => !p.edge && p.item === at.item) : -1;
  return all.map((p, i) => {
    const here = i === now || (now >= 0 && p.edge !== undefined && p.item === at!.item && atEdge(p.edge, all[now], path!, move!));
    return { here, past: over || (i < now && !here && !p.lead && !p.on), ...(here && p.phrases && path!.length > 1 && { inside: path!.slice(1) }) };
  });
}

/** A row in words: a line for each instruction, and a block for what is repeated or worked in one place, to any depth. */
export function Lines({ phrases, move, full = false }: { phrases: Phrase[]; /** The move in hand. */ move?: Move; /** All of it is made. */ full?: boolean }) {
  const list = (all: Phrase[], path: Path | undefined, over: boolean) => {
    // An increase that stands alone still has two stitches to it.
    const at = path?.[0], turn = move?.run ?? move?.within, where = standing(all, path, move, over);
    return (
      <ul className="phrases">{all.map((p, i) => {
        const { here, past, inside } = where[i];
        if (p.lead) return <li key={i} className="lead">{cap(p.text)}</li>;
        if (!p.phrases) return <li key={i} data-now={here || undefined} data-past={past || undefined}><span>{cap(p.text)}</span>{here && !p.edge && turn && <small>{turn.at - 1} of {turn.of}</small>}{p.on?.count !== undefined && <small>{p.on.count}</small>}</li>;
        const times = p.times !== undefined && (inside && at!.of ? `Repeat ${at!.of} times, ${(at!.at ?? 1) - 1} done` : p.times === 1 ? "Once" : `Repeat ${p.times} times`);
        return (
          <li key={i} className="block" data-place={p.place} data-now={(here && !inside) || undefined} data-past={past || undefined}>
            <b>{[cap(p.text), times].filter(Boolean).join(": ")}</b>
            {list(p.phrases, inside, past)}
          </li>
        );
      })}</ul>
    );
  };
  return list(phrases, move?.path, full);
}

/** A row in one paragraph, with each block held together: how often in front, and the place behind. */
export function Said({ phrases }: { phrases: Phrase[] }) {
  const list = (all: Phrase[]) => all.map((p, i) => (
    <span key={i}>{!p.phrases ? p.text : <span className="held">{p.times !== undefined && <b>{p.times}× </b>}{p.text && !p.place ? p.text : list(p.phrases)}{p.place && <> <b>{p.text}</b></>}</span>}{i < all.length - 1 && (p.phrases || all[i + 1].phrases ? " " : ", ")}</span>
  ));
  return <span className="said">{list(phrases)}</span>;
}
