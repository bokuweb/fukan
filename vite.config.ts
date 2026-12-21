import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

const shim = fileURLToPath(new URL("./src/quint-browser.cjs", import.meta.url));

export default defineConfig({
  optimizeDeps: {
    entries: ["index.html", "src/quint.worker.ts"],
    rolldownOptions: {
      transform: {
        define: { "process.env.QUINT_RETRY_NONDET_SMALLER_THAN": "undefined" },
      },
    },
  },
  resolve: {
    alias: {
      util: shim,
      "node:util": shim,
      assert: shim,
      "cli-progress": shim,
    },
  },
});
