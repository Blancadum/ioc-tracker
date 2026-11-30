import { resolve } from "node:path";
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
    server: {
      proxy: {
        "/api/worker": {
          target: "http://127.0.0.1:8095",
          changeOrigin: true,
        },
      },
    },
    preview: {
      proxy: {
        "/api/worker": {
          target: "http://127.0.0.1:8095",
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: isExtension ? "dist-extension" : "dist",
      sourcemap: false,
      rollupOptions: {
        input: {
          main: resolve(__dirname, "index.html"),
          grades: resolve(__dirname, "grades.html"),
          cycle: resolve(__dirname, "cycle.html"),
          todo: resolve(__dirname, "todo.html"),
          news: resolve(__dirname, "news.html"),
          expedient: resolve(__dirname, "expedient.html"),
          info: resolve(__dirname, "info.html"),
          settings: resolve(__dirname, "settings.html"),
        },
      },
    },
    test: {
      environment: "jsdom",
      globals: true,
      include: ["tests/**/*.test.ts"],
    },
  };
});
