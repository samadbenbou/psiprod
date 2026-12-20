import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
        manualChunks(id) {
          if (id.includes("node_modules/react") || id.includes("node_modules/react-dom") || id.includes("node_modules/react-router") || id.includes("node_modules/scheduler")) return "react";
          if (id.includes("node_modules/motion") || id.includes("node_modules/framer-motion") || id.includes("node_modules/motion-dom") || id.includes("node_modules/motion-utils")) return "motion";
        },
      },
    },
  },
});
