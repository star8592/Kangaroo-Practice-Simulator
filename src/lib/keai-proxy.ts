import { NextRequest, NextResponse } from "next/server";
import { createKeaiScopeHash } from "@/lib/keai-access";

const RUST_ORIGIN = (
  process.env.SOCTHINK_RUST_KEAI_INTERNAL_URL
  || process.env.SOCTHINK_RUST_CATALOG_INTERNAL_URL
  || "http://127.0.0.1:37871"
).replace(/\/$/, "");

export async function proxyKeai(
  req: NextRequest,
  endpoint: "plan" | "events" | "dashboard" | "settings",
  scopeId: string,
  role?: "caregiver" | "parent" | "teacher",
) {
  const url = new URL(`${RUST_ORIGIN}/v1/keai/${endpoint}`);
  if (endpoint === "dashboard") url.searchParams.set("role", role || "caregiver");
  const headers = new Headers({
    "X-Keai-Client": "little-number-lab",
    "X-Keai-Scope": createKeaiScopeHash(scopeId),
  });
  let body: string | undefined;
  if (req.method === "POST") {
    const contentType = req.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("application/json")) {
      return NextResponse.json({ error: "请求格式必须为 JSON" }, {
        status: 415,
        headers: { "Cache-Control": "private, no-store", "Vary": "Cookie, Authorization" },
      });
    }
    body = await req.text();
    if (Buffer.byteLength(body, "utf8") > 4096) {
      return NextResponse.json({ error: "请求内容超过限制" }, {
        status: 413,
        headers: { "Cache-Control": "private, no-store", "Vary": "Cookie, Authorization" },
      });
    }
    headers.set("Content-Type", "application/json");
  }
  try {
    const upstream = await fetch(url, {
      method: req.method,
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    const payload = await upstream.text();
    return new NextResponse(payload, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
        "Cache-Control": "private, no-store, max-age=0",
        "Vary": "Cookie, Authorization",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch {
    return NextResponse.json({ error: "数学成长服务暂时不可用" }, {
      status: 503,
      headers: { "Cache-Control": "private, no-store", "Vary": "Cookie, Authorization" },
    });
  }
}
