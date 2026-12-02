import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import ReviewClient from "@/components/ReviewClient";
import { SESSION_COOKIE, userFromSessionToken, wechatBuyerStudyUser } from "@/lib/auth";
import { PARENT_SESSION_COOKIE, parentFromSessionToken } from "@/lib/parent-auth";
import { buildReviewAttempt } from "@/lib/review-attempt";

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ attemptId?: string }>;
}) {
  const { attemptId } = await searchParams;
  const jar = await cookies();
  const buyer = parentFromSessionToken(jar.get(PARENT_SESSION_COOKIE)?.value);
  const user = buyer?.active && (buyer.wechatId || buyer.wechatOpenId)
    ? wechatBuyerStudyUser(buyer.id)
    : userFromSessionToken(jar.get(SESSION_COOKIE)?.value);
  if (!user) {
    const next = attemptId ? "/review?attemptId=" + encodeURIComponent(attemptId) : "/review";
    redirect("/login?next=" + encodeURIComponent(next));
  }

  const initialAttempt = attemptId ? buildReviewAttempt(user, attemptId) : null;
  if (attemptId && !initialAttempt) notFound();

  return <ReviewClient initialAttempt={initialAttempt ? { ...initialAttempt, attemptId: attemptId || undefined } : null} />;
}
