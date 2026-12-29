import {NextRequest,NextResponse} from "next/server";
import {PARENT_SESSION_COOKIE,parentFromSessionToken} from "@/lib/parent-auth";
import {billingConfigured,hasVerifiedItemEntitlement} from "@/lib/billing-ledger";
import {WUHAN_EXAM_CONTENT_ID,WUHAN_EXAM_BUY_PAGE,wuhanExamDeliveryEnforced} from "@/lib/wuhan-exam-commerce";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store, max-age=0",Vary:"Cookie"};
// GET reads only the server-side account. Never accepts a buyer ID from the caller.
export async function GET(req:NextRequest){
  const enforced=wuhanExamDeliveryEnforced();
  const buyer=parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
  if(!buyer?.active || !(buyer.wechatId||buyer.wechatOpenId))
    return NextResponse.json({enforced,owned:false,authenticated:false,buyUrl:WUHAN_EXAM_BUY_PAGE},{headers});
  try {
    if(!billingConfigured())throw new Error("ledger unavailable");
    const owned=await hasVerifiedItemEntitlement(buyer.id,"exam",WUHAN_EXAM_CONTENT_ID);
    return NextResponse.json({enforced,owned,authenticated:true,buyUrl:WUHAN_EXAM_BUY_PAGE},{headers});
  } catch {
    return NextResponse.json({enforced,code:"BILLING_UNAVAILABLE"},{status:503,headers});
  }
}
