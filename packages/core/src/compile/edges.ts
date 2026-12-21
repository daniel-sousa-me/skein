import type { Part, Stitch } from "../types.js";

/**
 * The two sides of a piece worked in rows. Rows are turned, so a side holds the start of one row and
 * the end of the next. Side 0 is where the foundation chain begins.
 */
export type Side = 0 | 1;

/** Where work along a finished piece has got to: the side it has reached and the face it shows. */
export interface Reached { piece: Part; side: Side; face: 1 | -1; along: boolean }

/** A place at the edge of a piece. */
export interface EdgePlace { id: number; site: "top" | "underside" | "row-start" | "row-end" }

type Row = Part["rows"][number];

const startOf = (row: Row): Side => (row.direction === 1 ? 0 : 1);
const other = (side: Side): Side => (side === 0 ? 1 : 0);

/** The rows of stitches of a piece, without the chain or the row on other pieces it begins with. */
export function workedRows(piece: Part, stitches: Stitch[]): Row[] {
  return piece.rows.filter((r) => r.stitches.some((id) => stitches[id].counted && stitches[id].anchors.length));
}

/**
 * The ends of rows along one side, in the order they are worked. A first item goes on from the end of the
 * last row without a turn. A later one goes on from where the one before it ended.
 */
export function alongSide(piece: Part, rows: Row[], stitches: Stitch[], opposite: boolean, before: Reached | undefined): { places: EdgePlace[]; reached: Reached } {
  const last = piece.rows[piece.rows.length - 1];
  const here = before?.piece === piece ? before : undefined;
  const natural: Side = here ? (here.along ? other(here.side) : here.side) : other(startOf(last));
  const side = opposite ? (here ? startOf(last) : other(natural)) : natural;
  const face = here?.face ?? last.direction;
  // Going down side 1 shows the same face as a row worked from side 0 to side 1.
  const down = (side === 1) === (face === 1);
  const places = rows.map((r): EdgePlace => {
    const line = r.stitches.filter((id) => stitches[id].counted), starts = startOf(r) === side;
    return { id: starts ? line[0] : line[line.length - 1], site: starts ? "row-start" : "row-end" };
  });
  return { places: down ? places.reverse() : places, reached: { piece, side, face, along: true } };
}

/** Stitches of one row in the order they are worked: back over it after a turn, or on from the side already reached. */
export function alongRow(piece: Part, row: Row, ids: number[], underside: boolean, before: Reached | undefined): { places: EdgePlace[]; reached: Reached } {
  const here = before?.piece === piece ? before : undefined;
  const forward = here !== undefined && here.side === startOf(row);
  const shown = forward ? row.direction : (-row.direction as 1 | -1);
  const places = ids.map((id): EdgePlace => ({ id, site: underside ? "underside" : "top" }));
  return {
    places: forward ? places : places.reverse(),
    // The other side of a chain is worked with the piece upside down.
    reached: { piece, side: forward ? other(startOf(row)) : startOf(row), face: here?.face ?? (underside ? (-shown as 1 | -1) : shown), along: false },
  };
}
