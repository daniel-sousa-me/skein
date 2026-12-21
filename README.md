# Malha

Malha turns a crochet pattern written as text into a checked stitch graph, a written pattern in US, UK or Portuguese terms, and a 3D model you can pull into shape. The same file gives the same bytes on every machine.

```
part ball (rounds spiral):
  R1: mr 6 (6)
  R2: inc x6 (12)
  R3: [sc, inc] x6 (18)
```

Malha is a working name. It appears in `packages/core/src/brand.ts`, the package names and the docs.

## Start

Needs Node 22.18 or later and pnpm.

```
pnpm install
pnpm build
pnpm malha check examples/bear.malha
pnpm malha view examples/bear.malha      # opens on this computer
pnpm malha view examples/bear.malha --host 0.0.0.0   # also from a phone on the same network
```

`view` prints an address with a random key. Anyone with that address can edit the file, so share it with care.

| Command | Does |
| --- | --- |
| `malha check <file>` | Reports problems, each with its line, the arithmetic and a hint |
| `malha sim <file>` | Prints the simulated size, row lengths and yarn stretch |
| `malha render <file>` | Draws the model as SVG or PNG from the front, side, top or an angle |
| `malha export <file>` | Prints the written pattern |
| `malha inspect <file> <ref>` | Describes a stitch, row or part |
| `malha reference`, `malha examples` | Print the language reference and the examples |
| `malha view <file>` | Serves the viewer and keeps it in step with the file |
| `malha mcp` | Runs the MCP server on stdin and stdout |

Every command takes `-` for stdin and `--json`.

## With an assistant

The MCP server offers `check`, `simulate`, `render`, `export`, `inspect` and `reference`. Its configuration after a build:

```json
{ "mcpServers": { "malha": { "command": "node", "args": ["/path/to/repo/packages/cli/dist/main.js", "mcp"] } } }
```

## Repository

- `packages/core`: parser, compiler, exporter, simulator and snapshots, without dependencies
- `packages/cli`, `packages/mcp`, `packages/viewer`: thin layers over core
- `examples/`: nine patterns, and `examples/broken/` with one file per diagnostic
- `docs/REFERENCE.md`: the language. `docs/DECISIONS.md`: where the engine departs from the first spec, and why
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
