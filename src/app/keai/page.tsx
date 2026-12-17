import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE, userFromSessionToken, guestUserFromSessionToken,
  familyPracticeUserFromSessionToken, familySessionBelongsToParent,
} from "@/lib/auth";
import { parentFromSessionToken, PARENT_SESSION_COOKIE } from "@/lib/parent-auth";
import KeaiApp from "./KeaiApp";

export const metadata: Metadata = {
  title: "小小数字探险家 · Little Number Lab",
  description: "为学龄前儿童设计的互动数学探索：数数、数量关系、数字顺序与个性化练习。",
  robots: { index: false, follow: false },
};

export default async function KeaiPage() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  const user = userFromSessionToken(token);
  const parent = parentFromSessionToken(jar.get(PARENT_SESSION_COOKIE)?.value);
  const needsFamilyBootstrap = Boolean(parent && !familySessionBelongsToParent(token, parent.id)
    && (guestUserFromSessionToken(token) || familyPracticeUserFromSessionToken(token)));
  if (!user || needsFamilyBootstrap) {
    redirect("/api/auth/guest/start?next=%2Fkeai");
  }
  return <KeaiApp />;
}
