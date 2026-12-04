import { defineConfig } from "vitest/config";
import { fileURLToPath } from "url";

/** Live evaluation suite (hits real services) — run with `npm run eval`. */
export default defineConfig({
  test: {
    environment: "node",
    include: ["eval/**/*.eval.ts"],
    fileParallelism: false,
    // Always show the per-question HIT/MISS lines and the hit rate.
    silent: false,
    reporters: ["verbose"],
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
});
