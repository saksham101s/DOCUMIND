import { NextResponse } from "next/server";
import { log } from "./log";
import { AuthError } from "./auth";
import { UserFacingError } from "./http";

/** Map an error to a JSON response without leaking internal details. */
export function handleApiError(err: unknown, fallback = "Something went wrong. Try again.") {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message }, { status: 401 });
  }
  if (err instanceof UserFacingError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  log.error("api.unhandled_error", { err });
  return NextResponse.json({ error: fallback }, { status: 500 });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres rejects malformed UUIDs with a 500; treat them as "not found" instead. */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}
