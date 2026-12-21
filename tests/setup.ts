import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** The CLI tests run the built command, so it is brought up to date first. */
export default function setup(): void {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const tsc = fileURLToPath(new URL("../node_modules/typescript/bin/tsc", import.meta.url));
  for (const p of ["core", "mcp", "cli"]) execFileSync(process.execPath, [tsc, "-p", `packages/${p}/tsconfig.json`], { cwd: root, stdio: "inherit" });
}
