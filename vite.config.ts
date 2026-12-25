import { fileURLToPath } from "node:url";
import { qwikVite } from "@qwik.dev/core/optimizer";
import { qwikRouter } from "@qwik.dev/router/vite";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  build: {
    outDir: "lib",
    target: "es2022",
    lib: {
      entry: "./src/index",
      formats: ["es"],
      // The .qwik suffix tells the consumer's Qwik optimizer to process these files.
      fileName: (_format, entryName) => `${entryName}.qwik.mjs`,
    },
    rolldownOptions: {
      output: { preserveModules: true, preserveModulesRoot: "src" },
      external: [/^node:.*/, /^@qwik\.dev\/core(\/.*)?$/],
    },
  },
  resolve: {
    alias: {
      "qwik-sortable": fileURLToPath(new URL("./src/index.ts", import.meta.url)),
    },
  },
  // The router only powers the demo in src/routes, it is not part of the library.
  plugins: mode === "lib" ? [qwikVite()] : [qwikRouter(), qwikVite()],
}));
