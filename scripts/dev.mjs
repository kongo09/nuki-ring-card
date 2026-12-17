// "npm run dev": rebuild dist/nuki-ring-card.js whenever a file in src changes.
//
// The bundler's watch mode relies on file change events, and those do not
// cross the Windows-to-container mount. So this compares modification times
// twice a second instead.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite";

const SRC = "src";

function fingerprint() {
  return readdirSync(SRC, { recursive: true })
    .map((file) => {
      const stat = statSync(join(SRC, file));
      return stat.isFile() ? `${file}:${stat.mtimeMs}` : "";
    })
    .join("|");
}

let last = "";
for (;;) {
  const now = fingerprint();
  if (now !== last) {
    last = now;
    try {
      await build({ logLevel: "warn" });
      console.log(`${new Date().toLocaleTimeString()} built dist/nuki-ring-card.js`);
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
}
