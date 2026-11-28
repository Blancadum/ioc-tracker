import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

function stripExternalAnalyticsForExtension(isExtension: boolean): Plugin {
  return {
    name: "strip-external-analytics-for-extension",
    transformIndexHtml(html) {
      if (!isExtension) return html;
      return html
        .replace(/<script[^>]*googletagmanager\.com[^>]*><\/script>\s*/gi, "")
        .replace(/<script>[\s\S]*?(?:dataLayer|gtm\.js)[\s\S]*?<\/script>\s*/gi, "");
    },
  };
}

export default defineConfig(({ mode }) => {
  const isExtension = mode === "extension";

  return {
    base: "./",
    publicDir: isExtension ? "extension" : "public",
    plugins: [stripExternalAnalyticsForExtension(isExtension)],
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
