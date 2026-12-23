/** What a licence lets somebody do with the pattern itself. What they crochet from it is theirs either way. */
export interface License {
  id: string;
  /** As people write it, such as "CC BY-SA 4.0". */
  name: string;
  /** In a sentence. */
  summary: string;
  url?: string;
  /** Pass copies on. */
  share: boolean;
  /** Pass on a changed version. */
  adapt: boolean;
  /** Sell the pattern, or use it in something that is sold. */
  sell: boolean;
  /** The author has to be named. */
  credit: boolean;
  /** A changed version has to keep the same licence. */
  alike: boolean;
}

const OWN = { share: false, adapt: false, sell: false, credit: false, alike: false };
const FREE = { share: true, adapt: true, sell: true, credit: false, alike: false };

/** The licences that have a name of their own here, to choose from. */
export const LICENSES: readonly License[] = [
  { id: "public-domain", name: "Public domain", summary: "Nobody holds rights in it: share it, change it and sell it freely.", ...FREE },
  { id: "cc0", name: "CC0", summary: "The author gave up all rights: share it, change it and sell it freely.", url: "https://creativecommons.org/publicdomain/zero/1.0/", ...FREE },
  cc("by", "Share it, change it and sell it, as long as the author is named."),
  cc("by-sa", "Share it, change it and sell it, as long as the author is named and changed versions keep this licence."),
  cc("by-nc", "Share it and change it, but not for money, and name the author."),
  cc("by-nc-sa", "Share it and change it, but not for money. Name the author, and keep this licence on changed versions."),
  cc("by-nd", "Share it as it is, also for money, and name the author. Changed versions are not to be passed on."),
  cc("by-nc-nd", "Share it as it is, but not for money, and name the author. Changed versions are not to be passed on."),
  { id: "personal", name: "Personal use", summary: "For your own use. Ask the author before passing it on.", ...OWN },
  { id: "all-rights-reserved", name: "All rights reserved", summary: "For your own use. Ask the author before passing it on.", ...OWN },
];

function cc(parts: string, summary: string, version = "4.0"): License {
  return {
    id: `cc-${parts}`, name: `CC ${parts.toUpperCase()} ${version}`, summary,
    url: `https://creativecommons.org/licenses/${parts}/${version}/`,
    share: true, adapt: !parts.includes("nd"), sell: !parts.includes("nc"), credit: true, alike: parts.includes("sa"),
  };
}

/** Reads what a file says after `license`, however it is spelled: "CC BY-SA 4.0", "cc-by-sa", "CC0-1.0", "public domain". */
export function licenseOf(text: string | undefined): License | undefined {
  if (!text) return undefined;
  const t = text.toLowerCase().replace(/creative\s*commons/g, "cc").replace(/[\s_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  const m = /^cc-?(by(?:-(?:nc|nd|sa))*)(?:-(\d(?:\.\d)?))?(?:-[a-z-]+)?$/.exec(t);
  if (m) {
    const has = (p: string) => m[1].split("-").includes(p), parts = ["by", has("nc") && "nc", has("nd") ? "nd" : has("sa") && "sa"].filter(Boolean).join("-");
    const known = LICENSES.find((l) => l.id === `cc-${parts}`)!;
    const version = m[2] === undefined ? undefined : m[2].includes(".") ? m[2] : `${m[2]}.0`;
    return version === undefined || version === "4.0" ? known : cc(parts, known.summary, version);
  }
  if (/^cc-?0(-1(\.0)?)?(-universal)?$/.test(t) || t === "cc-zero") return LICENSES[1];
  if (/^(public-domain|pd|no-rights-reserved|unlicense)$/.test(t)) return LICENSES[0];
  if (/^personal(-use)?(-only)?$/.test(t)) return LICENSES.find((l) => l.id === "personal");
  if (/^(all-rights-reserved|copyright|©)$/.test(t)) return LICENSES.find((l) => l.id === "all-rights-reserved");
  return undefined;
}

/** Who made a pattern, and under which terms it comes. */
export interface Credits {
  author?: string;
  /** A licence with a name here, or just the text of the file. */
  license?: License;
  licenseText?: string;
  /** Where the pattern was published. */
  source?: string;
  /** What was changed since the author's version. */
  adapted?: string;
}

/** The header fields that credit a pattern. The rest of `meta` are notes. */
export const CREDIT_FIELDS = ["author", "license", "licence", "source", "adapted"] as const;
export function creditsOf(meta: Readonly<Record<string, string>>): Credits {
  const text = meta.license ?? meta.licence, license = licenseOf(text);
  return {
    ...(meta.author && { author: meta.author }),
    ...(license && { license }),
    ...(text && { licenseText: license?.name ?? text }),
    ...(meta.source && { source: meta.source }),
    ...(meta.adapted && { adapted: meta.adapted }),
  };
}
