import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { AuthError, requireDbUser, type DbUser } from "./auth";

/** For server pages: redirect signed-out visitors to sign in; real DB errors still surface. */
export async function requirePageUser(): Promise<DbUser> {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) return redirectToSignIn();
  try {
    return await requireDbUser();
  } catch (err) {
    if (err instanceof AuthError) redirect("/");
    throw err;
  }
}
