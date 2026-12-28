// node build.mjs <core that is live now>/dist/index.js <out folder>
import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sharedEsbuild } from "../../esbuild.shared.mjs";
const here = (f) => fileURLToPath(new URL(f, import.meta.url)), [old, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
for (const [name, core] of [["old", old], ["new", here("../../packages/core/dist/index.js")]]) await build({ ...sharedEsbuild, entryPoints: [here("worker.mjs")], alias: { "xanima-core": core }, outfile: `${out}/worker-${name}.mjs`, banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' } });
copyFileSync(here("copy-check.mjs"), `${out}/copy-check.mjs`);
