import { NextRequest } from "next/server";
import { handleKeaiGet, handleKeaiPost } from "@/lib/keai-gateway";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handleKeaiGet(req);
}

export async function POST(req: NextRequest) {
  return handleKeaiPost(req);
}
