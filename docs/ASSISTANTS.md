# Skein for assistants

This page is for an AI assistant that was asked to turn a crochet pattern into a Skein file. Skein is a viewer for crochet patterns: it reads its own text format, checks every row, and shows the pattern as a 3D model, a written pattern, charts and a stitch counter. It does not read any other format, so the file is yours to write.

Read these before you write anything:

- The reference, which is complete and short: [reference.md](reference.md)
- The guide, with a gentler introduction: [guide.md](guide.md)

If you cannot open links, ask the person to paste the reference. Do not write a file from memory of other pattern formats.

## The job

1. **Write down what the pattern says.** Keep its rows, its stitch counts and its order. Do not improve it, and do not fill gaps with guesses: where it is unclear, ask, or mark the place with a `note`.
2. **Use US stitch names**, whatever terms the original is in. A UK `dc` is `sc` in the file, a UK `tr` is `dc`. Skein shows the terms each person prefers. Books from before about 1930 use other names again ("double crochet" is often today's `sc`): decide from how the book describes the stitch. If a term stays unclear, write both readings, render both, and keep the one whose size and shape fit.
3. **State the count of every row**, as in `R3: [sc, inc] x6 (18)`. The counts are how mistakes get found.
4. **Say what you assumed.** `hook` and `gauge` have to be there. If the original states neither, choose what suits its yarn, and say so in a header line such as `assumed "The original names no hook or gauge."`, which Skein shows as a note about the pattern.
5. **Credit the pattern.** Give `author`, `license` and `source` in the header as the original states them. If it states no licence, write `license all rights reserved`. Do not choose a more open licence than the original has.
6. **Describe the finishing** in the `shape` block: stuffing, sewing, eyes, embroidery. These lines also give the model its shape.
7. **Leave open only what the pattern leaves open.** Where the original says "to fit the head" or "repeat until it measures 20 cm", or the person asks for it to their own measurements, use `input` and sums (see *Numbers to choose* in the reference). Otherwise write the numbers of the original. When you do make a pattern to measure, keep the original's numbers as the values it begins with, say so in an `adapted` line, and make sure it gives the stitches of the original at those values.
8. **Hand over the whole file**, as one code block or as a file that ends in `.skein`, every time you change it.

Only work from a pattern the person has the right to use. A Skein file of a pattern is a copy of that pattern.

## Run it before you hand it over

**Never hand over a file that you have not run.** A file is done when the check reports no errors, the measured size fits the original, and you have looked at the rendered pictures yourself and they show what the pattern describes. Writing the file is the smaller part of the job.

If you can run code in any way (a terminal, a code sandbox, a notebook), you must. There are two ways to get the tools.

### The skill: one file, nothing to install

[skein-skill.zip](skein-skill.zip) holds the tools as one file that runs on Node 22 or later, with these pages beside it. Unpack it, or install it as a skill if you support skills, and run:

```
node skein-pattern/skein.mjs check file.skein                  # problems, each with its line and a hint
node skein-pattern/skein.mjs sim file.skein                    # size in cm, length of every row, stretch of the yarn
node skein-pattern/skein.mjs render file.skein --format png --view preview,front,side --out pictures
node skein-pattern/skein.mjs render file.skein --format png --of head.R5     # one part as it is after a row
node skein-pattern/skein.mjs inspect file.skein head.R4[4]     # where one stitch ended up
node skein-pattern/skein.mjs export file.skein                 # the written pattern, to compare with the original
```

If your sandbox has no network, ask the person to download the zip and give it to you.

### The repository

```
git clone https://github.com/daniel-sousa-me/skein && cd skein
pnpm install && pnpm build
pnpm skein check file.skein
```

The commands are the same, as `pnpm skein …`. This needs pnpm. `pnpm skein mcp` runs the same tools as an MCP server.

### The loop

1. `check`, and repair from the top, until there are no errors.
2. `sim`, and compare the size and the rows with the original.
3. `render`, and open every picture. Compare with the photos of the original: are the pieces where they belong, is it upright, is the face in front?
4. `export`, and compare the written pattern with the original, row by row.
5. With inputs, `sim` and `render` again at the smallest and the largest values: `--set head=30cm --set depth=10cm`. `check` tries them all by itself.
6. After every change, again from 1.

When you hand the file over, say what you ran, what the pictures show, where you interpreted or departed from the original, and what could not be expressed.

### Without a way to run code

Only if you truly cannot run code: say so to the person first, so that they know the file is unchecked. Then work with them, in turns:

1. Give them the file, and ask them to add it in Skein: `Add a pattern`, then paste the text.
2. Ask them to open `More`, `Pattern file`, press `Copy a report` (the clipboard symbol), and paste what it copies. The report has every problem with its line and a hint, the stitch counts, the yarn, the measured size of each part, the length of each row, and where the yarn is stretched.
3. Ask for a screenshot of the model if you can read pictures, from the front and from the side.
4. Repair the file and give it back whole. Repeat until the report has no errors and the model looks right.

## Reading a report

- **Errors (`E_…`)** come first. Fix them from the top: after an error, the next row is checked as if the stated count had been met, so one mistake gives one error.
- **`E_COUNT_MISMATCH`, `E_ROW_OVERRUN`, `E_ROW_UNDERRUN`** mean the row does not fit the one before it. Check the original again before you change a number. Patterns do contain misprints: if you find one, say so to the person and write a `note`.
- **The size** should be close to what the pattern says, at its gauge. A size that is far off points to a wrong gauge line or to rows that are missing.
- **Row lengths** show the silhouette: a head grows, stays, and shrinks. A jump points to a wrong repeat.
- **`W_STRAIN`** means that yarn is stretched, usually by a `sew`, `tie` or `pin` that joins the wrong stitches. **`W_UNSEWN_PART`** means that a piece floats: sew it on.

## Getting the shape right

The model follows the stitches, but yarn is soft and many shapes are possible. First get the stitches right, then the sewing, and only then nudge:

- Sew each piece where the original says, by round and stitch: `sew ear[1].R4 flat to head.R4[4]`. Stitches are counted from 1 in the order made. `inspect` says where a stitch lies.
- A toy that is worked from the feet up needs `up body.R1 to body.R9` to stand upright in pictures.
- A weak `tie` or `pin` bends a part, and `stiff` steadies it. `lay` keeps a flat piece flat. Use as few as will do.
- `view 20 50` chooses where the picture in the library is taken from.

## What Skein cannot write yet

The reference lists what there is. If a pattern needs a technique that is not in it, such as Tunisian crochet, hairpin lace or broomstick lace, say so plainly. Do not approximate it with other stitches without telling the person.
