import type { Terms } from "../export/written.js";

const NAMES: [hex: string, en: string, pt: string][] = [
  ["#ffffff", "white", "branco"], ["#f3ead8", "cream", "creme"], ["#d9c7a3", "beige", "bege"], ["#c49a6c", "tan", "castanho-claro"], ["#8a5a3c", "brown", "castanho"], ["#4e3426", "dark brown", "castanho-escuro"],
  ["#c9ccd0", "light grey", "cinzento-claro"], ["#8b9096", "grey", "cinzento"], ["#4a4e52", "dark grey", "cinzento-escuro"], ["#1c1c1e", "black", "preto"],
  ["#d02a30", "red", "vermelho"], ["#8a1f35", "burgundy", "bordô"], ["#c8553d", "rust", "cor de tijolo"], ["#f08030", "orange", "laranja"], ["#f7b99a", "peach", "pêssego"], ["#ff8a78", "coral", "coral"],
  ["#f6d33c", "yellow", "amarelo"], ["#e0a030", "mustard", "mostarda"], ["#f7eca8", "pale yellow", "amarelo-claro"],
  ["#3f9b4b", "green", "verde"], ["#a5d8a0", "light green", "verde-claro"], ["#24502f", "dark green", "verde-escuro"], ["#9cc43c", "lime green", "verde-lima"], ["#7d8045", "olive", "verde-azeitona"], ["#a9e0cc", "mint", "verde-menta"],
  ["#2f8f8c", "teal", "azul-petróleo"], ["#3fc1c9", "turquoise", "turquesa"], ["#a8d0ec", "light blue", "azul-claro"], ["#3a74c4", "blue", "azul"], ["#1f2f5c", "navy", "azul-marinho"],
  ["#7a4aa5", "purple", "roxo"], ["#b9a0dc", "lilac", "lilás"], ["#b48ead", "mauve", "malva"], ["#cf4a5c", "raspberry", "framboesa"], ["#f6b8cc", "light pink", "rosa-claro"], ["#e8689a", "pink", "rosa"], ["#c92a7a", "magenta", "magenta"],
];

/** What people call a colour, for a shopping list: the nearest of a few names. */
export function colorName(hex: string, terms: Terms): string {
  const [r, g, b] = rgb(hex);
  let best = NAMES[0], least = Infinity;
  for (const n of NAMES) {
    const [x, y, z] = rgb(n[0]), mean = (r + x) / 2, d = (2 + mean / 256) * (r - x) * (r - x) + 4 * (g - y) * (g - y) + (2 + (255 - mean) / 256) * (b - z) * (b - z);
    if (d < least) { least = d; best = n; }
  }
  const name = terms === "pt" ? best[2] : best[1];
  return terms === "us" ? name.replace("grey", "gray") : name;
}

function rgb(hex: string): number[] {
  const h = hex.length === 4 ? hex.replace(/[^#]/g, "$&$&") : hex;
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
}
