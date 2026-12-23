import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      reportsDirectory: "coverage"
    }
  },
  server: {
    port: 5173,
    proxy: {
      "/auth": "http://127.0.0.1:8000",
      "/conversations": "http://127.0.0.1:8000",
      "/profile": "http://127.0.0.1:8000",
      "/usage": "http://127.0.0.1:8000",
      "/health": "http://127.0.0.1:8000",
      "/documents": "http://127.0.0.1:8000",
      "/config": "http://127.0.0.1:8000",
      "/api": "http://127.0.0.1:8000"
    }
  }
});
