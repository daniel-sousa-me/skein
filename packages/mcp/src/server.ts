import { readFile } from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { chartOp, checkOp, chooseSize, setInputs, exportOp, EXTENSION, inspectOp, NAME, REFERENCE, renderOp, simulateOp, TITLE, VERSION, VIEWS, type Terms, type View } from "@skein/core";
import { z } from "zod";
import { PngUnavailable, toPng } from "./png.js";

const input = {
  source: z.string().optional().describe("The pattern text. Give either this or `path`."),
  path: z.string().optional().describe(`Path of a ${EXTENSION} file on this computer.`),
  size: z.string().optional().describe("For a pattern with several sizes: the one to use, such as `M`. Default: the one the file says."),
  set: z.array(z.string()).optional().describe("For a pattern with numbers to choose (`input` lines): the ones to use, each as `name=number`, such as `chest=34cm`. Default: the ones the file says."),
};
const of = z.string().optional().describe("Only one part, such as `head`, or a part as it is after a row, such as `head.R5`. Use it to compare with the photos of a pattern.");
type Input = { source?: string; path?: string; size?: string; set?: string[] };

const readOnly = { readOnlyHint: true, openWorldHint: false };

export function createServer(): McpServer {
  const server = new McpServer({ name: NAME, version: VERSION }, {
    instructions: `${TITLE} compiles crochet patterns written in a small text language. Read \`reference\` once before writing a pattern. Then write it, run \`check\` and repair it from the diagnostics, and look at the result with \`render\`.`,
  });

  server.registerTool("check", {
    title: "Check a pattern", annotations: readOnly, inputSchema: input,
    description: "Compiles a pattern and returns its diagnostics and an estimate of the yarn it takes. Each diagnostic comes with a line, the arithmetic behind it and a hint for the fix. `ok` is false if there is any error.",
  }, (a) => answer(a, checkOp));

  server.registerTool("simulate", {
    title: "Simulate a pattern", annotations: readOnly,
    description: "Relaxes the pattern into its 3D shape and returns measurements in cm: overall and per-part bounds, the circumference of every row, and where the yarn is strained.",
    inputSchema: { ...input, maxSteps: z.number().int().min(1).max(20000).optional().describe("Step limit of the solver."), of },
  }, (a) => answer(a, (source) => simulateOp(source, { maxSteps: a.maxSteps, of: a.of })));

  server.registerTool("render", {
    title: "Draw a pattern", annotations: readOnly,
    description: "Simulates the pattern and returns PNG pictures of it. A pattern with errors is drawn up to them, and `missing` says what was left out. The first part grows downward unless an `up` cue says otherwise, and a `view` cue sets the angle of `model` and `preview`.",
    inputSchema: {
      ...input,
      views: z.array(z.enum(VIEWS as [View, ...View[]])).min(1).max(VIEWS.length).optional().describe("Default: model, which shows the chart symbol of every stitch in its place: a cross for sc, a T for hdc, a T with slashes for dc and up, an oval for ch. `preview` follows the yarn, as in the finished piece. The others are drawn to scale."),
      color: z.enum(["yarn", "stitch", "strain"]).optional().describe("`stitch` gives each kind of stitch its own colour, and `strain` colours the yarn from neutral to red at 15% stretch."),
      width: z.number().int().min(64).max(2048).optional().describe("Width in pixels. Default 640."),
      of,
    },
  }, async (a) => {
    const source = await read(a);
    if (typeof source !== "string") return source;
    const { images, ...rest } = renderOp(source, { views: a.views, colorBy: a.color, width: a.width, of: a.of });
    const data = { ...rest, images: images.map(({ view, colorBy }) => ({ view, colorBy })) };
    const content: CallToolResult["content"] = [{ type: "text", text: JSON.stringify(data) }];
    try {
      for (const i of images) content.push({ type: "image", mimeType: "image/png", data: Buffer.from(await toPng(i.svg)).toString("base64") });
    } catch (e) {
      if (e instanceof PngUnavailable) return failure(e.message);
      throw e;
    }
    return { content };
  });

  server.registerTool("chart", {
    title: "Draw symbol charts", annotations: readOnly,
    description: "Returns a symbol chart of each part as PNG, with a key: rows from the bottom up, rounds from the middle outwards, and the sides of balls and tubes unrolled into rows. Compare it with the chart that a pattern comes with.",
    inputSchema: { ...input, terms: z.enum(["us", "uk", "pt"]).optional().describe("Terms of the key. Default: us."), width: z.number().int().min(64).max(2048).optional().describe("Width in pixels. Default: large enough to read."), of },
  }, async (a) => {
    const source = await read(a);
    if (typeof source !== "string") return source;
    const { charts, ...rest } = chartOp(source, { terms: a.terms as Terms | undefined, of: a.of, width: a.width });
    const content: CallToolResult["content"] = [{ type: "text", text: JSON.stringify({ ...rest, charts: charts.map((c) => ({ part: c.part })) }) }];
    try { for (const c of charts) content.push({ type: "image", mimeType: "image/png", data: Buffer.from(await toPng(c.svg)).toString("base64") }); }
    catch (e) { if (e instanceof PngUnavailable) return failure(e.message); throw e; }
    return { content };
  });

  server.registerTool("export", {
    title: "Write out a pattern", annotations: readOnly,
    description: "Returns the written pattern as Markdown, in US, UK or Portuguese terms.",
    inputSchema: { ...input, terms: z.enum(["us", "uk", "pt"]).optional().describe("Default: us.") },
  }, (a) => answer(a, (source) => exportOp(source, a.terms as Terms | undefined)));

  server.registerTool("inspect", {
    title: "Inspect a stitch, row or part", annotations: readOnly,
    description: "Describes one stitch, row or part: its source line, what it is worked into, what is worked into it, the cues that touch it, and its position and strain.",
    inputSchema: { ...input, ref: z.string().describe("For example `head`, `head.R4`, `head.R4[2]` or `ear[1].tip`.") },
  }, (a) => answer(a, (source) => inspectOp(source, a.ref)));

  server.registerTool("reference", {
    title: "Language reference", annotations: readOnly, inputSchema: {},
    description: "The complete reference of the pattern language, with every diagnostic and nine example patterns.",
  }, () => ({ content: [{ type: "text", text: REFERENCE }] }));

  return server;
}

export async function runStdio(): Promise<void> {
  await createServer().connect(new StdioServerTransport());
}

async function answer(a: Input, op: (source: string) => object): Promise<CallToolResult> {
  const source = await read(a);
  return typeof source === "string" ? { content: [{ type: "text", text: JSON.stringify(op(source)) }] } : source;
}

async function read(a: Input): Promise<string | CallToolResult> {
  if ((a.source === undefined) === (a.path === undefined)) return failure("Give either `source` or `path`.");
  const sized = (source: string) => {
    try { return setInputs(a.size === undefined ? source : chooseSize(source, a.size), a.set ?? []); } catch (e) { return failure((e as Error).message); }
  };
  if (a.source !== undefined) return sized(a.source);
  // Other files are none of this server's business, whoever asks.
  if (!a.path!.endsWith(EXTENSION)) return failure(`\`path\` must name a ${EXTENSION} file.`);
  let source;
  try { source = await readFile(a.path!, "utf8"); }
  catch (e) { return failure(`Cannot read ${a.path}: ${(e as NodeJS.ErrnoException).code ?? e}.`); }
  return sized(source);
}

function failure(text: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text }] };
}
