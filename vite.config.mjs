import { defineConfig } from "vite";

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  build: {
    outDir: "dist",
    emptyOutDir: true
  },
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true
      },
      "/share": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true
      },
      "/sitemap.xml": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true
      },
      "/robots.txt": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true
      }
    }
  }
});
