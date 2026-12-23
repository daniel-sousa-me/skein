import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Writes the service worker, with the names of all files of the build, so that the app works without a connection. */
function offline(): Plugin {
  return {
    name: "offline", apply: "build",
    closeBundle() {
      const dist = fileURLToPath(new URL("./dist/", import.meta.url));
      // The skill is large, and only assistants fetch it.
      const files = (readdirSync(dist, { recursive: true, withFileTypes: true }) as import("node:fs").Dirent[]).filter((f) => f.isFile()).map((f) => `${f.parentPath.slice(dist.length).replace(/\\/g, "/")}/${f.name}`.replace(/^\//, "")).filter((f) => f !== "sw.js" && !f.endsWith(".zip")).sort();
      const hash = createHash("sha256");
      for (const f of files) hash.update(f).update(readFileSync(dist + f));
      writeFileSync(`${dist}sw.js`, readFileSync(fileURLToPath(new URL("./sw.js", import.meta.url)), "utf8").replace("__VERSION__", hash.digest("hex").slice(0, 12)).replace('"__FILES__"', JSON.stringify(files.map((f) => f.replace(/(^|\/)index\.html$/, "$1") || "./"))));
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), offline()],
  resolve: { alias: { "@skein/core": fileURLToPath(new URL("../core/src/index.ts", import.meta.url)) } },
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 2000 },
});
