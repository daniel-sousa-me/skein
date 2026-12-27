#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  chartOp, checkOp, checkText, chooseSize, setInputs, diagnosticsText, EXAMPLES, exportOp, EXTENSION, inspectOp, inspectText, NAME, pageOp, REFERENCE, refOf, renderOp, simulateOutcome, simText, solve, VERSION, VIEWS,
  type ColorBy, type Diagnostic, type Terms, type View,
} from "@skein/core";

const USAGE = `${NAME} ${VERSION}: compile, simulate and draw crochet patterns

  ${NAME} check <file>            Report problems. Exits with 1 if there is an error.
  ${NAME} sim <file>              Simulate and print measurements.
      --out <file.json>          Also write positions and strain.
      --max-steps <n>            Stop the solver after n steps.
      --of <ref>                 Only one part, such as head, or a part as it is after a
                                 row, such as head.R5.
  ${NAME} render <file>           Draw the simulated model.
      --view <list>              model, preview, front, side, top, iso (default model),
                                 separated by commas. preview shows soft yarn.
      --format svg|png           Default svg.
      --color yarn|stitch|strain
                                 Default yarn. stitch gives each kind its own colour.
      --width <pixels>           Default 640.
      --of <ref>                 As for sim.
      --out <dir>                Default: the current folder.
  ${NAME} export <file>           Print the written pattern.
      --terms us|uk|pt           Default us.
      --format text|html         html is a page to print, with a picture. Default text.
      --charts                   With html: add a symbol chart of each part.
  ${NAME} chart <file>            Draw a symbol chart of each part, with a key.
      --format svg|png           Default svg.
      --terms us|uk|pt           For the key. Default us.
      --width <pixels>           Default: large enough to read.
      --of <ref>, --out <dir>    As for render.
  ${NAME} inspect <file> <ref>    Describe a part, row or stitch, such as head.R4[2].
  ${NAME} reference               Print the language reference.
  ${NAME} examples [name]         List the example patterns, or print one.
  ${NAME} view <file>             Serve the viewer and keep it in step with the file.
      --port <n>                 Default 4173.
      --host <address>           Default 127.0.0.1. Use 0.0.0.0 to open it from a phone.
  ${NAME} mcp                     Run the MCP server on stdin and stdout.

Use - as the file to read from stdin. Every command takes --json. For a pattern with several
sizes, --size <name> chooses one. For a pattern with numbers to choose, --set <name>=<number> sets one,
such as --set chest=34cm, and can be given several times.`;

class UsageError extends Error {}

const OPTIONS = {
  json: { type: "boolean" }, help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
  out: { type: "string" }, "max-steps": { type: "string" }, view: { type: "string" }, format: { type: "string" }, color: { type: "string" },
  width: { type: "string" }, terms: { type: "string" }, port: { type: "string" }, host: { type: "string" }, of: { type: "string" }, charts: { type: "boolean" }, size: { type: "string" }, set: { type: "string", multiple: true },
} as const;
type Option = keyof typeof OPTIONS;

const ALLOWED: Record<string, { options: Option[]; operands: [number, number]; needs?: string }> = {
  check: { options: ["size", "set"], operands: [1, 1], needs: "a file" },
  sim: { options: ["size", "set", "out", "max-steps", "of"], operands: [1, 1], needs: "a file" },
  render: { options: ["size", "set", "out", "view", "format", "color", "width", "of"], operands: [1, 1], needs: "a file" },
  export: { options: ["size", "set", "terms", "format", "charts"], operands: [1, 1], needs: "a file" },
  chart: { options: ["size", "set", "out", "format", "terms", "width", "of"], operands: [1, 1], needs: "a file" },
  inspect: { options: ["size", "set"], operands: [2, 2], needs: "a file and a reference such as head.R4[2]" },
  reference: { options: [], operands: [0, 0] },
  examples: { options: [], operands: [0, 1] },
  view: { options: ["port", "host"], operands: [1, 1], needs: "a file" },
  mcp: { options: [], operands: [0, 0] },
};

async function main(argv: string[]): Promise<number> {
  let parsed;
  try { parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true }); }
  catch (e) { throw new UsageError((e as Error).message.split(". ")[0] + "."); }
  const { values: o, positionals } = parsed;
  const [command, ...operands] = positionals;
  if (o.version) { print(o.json ? { version: VERSION } : VERSION); return 0; }
  if (o.help || command === undefined || command === "help") {
    if (o.help || command === "help") { print(o.json ? { usage: USAGE } : USAGE); return 0; }
    throw new UsageError("No command given.");
  }
  if (!Object.hasOwn(ALLOWED, command)) throw new UsageError(`There is no command "${command}".`);
  const rule = ALLOWED[command];
  if (operands.length < rule.operands[0]) throw new UsageError(`\`${command}\` needs ${rule.needs}.`);
  if (operands.length > rule.operands[1]) throw new UsageError(`\`${command}\` does not take "${operands[rule.operands[1]]}".`);
  for (const k of Object.keys(o) as Option[]) if (k !== "json" && !rule.options.includes(k)) throw new UsageError(`\`${command}\` has no option --${k}.`);
  const file = operands[0];
  const load = async () => {
    const source = await read(file);
    try { return setInputs(o.size === undefined ? source : chooseSize(source, o.size), o.set ?? []); } catch (e) { throw new UsageError((e as Error).message); }
  };

  /** Prints JSON, or text with the diagnostics on stderr. */
  const finish = (data: { ok: boolean; diagnostics: Diagnostic[] }, text: () => string): number => {
    if (o.json) print(data);
    else {
      if (data.diagnostics.length) process.stderr.write(diagnosticsText(data.diagnostics) + "\n\n");
      if (data.ok) print(text());
    }
    return data.ok ? 0 : 1;
  };

  switch (command) {
    case "check": {
      const r = checkOp(await load());
      print(o.json ? r : checkText(r));
      return r.ok ? 0 : 1;
    }
    case "sim": {
      const maxSteps = o["max-steps"] === undefined ? undefined : integer("max-steps", o["max-steps"], 1, 1e6);
      const solved = solve(await load(), { maxSteps, of: o.of });
      const { pattern, sim } = solved;
      if (o.out !== undefined && pattern && sim)
        await writeFile(o.out, JSON.stringify({
          format: 1, name: pattern.name, unit: "mm", refs: pattern.stitches.map((s) => refOf(pattern, s.id)),
          positions: Array.from(sim.positions), strain: Array.from(sim.strain, (v) => Math.round(v * 1e4) / 1e4),
          converged: sim.converged, steps: sim.steps, measurements: sim.measurements,
        }) + "\n");
      const r = simulateOutcome(solved);
      return finish(r, () => simText(r) + (o.out !== undefined ? `\nWrote ${o.out}` : ""));
    }
    case "render": {
      const views = (o.view ?? "model").split(",").map((v) => oneOf("view", v.trim(), VIEWS));
      const format = oneOf("format", o.format ?? "svg", ["svg", "png"]);
      const colorBy = oneOf<ColorBy>("color", o.color ?? "yarn", ["yarn", "stitch", "strain"]);
      const width = o.width === undefined ? undefined : integer("width", o.width, 64, 4096);
      const { images, ...rest } = renderOp(await load(), { views: [...new Set<View>(views)], colorBy, width, of: o.of });
      const dir = o.out ?? ".";
      const stem = (file === "-" ? "pattern" : basename(file, extname(file))) + (o.of === undefined ? "" : `-${o.of.replace(/[^\w]+/g, "-").replace(/-+$/, "")}`);
      const toPng = format === "png" ? (await import("@skein/mcp")).toPng : undefined;
      const written: { view: View; colorBy: ColorBy; format: string; path: string }[] = [];
      if (images.length) await mkdir(dir, { recursive: true });
      for (const i of images) {
        const path = join(dir, `${stem}-${i.view}${colorBy === "yarn" ? "" : `-${colorBy}`}.${format}`);
        await writeFile(path, toPng ? await toPng(i.svg) : i.svg);
        written.push({ view: i.view, colorBy, format, path });
      }
      const wrote = () => written.map((w) => `Wrote ${w.path}`).join("\n"), code = finish({ ...rest, images: written } as { ok: boolean; diagnostics: Diagnostic[] }, wrote);
      if (!rest.ok && written.length && !o.json) print(`${wrote()}\nBecause of the errors, ${written.length > 1 ? "these pictures leave" : "this picture leaves"} out ${rest.missing || "nothing but cues"}.`);
      return code;
    }
    case "chart": {
      const format = oneOf("format", o.format ?? "svg", ["svg", "png"]), dir = o.out ?? ".";
      const width = o.width === undefined ? undefined : integer("width", o.width, 64, 4096);
      const { charts, ...rest } = chartOp(await load(), { terms: oneOf<Terms>("terms", o.terms ?? "us", ["us", "uk", "pt"]), of: o.of, width });
      const toPng = format === "png" ? (await import("@skein/mcp")).toPng : undefined, stem = file === "-" ? "pattern" : basename(file, extname(file));
      const written: { part: string; format: string; path: string }[] = [];
      if (charts.length) await mkdir(dir, { recursive: true });
      for (const c of charts) {
        const path = join(dir, `${stem}-${o.of === undefined ? c.part : o.of.replace(/[^\w]+/g, "-").replace(/-+$/, "")}-chart.${format}`);
        await writeFile(path, toPng ? await toPng(c.svg) : c.svg);
        written.push({ part: c.part, format, path });
      }
      return finish({ ...rest, charts: written } as { ok: boolean; diagnostics: Diagnostic[] }, () => written.map((w) => `Wrote ${w.path}`).join("\n"));
    }
    case "export": {
      const html = oneOf("format", o.format ?? "text", ["text", "html"]) === "html", terms = oneOf<Terms>("terms", o.terms ?? "us", ["us", "uk", "pt"]);
      if (o.charts && !html) throw new UsageError("--charts needs --format html. To draw charts by themselves, use `chart`.");
      const source = await load(), r = html ? pageOp(source, terms, o.charts) : exportOp(source, terms);
      return finish(r, () => r.text!.trimEnd());
    }
    case "inspect": {
      const r = inspectOp(await load(), operands[1]);
      return finish(r, () => inspectText(r.result!));
    }
    case "reference": print(o.json ? { reference: REFERENCE } : REFERENCE.trimEnd()); return 0;
    case "examples": {
      if (file === undefined) { print(o.json ? { examples: Object.keys(EXAMPLES) } : Object.keys(EXAMPLES).join("\n")); return 0; }
      const name = file.endsWith(EXTENSION) ? file.slice(0, -EXTENSION.length) : file;
      if (!Object.hasOwn(EXAMPLES, name)) throw new UsageError(`There is no example "${name}". The examples are ${Object.keys(EXAMPLES).join(", ")}.`);
      print(o.json ? { name, source: EXAMPLES[name] } : EXAMPLES[name].trimEnd());
      return 0;
    }
    case "view": {
      const { serve } = await import("./view.js");
      const source = await read(file);
      const server = await serve({ file: file === "-" ? undefined : resolve(file), source, port: o.port === undefined ? 4173 : integer("port", o.port, 0, 65535), host: o.host ?? "127.0.0.1" });
      print(o.json ? { urls: server.urls } : `Viewing ${file === "-" ? "the pattern from stdin" : file}\n${server.urls.map((u) => `  ${u}`).join("\n")}\nPress Ctrl+C to stop.`);
      await server.closed;
      return 0;
    }
    default: {
      const { runStdio } = await import("@skein/mcp");
      await runStdio();
      await new Promise<void>((done) => process.stdin.once("close", done).once("end", done));
      return 0;
    }
  }
}

async function read(file: string): Promise<string> {
  if (file === "-") {
    const chunks: Buffer[] = [];
    for await (const c of process.stdin) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8");
  }
  try { return await readFile(file, "utf8"); }
  catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    throw new UsageError(code === "ENOENT" ? `There is no file "${file}".` : `Cannot read "${file}" (${code}).`);
  }
}

function oneOf<T extends string>(option: string, value: string, choices: readonly T[]): T {
  if (!choices.includes(value as T)) throw new UsageError(`--${option} must be ${choices.join(", ")}, not "${value}".`);
  return value as T;
}
function integer(option: string, value: string, min: number, max: number): number {
  const n = Number(value);
  if (!/^\d+$/.test(value) || n < min || n > max) throw new UsageError(`--${option} must be a whole number from ${min} to ${max}, not "${value}".`);
  return n;
}
function print(v: string | object): void { process.stdout.write((typeof v === "string" ? v : JSON.stringify(v, null, 2)) + "\n"); }

// Piping into `head` closes stdout early, which is not an error.
process.stdout.on("error", (e: NodeJS.ErrnoException) => { if (e.code === "EPIPE") process.exit(0); throw e; });

main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e: unknown) => {
  const message = e instanceof Error ? e.message : String(e);
  if (process.argv.includes("--json")) print({ ok: false, error: message });
  else process.stderr.write(`${NAME}: ${message}\n${e instanceof UsageError ? `Run \`${NAME} help\` for the commands.\n` : ""}`);
  process.exitCode = 2;
});
