---
name: skein-pattern
description: Write a crochet pattern as a Skein file (.skein), and check it by running the Skein tools - compile, simulate, render pictures - before handing it over. Use when somebody asks for a crochet pattern to be turned into a Skein file, for a Skein file to be repaired, or mentions Skein or a .skein file.
---

# Writing a pattern for Skein

Skein is a viewer for crochet patterns. It reads its own text format, checks every row, and shows the pattern as a 3D model, a written pattern, charts and a stitch counter. It reads no other format, so the file is yours to write, and yours to check.

This skill brings the Skein tools with it, as one file that runs on Node 22 or later without installing anything:

```
node <this folder>/skein.mjs check pattern.skein
```

## The rule

**Never hand over a file that you have not run.** A file is done when `check` reports no errors, `sim` gives a size that fits the original, and you have looked at the rendered pictures yourself and they show what the pattern describes. If you cannot run code at all, say so to the person before anything else, and follow "Without a way to run code" in `assistants.md`.

## Steps

1. **Read `reference.md`** in this folder, all of it. It is short, and it is the whole format. `guide.md` is a gentler introduction. Do not write from memory of other pattern notations.
2. **Write the file** from the pattern you were given:
   - Keep its rows, counts and order. Do not improve it, and do not fill gaps with guesses: ask, or mark the place with a `note`.
   - Use today's US stitch names in the file, whatever terms the original uses. A UK `dc` is `sc`. Books from before about 1930 use other names again ("double crochet" is often today's `sc`, "treble" today's `dc`): decide from how the book describes the stitch, or from its turning chains. If a term stays unclear, write both readings, render both, and keep the one whose size and shape fit. Say which you chose.
   - State the count of every row, as in `R3: [sc, inc] x6 (18)`.
   - Give `author`, `license` and `source` as the original states them. If it states no licence, write `license all rights reserved`.
   - `hook` and `gauge` have to be there. If the original states neither, choose what suits its yarn, and say so. Any other header line of the form `name "text"` is shown as a note about the pattern, which is the place for such assumptions: `assumed "The original names no hook or gauge."` The weight of a yarn is free text.
   - Put stuffing, sewing, eyes and embroidery in the `shape` block.
3. **Check it**: `node skein.mjs check pattern.skein`. Repair errors from the top, and run it again until there are none. Before you change a number, read the original again: if the original itself does not add up, tell the person and write a `note`.
4. **Measure it**: `node skein.mjs sim pattern.skein`. Compare the size with what the pattern says, and read the length of the rows: a head grows, stays and shrinks. Repair what `W_STRAIN` and `W_UNSEWN_PART` point to.
5. **Look at it**: `node skein.mjs render pattern.skein --format png --view preview,front,side --out pictures`, then open every picture and look. Compare with the photos of the original if you have them. Are the pieces where they belong? Is it upright? Is the face in front? Without photos, check what the pattern says in words: closed where it closes, flat where it is flat, the proportions of its parts. A small step where a spiral round ends is normal. `--of head` shows one part, and `--of head.R5` a part as it is after a row. `node skein.mjs inspect pattern.skein head.R4[4]` says where a stitch ended up.
6. **Read it back**: `node skein.mjs export pattern.skein` prints the written pattern. Compare it with the original, row by row.
7. **Repeat** from step 3 after every change.
8. **Hand over** the whole file, and say in a few lines: what you ran, what the pictures show, every place where you interpreted or departed from the original, and what Skein could not express.

## Getting the shape right

The model follows the stitches, but yarn is soft and many shapes are possible. First get the stitches right, then the sewing, and only then nudge: a weak `tie` or `pin` bends a part, `stiff` steadies it, `lay` keeps a flat piece flat, `up` says which way is up, and `view` chooses where the picture is taken from. Use as few as will do. A shape that is close is good enough.

## What Skein cannot write

If a pattern needs a technique that is not in the reference, such as Tunisian crochet, hairpin lace or stitches into a finished piece, say so plainly. Write the rest, and mark the place with a `note` that tells the crocheter what to do there. Do not swap in other stitches without saying so.

## Other commands

`assistants.md` says the same as this page for assistants without the skill, so you need not read it. `node skein.mjs help` lists all commands, and `node skein.mjs examples` prints example files. Every command takes `-` for stdin and `--json`. `chart` draws symbol charts as SVG. The viewer itself is at the address the person gave you, or at https://daniel-sousa-me.github.io/skein/: they add your file there with `Add a pattern`.
