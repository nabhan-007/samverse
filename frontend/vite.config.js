import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  // The browser only ever talks to this server: /api is forwarded to Express,
  // so cookies stay same-origin. The e2e run uses its own API port.
  const apiTarget =
    mode === "e2e" ? "http://localhost:5100" : "http://localhost:5000";
  const proxy = {
    "/api": {
      target: apiTarget,
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api/, ""),
    },
  };

  return {
    plugins: [react(), tailwindcss()],
    test: {
      environment: "jsdom",
      setupFiles: "./src/test/setup.js",
      globals: true,
    },
    server: {
      // Vite rejects unknown Host headers; VS Code port forwarding serves the app
      // from a *.devtunnels.ms address, so allow that whole domain.
      allowedHosts: [".devtunnels.ms"],
      proxy,
    },
    preview: { proxy },
  };
});
