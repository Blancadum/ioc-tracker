import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

function stripWebPwaLinksForExtension(isExtension: boolean): Plugin {
  return {
    name: "strip-web-pwa-links-for-extension",
    transformIndexHtml(html) {
      if (!isExtension) return html;
      return html.replace(/<link[^>]*manifest\.webmanifest[^>]*>\s*/gi, "");
    },
  };
}

export default defineConfig(({ mode }) => {
  const isExtension = mode === "extension";

  return {
    base: "./",
    publicDir: isExtension ? "extension" : "public",
    plugins: [stripWebPwaLinksForExtension(isExtension)],
    build: {
      outDir: isExtension ? "dist-extension" : "dist",
      sourcemap: false,
    },
    test: {
      environment: "jsdom",
      globals: true,
      include: ["tests/**/*.test.ts"],
    },
  };
});
