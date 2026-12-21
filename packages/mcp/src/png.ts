/** Turns a snapshot into PNG. The rasteriser is an optional dependency, so it can be missing. */
export async function toPng(svg: string): Promise<Uint8Array> {
  let Resvg: typeof import("@resvg/resvg-js").Resvg;
  try { ({ Resvg } = await import("@resvg/resvg-js")); }
  catch { throw new PngUnavailable("PNG output needs the optional package @resvg/resvg-js, which is not installed. SVG works without it."); }
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
}

export class PngUnavailable extends Error {}
