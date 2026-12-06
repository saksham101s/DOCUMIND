import nextEnv from "@next/env";

/** Load .env.local like `next dev` does (Next skips it when NODE_ENV=test). */
export function loadAppEnv(): void {
  const env = process.env as Record<string, string | undefined>;
  const nodeEnv = env.NODE_ENV;
  env.NODE_ENV = "development";
  nextEnv.loadEnvConfig(process.cwd());
  env.NODE_ENV = nodeEnv;
}

/** Clerk test address: "+clerk_test" emails never receive real mail in dev instances. */
export const E2E_EMAIL = process.env.E2E_EMAIL ?? "documind-e2e+clerk_test@example.com";
