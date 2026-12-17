import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { NotOwnedError } from "@/lib/ownership";

/** The signed-in user, or null. */
export const getUser = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? { id: session.user.id, name: session.user.name, email: session.user.email } : null;
});

/** For pages: the signed-in user, or off to sign in and back to `path`. */
export async function requireUser(path: string) {
  const user = await getUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(path)}`);
  return user;
}

/**
 * Wraps an API route so it only runs for a signed-in user. Records that don't
 * exist and records that belong to someone else both answer 404.
 */
export function withUser<Context = unknown>(
  handler: (req: NextRequest, userId: string, context: Context) => Promise<Response>
) {
  return async (req: NextRequest, context: Context): Promise<Response> => {
    const user = await getUser();
    if (!user) return NextResponse.json({ error: "Sign in to continue" }, { status: 401 });
    try {
      return await handler(req, user.id, context);
    } catch (err) {
      const missing =
        err instanceof NotOwnedError ||
        (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025");
      if (missing) return NextResponse.json({ error: "Not found" }, { status: 404 });
      throw err;
    }
  };
}

export type IdContext = { params: Promise<{ id: string }> };
