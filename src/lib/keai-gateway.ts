import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  createFamilyPracticeSessionToken,
  createKeaiShareToken,
  createSessionToken,
  createStudent,
  familyPracticeScopeId,
  keaiShareGrantFromToken,
  SESSION_COOKIE,
  type KeaiShareRole,
} from "@/lib/auth";
import {
  createParent,
  createParentSessionToken,
  hashPassword,
  parentFromSessionToken,
  PARENT_SESSION_COOKIE,
  rotateParentKeaiAccessVersion,
} from "@/lib/parent-auth";
import {
  KEAI_ROLE_COOKIE,
  keaiAccessStatus,
  keaiDashboardScope,
  keaiEventScope,
  keaiInviteScope,
  keaiPlanScope,
  keaiTeacherScope,
  type KeaiDashboardRole,
} from "@/lib/keai-access";
import { proxyKeai } from "@/lib/keai-proxy";

const roleSet = new Set<KeaiDashboardRole>(["caregiver", "parent", "teacher"]);
const privateHeaders = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex" };

function segments(req: NextRequest) {
  return req.nextUrl.pathname.slice("/api/keai/".length).split("/").filter(Boolean);
}

function notFound() {
  return NextResponse.json({ error: "not found" }, { status: 404, headers: privateHeaders });
}

function denied(message: string, status = 403) {
  return NextResponse.json({ error: message }, { status, headers: privateHeaders });
}

export async function handleKeaiGet(req: NextRequest) {
  const parts = segments(req);
  const [first, second] = parts;
  if (first === "plan" && parts.length === 1) {
    const scope = keaiPlanScope(req);
    if (!scope) return denied("请先打开家庭学习档案", 401);
    return proxyKeai(req, "plan", scope);
  }
  if (first === "dashboard" && parts.length === 1) {
    const rawRole = req.nextUrl.searchParams.get("role") || "caregiver";
    if (!roleSet.has(rawRole as KeaiDashboardRole)) return denied("查看视角无效", 400);
    const role = rawRole as KeaiDashboardRole;
    const scope = keaiDashboardScope(req, role);
    if (!scope) return denied("当前账号没有此查看权限");
    return proxyKeai(req, "dashboard", scope, role);
  }
  if (first === "access" && second === "status" && parts.length === 2) {
    return NextResponse.json(keaiAccessStatus(req), { headers: { ...privateHeaders, Vary: "Cookie, Authorization" } });
  }
  if (first === "e2e-auth" && parts.length === 1) return e2eAuth(req);
  return notFound();
}

export async function handleKeaiPost(req: NextRequest) {
  const parts = segments(req);
  const [first, second] = parts;
  if (first === "events" && parts.length === 1) {
    const scope = keaiEventScope(req);
    if (!scope) return denied("请先打开家庭学习档案或使用有效陪练授权", 401);
    return proxyKeai(req, "events", scope);
  }
  if (first === "settings" && parts.length === 1) {
    const scope = keaiTeacherScope(req);
    if (!scope) return denied("需要家长授予的教师授权");
    return proxyKeai(req, "settings", scope);
  }
  if (first === "access" && second === "invite" && parts.length === 2) {
    const family = keaiInviteScope(req);
    if (!family) return denied("请先登录家长账号并打开孩子端一次", 401);
    const body = await req.json().catch(() => null);
    const role = body?.role;
    if (role !== "caregiver" && role !== "teacher") return denied("授权角色无效", 400);
    try {
      const token = createKeaiShareToken(family.parent.id, family.scopeId, role as KeaiShareRole);
      return NextResponse.json({ token, role, expiresInDays: 7 }, { headers: privateHeaders });
    } catch {
      return denied("无法创建授权，请重新登录后重试");
    }
  }
  if (first === "access" && second === "redeem" && parts.length === 2) {
    const body = await req.json().catch(() => null);
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (token.length < 40 || token.length > 4096) return denied("授权码格式无效", 400);
    const grant = keaiShareGrantFromToken(token);
    if (!grant) return denied("授权码已过期或已被家长撤销", 401);
    const response = NextResponse.json({ ok: true, role: grant.role }, { headers: privateHeaders });
    response.cookies.set(KEAI_ROLE_COOKIE, token, {
      httpOnly: true, sameSite: "strict", secure: req.nextUrl.protocol === "https:",
      path: "/", maxAge: 7 * 24 * 60 * 60,
    });
    return response;
  }
  if (first === "access" && second === "revoke" && parts.length === 2) {
    const parent = parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
    if (!parent) return denied("请先登录家长账号", 401);
    try {
      rotateParentKeaiAccessVersion(parent.id);
      const response = NextResponse.json({ ok: true, message: "已撤销此前分享的阿姨和老师授权" }, { headers: privateHeaders });
      response.cookies.delete(KEAI_ROLE_COOKIE);
      return response;
    } catch {
      return denied("撤销授权失败", 503);
    }
  }
  return notFound();
}

/** Browser-test fixture only; production never sets this environment variable. */
async function e2eAuth(req: NextRequest) {
  if (process.env.KEAI_E2E_AUTH_SECRET !== "local-keai-e2e-only") return notFound();
  const role = req.nextUrl.searchParams.get("role") || "caregiver";
  if (!["caregiver", "parent", "teacher", "all", "student"].includes(role)) return denied("invalid role", 400);
  const nonce = crypto.randomBytes(10).toString("hex");
  if (role === "student") {
    const student = createStudent({
      username: "keai-e2e-" + nonce,
      candidateNo: "KEAI-E2E-" + nonce,
      name: "Keai E2E Student",
      grade: 1,
      school: "E2E fixture",
      pin: "123456",
    });
    const response = NextResponse.json({ ok: true, role }, { headers: privateHeaders });
    response.cookies.set(SESSION_COOKIE, createSessionToken(student.id), {
      httpOnly: true, sameSite: "strict", secure: req.nextUrl.protocol === "https:", path: "/", maxAge: 7 * 24 * 60 * 60,
    });
    return response;
  }
  const parent = createParent({
    email: "keai-e2e-" + nonce + "@example.test",
    name: "Keai E2E Family",
    passwordHash: hashPassword(crypto.randomBytes(24).toString("base64url")),
    termsAcceptedAt: Date.now(),
    guardianConfirmedAt: Date.now(),
  });
  const scopeId = familyPracticeScopeId(parent.id);
  const response = NextResponse.json({ ok: true, role }, { headers: privateHeaders });
  const secure = req.nextUrl.protocol === "https:";
  response.cookies.set(SESSION_COOKIE, createFamilyPracticeSessionToken(parent.id), {
    httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: 7 * 24 * 60 * 60,
  });
  if (role === "parent" || role === "all") {
    response.cookies.set(PARENT_SESSION_COOKIE, createParentSessionToken(parent.id), {
      httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: 7 * 24 * 60 * 60,
    });
  }
  if (role === "caregiver" || role === "teacher" || role === "all") {
    const grantRole = role === "all" ? "teacher" : role;
    response.cookies.set(KEAI_ROLE_COOKIE, createKeaiShareToken(parent.id, scopeId, grantRole), {
      httpOnly: true, sameSite: "strict", secure, path: "/", maxAge: 7 * 24 * 60 * 60,
    });
  }
  return response;
}
