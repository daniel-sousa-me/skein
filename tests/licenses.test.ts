import { describe, expect, it } from "vitest";
import { compile, creditsOf, licenseOf, LICENSES } from "@skein/core";

describe("licences", () => {
  it("reads the usual spellings", () => {
    expect(licenseOf("CC BY-SA 4.0")?.id).toBe("cc-by-sa");
    expect(licenseOf("cc-by-sa")?.name).toBe("CC BY-SA 4.0");
    expect(licenseOf("CC-BY-NC-ND-4.0")?.id).toBe("cc-by-nc-nd");
    expect(licenseOf("Creative Commons BY 3.0")).toMatchObject({ id: "cc-by", name: "CC BY 3.0", url: "https://creativecommons.org/licenses/by/3.0/" });
    expect(licenseOf("CC BY-SA 2.0 UK")?.name).toBe("CC BY-SA 2.0");
    expect(licenseOf("CC0-1.0")?.id).toBe("cc0");
    expect(licenseOf("Public Domain")?.id).toBe("public-domain");
    expect(licenseOf("personal use only")?.id).toBe("personal");
    expect(licenseOf("All rights reserved")?.id).toBe("all-rights-reserved");
    expect(licenseOf("ask me")).toBeUndefined();
    expect(licenseOf(undefined)).toBeUndefined();
  });
  it("knows what each one allows", () => {
    const by = (id: string) => LICENSES.find((l) => l.id === id)!;
    expect(by("cc-by")).toMatchObject({ share: true, adapt: true, sell: true, credit: true, alike: false });
    expect(by("cc-by-nc-sa")).toMatchObject({ share: true, adapt: true, sell: false, credit: true, alike: true });
    expect(by("cc-by-nd")).toMatchObject({ share: true, adapt: false, sell: true, alike: false });
    expect(by("personal")).toMatchObject({ share: false, adapt: false, sell: false });
    expect(LICENSES.map((l) => l.name)).toEqual(["Public domain", "CC0", "CC BY 4.0", "CC BY-SA 4.0", "CC BY-NC 4.0", "CC BY-NC-SA 4.0", "CC BY-ND 4.0", "CC BY-NC-ND 4.0", "Personal use", "All rights reserved"]);
  });
  it("takes the credits from the header of a file", () => {
    const { ast, ok } = compile(`pattern "Ball"\nauthor "Ana Lima"\nlicense CC BY-SA 4.0\nsource "https://example.org/ball"\nyarn main: worsted #c8553d\nhook 3.5mm\ngauge 20 sc x 22 rows = 10cm\npart p (rounds spiral):\n  R1: mr 6 (6)\n`);
    expect(ok).toBe(true);
    expect(creditsOf(ast!.meta)).toMatchObject({ author: "Ana Lima", licenseText: "CC BY-SA 4.0", source: "https://example.org/ball", license: { id: "cc-by-sa" } });
    expect(creditsOf({ license: "ask me" })).toEqual({ licenseText: "ask me" });
  });
});
