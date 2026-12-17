import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import {
  familySessionBelongsToParent,
  keaiShareGrantFromToken,
  SESSION_COOKIE,
  userFromRequest,
} from "@/lib/auth";
import {
  parentFromSessionToken,
  PARENT_SESSION_COOKIE,
} from "@/lib/parent-auth";

export const KEAI_ROLE_COOKIE = "keai_role_session";
export type KeaiDashboardRole = "caregiver" | "parent" | "teacher";

function shareGrant(req: NextRequest) {
  return keaiShareGrantFromToken(req.cookies.get(KEAI_ROLE_COOKIE)?.value);
}

function parentFamilyScope(req: NextRequest) {
  const parent = parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
  if (!parent) return null;
  const family = familySessionBelongsToParent(req.cookies.get(SESSION_COOKIE)?.value, parent.id);
  return family ? { parent, scopeId: family.id } : null;
}

/** Read-only plan access includes teacher grants; event writes do not. */
export function keaiPlanScope(req: NextRequest): string | null {
  const share = shareGrant(req);
  if (share) return share.scopeId;
  const family = parentFamilyScope(req);
  if (family) return family.scopeId;
  const user = userFromRequest(req);
  return user && user.role === "student" ? user.id : null;
}

/** Child/game writes can use a family session, a caregiver grant, or an isolated guest session. */
export function keaiEventScope(req: NextRequest): string | null {
  const share = shareGrant(req);
  if (share?.role === "caregiver") return share.scopeId;
  const family = parentFamilyScope(req);
  if (share?.role === "teacher") return family?.scopeId ?? null;
  if (family) return family.scopeId;
  const user = userFromRequest(req);
  return user && user.role === "student" ? user.id : null;
}

/** The requested view is authorized server-side; the query string never grants a role. */
export function keaiDashboardScope(req: NextRequest, role: KeaiDashboardRole): string | null {
  const share = shareGrant(req);
  if (role === "teacher") return share?.role === "teacher" ? share.scopeId : null;
  if (role === "parent") return parentFamilyScope(req)?.scopeId ?? null;
  if (share?.role === "caregiver") return share.scopeId;
  const family = parentFamilyScope(req);
  if (family) return family.scopeId;
  if (share) return null;
  if (parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value)) return null;
  const user = userFromRequest(req);
  return user && user.role === "student" ? user.id : null;
}

export function keaiTeacherScope(req: NextRequest): string | null {
  const share = shareGrant(req);
  return share?.role === "teacher" ? share.scopeId : null;
}

export function keaiAccessStatus(req: NextRequest) {
  const roles = new Set<KeaiDashboardRole>();
  const share = shareGrant(req);
  const family = parentFamilyScope(req);
  const user = userFromRequest(req);
  if (share?.role === "caregiver") roles.add("caregiver");
  if (share?.role === "teacher") roles.add("teacher");
  if (family) {
    roles.add("caregiver");
    roles.add("parent");
  } else if (!share && !parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value) && user && user.role === "student") {
    roles.add("caregiver");
  }
  const accessType = family ? "family" : share ? "shared"
    : parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value) ? "none"
    : user ? "guest" : "none";
  return {
    roles: Array.from(roles),
    accessType,
    needsFamilyLogin: accessType === "guest",
    shareRole: share?.role ?? null,
  };
}

export function createKeaiScopeHash(scopeId: string) {
  return createHash("sha256").update(scopeId, "utf8").digest("hex");
}

export function keaiInviteScope(req: NextRequest) {
  return parentFamilyScope(req);
}
