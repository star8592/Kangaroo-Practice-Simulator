import {NextRequest,NextResponse} from "next/server";
import {PARENT_SESSION_COOKIE,parentFromSessionToken} from "@/lib/parent-auth";
import {billingConfigured,billingPool,hasVerifiedItemEntitlement,hasGiftItemEntitlement,giftEntitlementSchemaAvailable,verifiedGrantsForParent} from "@/lib/billing-ledger";
import {effectivePlan} from "@/lib/access-policy";
import {WUHAN_EXAM_BUY_PAGE,WUHAN_EXAM_CONTENT_ID,isWuhanFreeFullEntry,wuhanExamDeliveryEnforced} from "@/lib/wuhan-exam-commerce";

/** Verified per-account monetary entitlements, not teacher management roles.
 * Paid orders/rights are authoritative. Other English modules remain closed
 * until real SKU fulfillment is integrated and tested.
 */
export const dynamic="force-dynamic";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store, max-age=0","Vary":"Cookie"};
const json=(data:object,status=200)=>NextResponse.json(data,{status,headers});

export async function GET(req:NextRequest){
  // Nginx sends this header only through its internal auth_request. The URL
  // is never used to select an account; it only identifies a fixed public
  // examination fixture. All other Wuhan simulator access remains ledger-gated.
  const originalExamUri=req.headers.get("x-socthink-exam-original-uri");
  let wuhanEntryGuard=false;
  let publicFullTrial=false;
  if(originalExamUri!==null){
    try{
      const original=new URL(originalExamUri,"https://socthink.cn");
      if(original.origin!=="https://socthink.cn")return new NextResponse(null,{status:403,headers});
      if(original.pathname!=="/english/pronunciation/app/exam-simulator"||
         !original.searchParams.getAll("paper").includes("wuhan-2027"))
        return new NextResponse(null,{status:204,headers});
      wuhanEntryGuard=true;
      publicFullTrial=isWuhanFreeFullEntry(originalExamUri);
    }catch{return new NextResponse(null,{status:403,headers});}
  }

  // A single public sample paper (WH01, 18 items, simulation mode) is
  // intentionally free. Exact query matching prevents extra papers, modes,
  // duplicate parameters, or arbitrary query flags from bypassing the ledger.
  if(wuhanEntryGuard&&publicFullTrial)return new NextResponse(null,{status:204,headers});

  const wuhanEnforced=wuhanExamDeliveryEnforced();
  // Before the paid rollout flag is enabled, preserve the historical public
  // preview exactly: no account or billing database is required for entry.
  if(wuhanEntryGuard&&!wuhanEnforced)return new NextResponse(null,{status:204,headers});
  const user=parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
  if(!user?.active||!(user.wechatId||user.wechatOpenId))
    return wuhanEntryGuard?new NextResponse(null,{status:401,headers}):json({code:"WECHAT_LOGIN_REQUIRED"},401);
  if(!billingConfigured())
    return wuhanEntryGuard?new NextResponse(null,{status:503,headers}):json({code:"PLATFORM_BILLING_UNAVAILABLE"},503);
  try{
    const giftEnabled=await giftEntitlementSchemaAvailable();
    const itemQuery="SELECT DISTINCT e.content_kind,e.content_id"+
      " FROM billing_item_entitlements e"+
      " JOIN billing_orders o ON o.id=e.source_order_id"+
      " WHERE e.payer_parent_id=$1 AND o.payer_parent_id=$1"+
      " AND o.state='paid' AND e.revoked_at IS NULL"+
      (giftEnabled?" UNION SELECT DISTINCT g.content_kind,g.content_id FROM billing_gift_item_entitlements g"+
        " WHERE g.payer_parent_id=$1 AND g.revoked_at IS NULL":"")+
      " ORDER BY content_kind,content_id LIMIT 200";
    const [plans,items,paidWuhanOwned]=await Promise.all([
      verifiedGrantsForParent(user.id),
      billingPool().query<{content_kind:"exam"|"resource"|"report";content_id:string}>(itemQuery,[user.id]),
      hasVerifiedItemEntitlement(user.id,"exam",WUHAN_EXAM_CONTENT_ID),
    ]);
    const wuhanOwned=paidWuhanOwned || (giftEnabled && await hasGiftItemEntitlement(user.id,"exam",WUHAN_EXAM_CONTENT_ID));
    if(wuhanEntryGuard)return new NextResponse(null,{status:wuhanOwned?204:403,headers});
    return json({
      model:"one-wechat-identity-one-payment-ledger",
      plan:effectivePlan({kind:"parent",accountId:user.id,grants:plans}),
      entitlements:{
        // Existing mixed-platform report/resource/exam purchases have no
        // module ownership column. Never misattribute these to mathematics.
        platform:{
          items:items.rows.filter(r=>r.content_id!==WUHAN_EXAM_CONTENT_ID||wuhanOwned).map(r=>({kind:r.content_kind,id:r.content_id})),
          wuhanExam:{owned:wuhanOwned,enforced:wuhanEnforced,buyUrl:WUHAN_EXAM_BUY_PAGE},
        },
        math:{plan:effectivePlan({kind:"parent",accountId:user.id,grants:plans})},
        // Teacher grants never masquerade as paid module subscriptions.
        pronunciation:{state:"not-onboarded"},vocabulary:{state:"not-onboarded"},
        reading:{state:"retired-read-only"},aelos:{state:"not-onboarded"},
      },
    });
  }catch{return wuhanEntryGuard?new NextResponse(null,{status:503,headers}):json({code:"PLATFORM_BILLING_UNAVAILABLE"},503)}
}
