import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Vite rejects unknown Host headers; VS Code port forwarding serves the app
  // from a *.devtunnels.ms address, so allow that whole domain.
  server: { allowedHosts: [".devtunnels.ms"] },
});
