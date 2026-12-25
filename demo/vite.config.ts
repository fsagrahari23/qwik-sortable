import { fileURLToPath } from "node:url";
import { qwikVite } from "@qwik.dev/core/optimizer";
import { qwikRouter } from "@qwik.dev/router/vite";
import { defineConfig } from "vite";

/** Builds src/routes as a static website in dist/. The library has its own config in the root. */
export default defineConfig({
  root: fileURLToPath(new URL("..", import.meta.url)),
  resolve: {
    alias: {
      "qwik-sortable": fileURLToPath(new URL("../src/index.ts", import.meta.url)),
    },
  },
  plugins: [qwikRouter(), qwikVite()],
});
