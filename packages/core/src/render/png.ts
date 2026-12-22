/** Writes a picture of 8-bit red, green and blue as a PNG file, in base64. */
export function pngBase64(rgb: Uint8Array, width: number, height: number): string {
  // Each byte is stored as its difference from the pixel above, which packs well.
  const row = 3 * width, raw = new Uint8Array((row + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (row + 1)] = 2;
    for (let i = 0; i < row; i++) raw[y * (row + 1) + 1 + i] = rgb[y * row + i] - (y ? rgb[(y - 1) * row + i] : 0);
  }
  const out: number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const word = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  const parts: Uint8Array[] = [];
  const chunk = (name: string, data: Uint8Array) => {
    const body = new Uint8Array(4 + data.length);
    for (let i = 0; i < 4; i++) body[i] = name.charCodeAt(i);
    body.set(data, 4);
    parts.push(Uint8Array.from(word(data.length)), body, Uint8Array.from(word(crc(body))));
  };
  parts.push(Uint8Array.from(out));
  chunk("IHDR", Uint8Array.from([...word(width), ...word(height), 8, 2, 0, 0, 0]));
  chunk("IDAT", deflate(raw));
  chunk("IEND", new Uint8Array(0));
  return base64(parts);
}

let table: Int32Array | undefined;
function crc(data: Uint8Array): number {
  table ??= Int32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  let c = -1;
  for (let i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 255] ^ (c >>> 8);
  return ~c;
}

const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];

/** Deflate with a code made for the data. Only runs at a few fixed distances are looked for, which is quick and suits pictures. */
function deflate(raw: Uint8Array): Uint8Array {
  // 0-255 are bytes, 256 is the end, and 257 up are lengths of a repeat of the byte or the pixel before.
  const symbols: number[] = [], extra: number[] = [], far: number[] = [];
  const use = new Float64Array(286);
  for (let i = 0; i < raw.length;) {
    let best = 0, from = 0;
    for (const d of [1, 3]) {
      if (i < d) continue;
      let l = 0;
      while (l < 258 && i + l < raw.length && raw[i + l] === raw[i + l - d]) l++;
      if (l > best) { best = l; from = d; }
    }
    if (best >= 5) {
      let k = LENGTHS.length - 1;
      while (LENGTHS[k] > best) k--;
      symbols.push(257 + k); extra.push(best - LENGTHS[k]); far.push(from === 1 ? 0 : 2); use[257 + k]++;
      i += best;
    } else { symbols.push(raw[i]); extra.push(0); far.push(0); use[raw[i]]++; i++; }
  }
  use[256] = 1;
  const size = codeLengths(use, 15), code = codes(size);
  const out = new Uint8Array(raw.length + (raw.length >> 1) + 1024);
  let at = 0, hold = 0, held = 0;
  const bits = (v: number, n: number) => { hold |= v << held; held += n; while (held >= 8) { out[at++] = hold & 255; hold >>>= 8; held -= 8; } };
  out[at++] = 0x78; out[at++] = 0x01;
  bits(1, 1); bits(2, 2); bits(286 - 257, 5); bits(3 - 1, 5); bits(19 - 4, 4);
  // The lengths themselves are written plainly, 4 bits each: a code of 16 equal lengths.
  for (const k of [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]) bits(k < 16 ? 4 : 0, 3);
  const plain = codes(Uint8Array.from({ length: 16 }, () => 4));
  for (let k = 0; k < 286; k++) bits(plain[size[k]], 4);
  for (const l of [1, 0, 1]) bits(plain[l], 4);
  symbols.forEach((s, i) => {
    bits(code[s], size[s]);
    if (s > 256) { bits(extra[i], LENGTH_BITS[s - 257]); bits(far[i] ? 1 : 0, 1); }
  });
  bits(code[256], size[256]); bits(0, 7);
  let a = 1, b = 0;
  for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b = (b + a) % 65521; }
  out[at++] = b >> 8; out[at++] = b & 255; out[at++] = a >> 8; out[at++] = a & 255;
  return out.subarray(0, at);
}

/** Huffman code lengths. Rare symbols count for a little more until no code is too long. */
function codeLengths(use: Float64Array, most: number): Uint8Array {
  for (let least = 1; ; least *= 4) {
    const nodes = [...use].flatMap((n, k) => (n ? [{ n: Math.max(n, least), k: [k] }] : [])), size = new Uint8Array(use.length);
    if (nodes.length === 1) { size[nodes[0].k[0]] = 1; return size; }
    while (nodes.length > 1) {
      nodes.sort((p, q) => q.n - p.n || q.k[0] - p.k[0]);
      const a = nodes.pop()!, b = nodes.pop()!, k = a.k.concat(b.k);
      for (const s of k) size[s]++;
      nodes.push({ n: a.n + b.n, k });
    }
    if (size.every((l) => l <= most)) return size;
  }
}

/** The codes that belong to the lengths, with their bits turned round, as they are written. */
function codes(size: Uint8Array): Int32Array {
  const out = new Int32Array(size.length);
  let code = 0;
  for (let l = 1; l <= 15; l++) {
    for (let k = 0; k < size.length; k++) if (size[k] === l) {
      let r = 0;
      for (let b = 0; b < l; b++) r |= ((code >> b) & 1) << (l - 1 - b);
      out[k] = r; code++;
    }
    code <<= 1;
  }
  return out;
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64(parts: Uint8Array[]): string {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let n = 0;
  for (const p of parts) { all.set(p, n); n += p.length; }
  const out: string[] = [];
  for (let i = 0; i < all.length; i += 3) {
    const v = (all[i] << 16) | ((all[i + 1] ?? 0) << 8) | (all[i + 2] ?? 0);
    out.push(LETTERS[v >> 18] + LETTERS[(v >> 12) & 63] + (i + 1 < all.length ? LETTERS[(v >> 6) & 63] : "=") + (i + 2 < all.length ? LETTERS[v & 63] : "="));
  }
  return out.join("");
}
