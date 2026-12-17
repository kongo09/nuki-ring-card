// Project scripts run inside the dev container, never on the host.
// GUIDE_ALLOW_HOST=1 is the explicit override (used by CI, which has no container).
import { existsSync } from "node:fs";

if (!existsSync("/.dockerenv") && process.env.GUIDE_ALLOW_HOST !== "1") {
  console.error(
    "This script runs inside the dev container. Open the project in the container, " +
      "or set GUIDE_ALLOW_HOST=1 to run it on the host on purpose.",
  );
  process.exit(1);
}
