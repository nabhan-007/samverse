import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Vite rejects unknown Host headers; VS Code port forwarding serves the app
    // from a *.devtunnels.ms address, so allow that whole domain.
    allowedHosts: [".devtunnels.ms"],
    // One public origin: the browser only talks to this dev server, and /api is
    // forwarded to Express. Keeps the API same-origin behind a tunnel.
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
