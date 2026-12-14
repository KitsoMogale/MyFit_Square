import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Resolve the "@/..." import alias used across the app, matching tsconfig paths.
// Only the Next.js app's tests run; src/ and prelaunch-site/ are separate projects.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { include: ["{app,lib,components}/**/*.test.{ts,tsx}"] },
});
