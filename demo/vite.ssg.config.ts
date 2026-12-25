import { ssgAdapter } from "@qwik.dev/router/adapters/ssg/vite";
import { extendConfig } from "@qwik.dev/router/vite";
import baseConfig from "./vite.config.ts";

// Vercel and Netlify provide the site's address during their builds.
const { DEMO_ORIGIN, VERCEL_PROJECT_PRODUCTION_URL, URL: NETLIFY_URL } = process.env;
const origin =
  DEMO_ORIGIN ??
  (VERCEL_PROJECT_PRODUCTION_URL ? `https://${VERCEL_PROJECT_PRODUCTION_URL}` : NETLIFY_URL) ??
  "http://localhost:4173";

export default extendConfig(baseConfig, () => ({
  build: {
    ssr: true,
    rolldownOptions: { input: ["@qwik-router-config"] },
  },
  plugins: [ssgAdapter({ origin })],
}));
