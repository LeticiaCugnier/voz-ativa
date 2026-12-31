import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { resolveLocalSession } from "../auth/session";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
  sessionId: number | null;
  accessRequestId: number | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let session: Awaited<ReturnType<typeof resolveLocalSession>> = null;

  try {
    session = await resolveLocalSession(opts.req);
  } catch (error) {
    // Public procedures remain available when authentication storage is unavailable.
    console.error(
      "[Auth] Local session lookup failed:",
      error instanceof Error ? error.message : "unknown error"
    );
  }

  return {
    req: opts.req,
    res: opts.res,
    user: session?.user ?? null,
    sessionId: session?.sessionId ?? null,
    accessRequestId: session?.accessRequestId ?? null,
  };
}
