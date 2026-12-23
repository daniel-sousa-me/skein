import type { Move, Phrase } from "@skein/core";

const cap = (s: string) => s && s[0].toUpperCase() + s.slice(1);

/** A row in words: a line for each instruction, and a block for what is repeated. */
export function Lines({ phrases, move, full = false }: { phrases: Phrase[]; /** The move in hand. */ move?: Move; /** All of it is made. */ full?: boolean }) {
  const list = (all: Phrase[], at: number[] | undefined, over: boolean) => {
    const now = at ? all.findIndex((p) => p.item === at[0]) : -1;
    return (
      <ul className="phrases">{all.map((p, i) => {
        const here = i === now, past = over || i < now;
        return p.phrases ? (
          <li key={i} className="repeat" data-past={past || undefined}>
            <b>{p.text && `${cap(p.text)}: `}{here && move?.repeat ? `Repeat ${move.repeat.at} of ${move.repeat.of}` : `Repeat ${p.times} times`}</b>
            {list(p.phrases, here ? at!.slice(1) : undefined, past)}
          </li>
        ) : (
          <li key={i} data-now={here || undefined} data-past={past || undefined}><span>{cap(p.text)}</span>{here && move?.run && <small>{move.run.at} of {move.run.of}</small>}</li>
        );
      })}</ul>
    );
  };
  return list(phrases, move?.item, full);
}

/** A row in one paragraph, with each repeat held together and its number in front. */
export function Said({ phrases }: { phrases: Phrase[] }) {
  const list = (all: Phrase[], top: boolean) => all.map((p, i) => (
    <span key={i}>{p.phrases ? <><span className="times"><b>{p.times}×</b> {p.phrases.length > 0 && list(p.phrases, false)}</span>{i < all.length - 1 && " "}</> : <>{top && i === 0 ? cap(p.text) : p.text}{i < all.length - 1 && (all[i + 1].phrases ? " " : ", ")}</>}</span>
  ));
  return <>{list(phrases, true)}</>;
}
