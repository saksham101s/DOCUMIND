import { createClerkClient } from "@clerk/backend";
import { clerkSetup } from "@clerk/testing/playwright";
import { E2E_EMAIL, loadAppEnv } from "./env";

/**
 * 1. Fetch a Clerk testing token (bypasses bot protection; dev instances only).
 * 2. Make sure the e2e test user exists (sign-in uses a backend sign-in ticket).
 */
export default async function globalSetup(): Promise<void> {
  loadAppEnv();
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!publishableKey || !secretKey) throw new Error("Clerk keys missing (.env.local)");
  if (!secretKey.startsWith("sk_test_")) throw new Error("E2E must run against a Clerk development instance");

  process.env.CLERK_PUBLISHABLE_KEY = publishableKey;
  await clerkSetup({ publishableKey });

  const clerk = createClerkClient({ secretKey });
  const existing = await clerk.users.getUserList({ emailAddress: [E2E_EMAIL] });
  if (existing.data.length === 0) {
    await clerk.users.createUser({ emailAddress: [E2E_EMAIL], skipPasswordRequirement: true });
  }
}
