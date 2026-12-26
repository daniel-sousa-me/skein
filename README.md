# Skein

Skein turns a crochet pattern written as text into a checked stitch graph, a written pattern in US, UK or Portuguese terms, and a 3D model you can pull into shape. The same file gives the same bytes on every machine.

```
part ball (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3: [sc, inc] x6 (18)
```

Skein is a working name. It appears in `packages/core/src/brand.ts`, the package names and the docs.

## Start

Needs Node 22.18 or later and pnpm.

```
pnpm install
pnpm build
pnpm skein check examples/bear.skein
pnpm skein view examples/bear.skein      # opens on this computer
pnpm skein view examples/bear.skein --host 0.0.0.0   # also from a phone on the same network
```

The viewer opens on your patterns, with how far you are in each. `Add a pattern` takes a file or pasted text, and there are examples to try. A pattern has three views, always beside its model:

- **Overview**: what you need, the finished size, what you will do, and your notes. Change the colours, the size or the gauge here.
- **Make**: the whole pattern as a running list, with the row in hand open. Rows are in chart symbols or in words, as you choose. Symbols get the colour of the yarn as you make them. Four arrow keys go one stitch or a row back or forward (a double tap at the start of a repeat or a run takes all of it), and a tap on any row goes there. The model beside it is held as you hold the piece, with the current row on top. Each stitch is explained behind its `?`, and your place is kept. Space or the right arrow is the next stitch, and the down arrow the next row. A Bluetooth page-turner pedal counts too, and `Read aloud` says each stitch, with voices on your device only.
- **Read**: the written pattern in US, UK or Portuguese terms, in full or abbreviated, as symbol charts, or as a table of counts.

The same pattern can be made more than once: `Make another` begins it again with its own progress, notes and photo, and what is finished has a shelf of its own. A newer file can take the place of a pattern and keep its progress. The viewer can be installed from the browser, and then opens without a connection.

For assistants there is a skill, built into `skill/dist` and offered by the site as `docs/skein-skill.zip`: the tools as one file that needs only Node, with instructions to check, measure and look at a pattern before handing it over.

A pattern says who made it and under which licence: `author`, `license` and `source` in its header are shown with its name, and a known licence is drawn as symbols for what it allows.

The format is explained in [docs/GUIDE.md](docs/GUIDE.md), in full in [docs/REFERENCE.md](docs/REFERENCE.md), and for assistants in [docs/ASSISTANTS.md](docs/ASSISTANTS.md). The build puts all three beside the viewer as web pages, under `docs/`.

`Print` makes a magazine with a cover, a leaflet or plain pages, on A4, Letter, A5 or A6, in the colours of the pattern, and shows the pages first.

`More` has sharing, printing, saving, and the pattern file itself, with its problems, completion, help, and `Pull into shape`, which turns a dragged stitch into a `pin`. `How to crochet` goes from holding the hook to every stitch.

The viewer also runs without a server of its own: `packages/viewer/dist` is a plain web page that works from any folder. Every push to `main` puts it on GitHub Pages, at <https://daniel-sousa-me.github.io/skein/>. Patterns stay in your browser there. They can be opened from files and saved to them, and a shared link holds the whole pattern.

The model has three looks, behind the view button: `Realistic` as the finished piece will be, `Simple` with one plain bar for each stitch, and `Symbols` with the symbols of crochet charts. While making there is also a flat `Chart`, which takes the colours of the yarn as the work goes on.

A photo of the original can stand beside the model (`View`), to compare the two. It stays in your browser.

`view` prints an address with a random key. Anyone with that address can edit the file, so share it with care.

| Command | Does |
| --- | --- |
| `skein check <file>` | Reports problems, each with its line, the arithmetic and a hint, and estimates the yarn |
| `skein sim <file>` | Prints the simulated size, row lengths and yarn stretch |
| `skein render <file>` | Draws the model as SVG or PNG: with the chart symbol of every stitch (`model`), as finished yarn (`preview`), or from the front, side and top to scale. `--of head.R5` draws one part as it is after a row |
| `skein chart <file>` | Draws a symbol chart of each part, with a key |
| `skein export <file>` | Prints the written pattern, or with `--format html` a page to print, with a picture |
| `skein inspect <file> <ref>` | Describes a stitch, row or part |
| `skein reference`, `skein examples` | Print the language reference and the examples |
| `skein view <file>` | Serves the viewer and keeps it in step with the file |
| `skein mcp` | Runs the MCP server on stdin and stdout |

Every command takes `-` for stdin and `--json`. `--size M` chooses one size of a pattern that has several.

## With an assistant

The MCP server offers `check`, `simulate`, `render`, `chart`, `export`, `inspect` and `reference`. Its configuration after a build:

```json
{ "mcpServers": { "skein": { "command": "node", "args": ["/path/to/repo/packages/cli/dist/main.js", "mcp"] } } }
```

## Repository

- `packages/core`: parser, compiler, exporter, simulator and snapshots, without dependencies
- `packages/cli`, `packages/mcp`, `packages/viewer`: thin layers over core
- `examples/`: the patterns of the library, each with its author, licence and source, a few test patterns, and `examples/broken/` with one file per diagnostic
- `docs/REFERENCE.md`: the language. `docs/DECISIONS.md`: where the engine departs from the first spec, and why. `docs/TODO.md`: what comes next
- `tests/golden/`: expected exports, measurements and snapshots, compared byte for byte

```
pnpm test            # unit, shape, golden, CLI and MCP tests
pnpm golden          # rewrites the golden files after a deliberate change
pnpm embed           # copies the reference and examples into core after editing them
pnpm test:browsers   # compares Chromium, Firefox and WebKit with Node
pnpm test:viewer     # drives the viewer on a phone-sized and a wide screen
```

The two browser checks need `pnpm exec playwright install`, or `CHROMIUM_PATH` for an installed Chromium.

Licensed under AGPL-3.0. The letters are M PLUS Rounded 1c, under the SIL Open Font License (`packages/viewer/public/font-license.txt`).
