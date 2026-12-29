import { validateRuntimeEnv } from "@/lib/env";

export async function register(): Promise<void> {
  // Validasi hanya saat server Node.js mulai berjalan, bukan saat `next build`
  // karena image builder Docker tidak membawa secret runtime.
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    validateRuntimeEnv();
  }
}
