import { expect, it } from "vitest";
import { EXAMPLES, REFERENCE } from "@skein/core";
import { goldenPart } from "./golden.js";
import { names, read } from "./util.js";
// @ts-expect-error A plain script without types.
import { embed } from "../scripts/embed.mjs";

goldenPart(0, 4);

it("embeds the current reference and examples", () => {
  expect(read("packages/core/src/embedded.ts").replace(/\r\n/g, "\n"), "Run `pnpm embed`.").toBe(embed());
  expect(Object.keys(EXAMPLES).sort()).toEqual(names("examples"));
  expect(typeof REFERENCE).toBe("string");
});
