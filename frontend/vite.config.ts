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
      "/auth": "http://localhost:8000",
      "/conversations": "http://localhost:8000",
      "/profile": "http://localhost:8000",
      "/usage": "http://localhost:8000",
      "/health": "http://localhost:8000",
      "/documents": "http://localhost:8000",
      "/config": "http://localhost:8000",
      "/api": "http://localhost:8000"
    }
  }
});
