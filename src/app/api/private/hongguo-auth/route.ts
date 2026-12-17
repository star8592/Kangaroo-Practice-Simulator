import { NextRequest, NextResponse } from "next/server";
import { PARENT_SESSION_COOKIE, parentFromSessionToken } from "@/lib/parent-auth";
import { isSiteOwner } from "@/lib/site-owner";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const noStore = {
  "Cache-Control": "private, no-store, max-age=0",
  "Pragma": "no-cache",
  "X-Content-Type-Options": "nosniff",
};

/**
 * Internal Nginx auth_request target for the private HongGuo player.
 * Only the already-bound SOCTHINK site owner may pass. No identity details
 * are returned; Nginx needs only 204 (allow), 401 (login required), or 403.
 */
export async function GET(request: NextRequest) {
  const parent = parentFromSessionToken(
    request.cookies.get(PARENT_SESSION_COOKIE)?.value,
  );

  if (!parent) {
    return new NextResponse(null, { status: 401, headers: noStore });
  }

  if (!isSiteOwner(parent)) {
    return new NextResponse(null, { status: 403, headers: noStore });
  }

  return new NextResponse(null, { status: 204, headers: noStore });
}
