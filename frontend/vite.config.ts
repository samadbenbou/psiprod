import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/**
 * Arabic letters overlap where they join, so see-through text (text-white/60) shows a brighter mark
 * at every join and the words look cut up. This lets text-white/N, text-ink/N and text-fg/N mix with
 * a solid background color instead: styles.css sets --text-over-* in right-to-left pages only, and
 * everywhere else the text stays see-through as Tailwind wrote it.
 */
function solidArabicText(): Plugin {
  return {
    name: "psi-solid-arabic-text",
    transform(code, id) {
      if (!/\.css($|\?)/.test(id)) return;
      return {
        code: code.replace(
          /(?<![-\w])color:\s*color-mix\(in oklab,\s*var\(--color-(white|ink|fg)\) ([\d.]+%),\s*transparent\)/g,
          "color: color-mix(in srgb, var(--color-$1) $2, var(--text-over-$1, transparent))",
        ),
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), solidArabicText()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: process.env.PSI_API || "http://localhost:8080", changeOrigin: true },
      "/uploads": { target: process.env.PSI_API || "http://localhost:8080", changeOrigin: true },
      "/sitemap.xml": { target: process.env.PSI_API || "http://localhost:8080", changeOrigin: true },
      // QR code scans and document authenticity pages are server-rendered (api/render.js).
      "^/(q|v)/": { target: process.env.PSI_API || "http://localhost:8080", changeOrigin: true },
    },
  },
  build: {
    outDir: "dist",
    assetsDir: "assets",
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // The PDF.js worker is an .mjs file: some servers and web views do not serve that extension as JavaScript.
        assetFileNames: (asset) => (asset.names.some((n) => n.endsWith(".mjs")) ? "assets/[name]-[hash].js" : "assets/[name]-[hash][extname]"),
        manualChunks(id) {
          if (id.includes("node_modules/react") || id.includes("node_modules/react-dom") || id.includes("node_modules/react-router") || id.includes("node_modules/scheduler")) return "react";
          if (id.includes("node_modules/motion") || id.includes("node_modules/framer-motion") || id.includes("node_modules/motion-dom") || id.includes("node_modules/motion-utils")) return "motion";
        },
      },
    },
  },
});
