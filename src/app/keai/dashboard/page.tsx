import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE, userFromSessionToken, guestUserFromSessionToken,
  familyPracticeUserFromSessionToken, familySessionBelongsToParent,
} from "@/lib/auth";
import { parentFromSessionToken, PARENT_SESSION_COOKIE } from "@/lib/parent-auth";
import KeaiDashboard from "../KeaiDashboard";

export const metadata: Metadata = {
  title: "可爱数学成长中心 · Little Number Lab",
  robots: { index: false, follow: false },
};

export default async function KeaiDashboardPage() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const user = userFromSessionToken(token);
  const parent = parentFromSessionToken(jar.get(PARENT_SESSION_COOKIE)?.value);
  const needsFamilyBootstrap = Boolean(parent && !familySessionBelongsToParent(token, parent.id)
    && (guestUserFromSessionToken(token) || familyPracticeUserFromSessionToken(token)));
  if (!user || needsFamilyBootstrap) {
    redirect("/api/auth/guest/start?next=%2Fkeai/dashboard");
  }
  return <KeaiDashboard />;
}
