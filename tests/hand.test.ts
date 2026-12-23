import { describe, expect, it } from "vitest";
import { compile, inHand, workSteps } from "@skein/core";
import { names, read } from "./util.js";

describe("holding the work", () => {
  it.each(names("examples"))("%s has in hand only what is made, each stitch in its place", (n) => {
    const whole = compile(read(`examples/${n}.skein`)), p = whole.pattern!;
    for (const step of workSteps(whole, { terms: "us" })) {
      const hand = inHand(whole, step);
      expect(!hand, `${n} ${step.id}`).toBe(!step.parts);
      if (!hand) continue;
      const q = hand.result.pattern!, taken = new Set<number>();
      for (const s of p.stitches) {
        const id = hand.id(s.id);
        if (id === undefined) { expect(step.stitches, `${n} ${step.id}`).not.toContain(s.id); continue; }
        expect([q.stitches[id].kind, q.stitches[id].row, q.stitches[id].indexInRow]).toEqual([s.kind, s.row, s.indexInRow]);
        taken.add(id);
      }
      if (step.moves.length) expect(taken.size, `${n} ${step.id}`).toBe(q.stitches.length);
    }
  });
});
