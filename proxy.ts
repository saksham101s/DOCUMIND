import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Clerk session handling only. Auth is enforced where data is accessed
 * (resource-based checks, as Clerk now recommends instead of route matchers):
 * - pages: `auth()` + `redirectToSignIn()` (dashboard) / `requireDbUser()` (documents/[id])
 * - API routes: `requireDbUser()` → 401
 */
export default clerkMiddleware();

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
    // Always run for Clerk-specific frontend API routes
    "/__clerk/(.*)",
  ],
};
