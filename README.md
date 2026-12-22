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

In the viewer, `Follow` takes you through the pattern while you crochet. It holds the piece as you do, with the current row on top and the finished work below, counts the stitches and repeats of the row, and remembers your place. Space or the right arrow is the next stitch, and the down arrow the next row. A Bluetooth page-turner pedal counts too, and `Read aloud` says each stitch, so your hands and eyes stay on the work. It uses only voices on your device, and is hidden when there are none.

The viewer also runs without a server of its own: `packages/viewer/dist` is a plain web page that works from any folder. Every push to `main` puts it on GitHub Pages, at <https://daniel-sousa-me.github.io/skein/>. Patterns stay in your browser there. `Open` and `Save` move them to and from files, and `Share` puts the pattern in the link itself.

`Photo` shows a picture of the original beside the model, to compare the two. It stays in your browser.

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
- `examples/`: ten patterns, and `examples/broken/` with one file per diagnostic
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

Licensed under AGPL-3.0.
