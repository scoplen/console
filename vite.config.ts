// SPDX-License-Identifier: Apache-2.0
import { fileURLToPath } from "node:url";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const local = (name: string) =>
  fileURLToPath(new URL(`.browser/pkg/${name}`, import.meta.url));
const backendOrigin = process.env.SCOPLEN_BACKEND_ORIGIN;

export default defineConfig({
  plugins: [tailwindcss(), reactRouter()],
  build: {
    assetsInlineLimit: 0,
  },
  resolve: {
    tsconfigPaths: true,
    alias: [
      {
        find: /^@scoplen\/browser\/scoplen_browser_bg\.wasm(\?url)?$/,
        replacement: `${local("scoplen_browser_bg.wasm")}$1`,
      },
      {
        find: /^@scoplen\/browser$/,
        replacement: local("scoplen_browser.js"),
      },
    ],
  },
  worker: {
    format: "es",
  },
  server: backendOrigin
    ? {
        proxy: {
          "/api": {
            target: backendOrigin,
            changeOrigin: false,
            secure: false,
          },
        },
      }
    : undefined,
});
