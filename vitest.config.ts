import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

// Kept separate from vite.config.ts so tests don't pull in the PWA plugin.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // These suites use the Node test runner via test:node.
    exclude: [
      "src/lib/{announcementHtml,materialAddDraft,materialDraft,materialStorage,navOrder,paymentEditor,paymentFormat,paymentMethods,purchasePayment,timeSlots}.test.ts",
      "src/components/creator/buyerAccess.test.ts",
    ],
    // The supabase client is constructed at module load and throws without these.
    env: {
      VITE_SUPABASE_URL: "https://test.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "test-anon-key",
    },
  },
});
