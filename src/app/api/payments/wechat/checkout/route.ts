import {isWuhanExamReserved,wuhanProductSaleReady} from "@/lib/wuhan-exam-commerce";
import {NextRequest,NextResponse} from "next/server";
import QRCode from "qrcode";
import {PARENT_SESSION_COOKIE,parentFromSessionToken} from "@/lib/parent-auth";
import {BillingConflictError,billingConfigured,billingPool,createBillingOrder,hasVerifiedItemEntitlement,hasGiftItemEntitlement} from "@/lib/billing-ledger";
import {isExamBundleTrainingReady,loadTrainingExamBundle} from "@/lib/training-question-bank";
import {getInterviewProfile} from "@/lib/career-interview-scenarios";
import {getConfig as getInterviewModelConfig} from "@/lib/career-model-routing";
import {careerModelDeliveryReady} from "@/lib/career-model-readiness";
import {nativeCheckoutAllowedForBuyer,nativeServerContext} from "@/lib/wechat-native-server";
import {createVerifiedWechatNativeCheckout} from "@/lib/wechat-native-transport";
import {DIGITAL_SALES_POLICY_VERSION,validDigitalSalesPolicyConsent} from "@/lib/digital-sales-policy";
import {NATIVE_ORDER_WINDOW_SECONDS,checkoutQrTtlSeconds} from "@/lib/native-qr-expiry";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const NO_STORE={"Cache-Control":"private, no-store, max-age=0"};
const reply=(payload:object,status:number)=>NextResponse.json(payload,{status,headers:NO_STORE});

export async function POST(req:NextRequest) {
  if (!billingConfigured())
    return reply({error:"网站收款尚未开放",code:"WEB_NATIVE_DISABLED"},503);
  if (req.headers.get("origin")!==process.env.SOCTHINK_PUBLIC_ORIGIN ||
      req.headers.get("sec-fetch-site")==="cross-site")
    return reply({error:"请求来源无效"},403);
  const parent=parentFromSessionToken(req.cookies.get(PARENT_SESSION_COOKIE)?.value);
  if (!parent || !parent.active || !(parent.wechatId||parent.wechatOpenId))
    return reply({error:"请先使用微信登录"},401);
  let productId:string;
  let organizationId:string|undefined;
  let policyAccepted=false;
  try {
    const raw=await req.text();
    if (raw.length>2048) return reply({error:"请求格式不正确"},400);
    const body:unknown=JSON.parse(raw);
    const obj=body && typeof body==="object"&&!Array.isArray(body)?
      body as Record<string,unknown>:null;
    productId=typeof obj?.productId==="string"?obj.productId:"";
    organizationId=typeof obj?.organizationId==="string"?obj.organizationId:undefined;
    if(obj?.organizationId!==undefined && typeof obj.organizationId!=="string")
      return reply({code:"INVALID_ORGANIZATION"},400);
    policyAccepted=validDigitalSalesPolicyConsent(obj);
  } catch {return reply({error:"请求格式不正确"},400);}
  if (!/^[a-zA-Z0-9_.-]{4,80}$/.test(productId))
    return reply({error:"商品不可购买"},400);
  // Both public and pilot checkout decisions are made against the verified
  // server-side WeChat session and SKU. An unlisted buyer cannot create a
  // Native order even if they call this endpoint directly.
  if(!nativeCheckoutAllowedForBuyer(parent.id,productId))
    return reply({error:"网站收款尚未开放",code:"WEB_NATIVE_DISABLED"},503);
  if(!policyAccepted)
    return reply({error:"请先主动确认数字内容交付及无理由退款规则",
      code:"PURCHASE_POLICY_CONFIRMATION_REQUIRED"},409);
  let orderCreated=false;
  let createdOrderId:string|undefined;
  try {
    const context=nativeServerContext(process.env,Math.floor(Date.now()/1000),"checkout",parent.id,productId);
    const recent=await billingPool().query<{count:string}>(
      "SELECT count(*)::text AS count FROM billing_orders WHERE payer_parent_id=$1 AND provider='wechat_native' AND state='pending' AND created_at > now()-interval '30 minutes'",
      [parent.id]);
    if (Number(recent.rows[0]?.count)>2)
      return reply({error:"待支付订单过多，请稍后再试",code:"TOO_MANY_PENDING"},429);
    // Product price and delivery tier come from a trusted server table.
    // Never trust a posted amount, name or entitlement.
    const product=await billingPool().query<{
      id:string;amount_minor:string;currency:string;
      product_kind:"subscription"|"item"|"service"|"organization";
      content_kind:"exam"|"resource"|"report"|"career_interview"|"vocab_seats"|null;
      content_id:string|null;title_zh:string|null;
      rights_approved:boolean;delivery_verified:boolean;access_restricted:boolean;
    }>(
      "SELECT id,amount_minor,currency,product_kind,content_kind,content_id,title_zh,rights_approved,delivery_verified,access_restricted FROM billing_products WHERE id=$1 AND enabled=true",[productId]);
    const p=product.rows[0];
    if (!p || p.currency!=="CNY" || !Number.isSafeInteger(Number(p.amount_minor)) ||
      Number(p.amount_minor)<=0) return reply({error:"商品尚未开放购买"},409);
    const wuhanReserved=isWuhanExamReserved(productId,p.content_id);
    if(wuhanReserved&&!wuhanProductSaleReady(productId,p))
      return reply({error:"武汉听说考试尚未开放购买"},409);
    if(p.product_kind==="item"){
      if((!wuhanReserved && process.env.SOCTHINK_ITEM_ACCESS_ENFORCED!=="1") ||
         !p.rights_approved || !p.delivery_verified || !p.access_restricted ||
         !p.content_id || !p.title_zh ||
         (p.content_kind!=="exam" && p.content_kind!=="resource" && p.content_kind!=="report"))
        return reply({error:"本商品尚未开放购买"},409);
      if(p.content_kind==="report"){
        // The only sellable reports are original, versioned self-exploration instruments.
        // No clinical or employment decisions; no client-side payment flag.
        const {getInstrument}=await import("@/lib/measurement-center");
        if(!getInstrument(p.content_id))
          return reply({error:"该报告尚未完成交付配置"},409);
      }
      if(p.content_kind==="exam"&&!wuhanReserved){
        try{
          if(!isExamBundleTrainingReady(loadTrainingExamBundle(p.content_id)))
            return reply({error:"试卷尚未完成交付验收"},409);
        }catch{return reply({error:"试卷尚未完成交付验收"},409);}
      }
      // For resources, createBillingOrder verifies rights and the exact
      // private SHA256 file bytes before an order can reach WeChat Pay.
      if(await hasVerifiedItemEntitlement(parent.id,p.content_kind,p.content_id) ||
         (p.content_kind==="exam" && process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED==="1" &&
          await hasGiftItemEntitlement(parent.id,"exam",p.content_id)))
        return reply({error:"已拥有该商品权益，请在我的账号中使用",code:"ALREADY_OWNED"},409);
    }
    if(p.product_kind==="organization"){
      if(process.env.SOCTHINK_ORG_SEATS_CHECKOUT_ENABLED!=="1" ||
         p.content_kind!=="vocab_seats" || p.content_id!=="vocabulary" ||
         !organizationId ||
         !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organizationId))
        return reply({code:"ORG_SEATS_CHECKOUT_NOT_READY"},409);
    } else if(organizationId) {
      return reply({code:"UNEXPECTED_ORGANIZATION"},400);
    }
    if(p.product_kind==="service"){
      // A service credit cannot become payable until verified AI capacity,
      // a dedicated commercial activation, and the existing Native policy agree.
      const interviewModel=getInterviewModelConfig();
      if(process.env.SOCTHINK_CAREER_AI_BILLING_ENABLED!=="1" ||
         !interviewModel || p.content_kind!=="career_interview" ||
         !getInterviewProfile(p.content_id||"") ||
         !p.rights_approved || !p.delivery_verified || !p.access_restricted || !p.title_zh)
        return reply({error:"专业面试服务尚未开放付费",code:"INTERVIEW_SERVICE_NOT_READY"},409);
      if(!await careerModelDeliveryReady(interviewModel))
        return reply({error:"AI 面试模型目前无法稳定交付，暂不创建付款订单",code:"INTERVIEW_MODEL_UNAVAILABLE"},503);
    }
    const order=await createBillingOrder(parent.id,productId,"wechat_native",{
      policyVersion:DIGITAL_SALES_POLICY_VERSION,acceptedAt:new Date(),
    },organizationId?{organizationId}:undefined);
    orderCreated=true;
    createdOrderId=order.id;
    const orderExpiresAtSeconds=context.nowSeconds+NATIVE_ORDER_WINDOW_SECONDS;
    const payment=await createVerifiedWechatNativeCheckout(context,{
      orderId:order.id,description:"SOCTHINK "+p.id,
      amountMinor:order.priceMinor,currency:"CNY",
      timeExpireSeconds:orderExpiresAtSeconds,
    });
    // The checkout API and the UI must share the same deadline; otherwise a
    // stale QR can invite payment after the official time_expire window.
    const qrTtlSeconds=checkoutQrTtlSeconds(
      orderExpiresAtSeconds,Math.floor(Date.now()/1000));
    if(qrTtlSeconds<=0)
      return reply({error:"二维码已超过支付截止时间，请查询原订单状态",
        code:"QR_EXPIRED",orderId:payment.orderId,orderCreated:true},503);
    const qrDataUrl=await QRCode.toDataURL(payment.codeUrl,{margin:1,width:256,errorCorrectionLevel:"M"});
    return reply({orderId:payment.orderId,qrDataUrl,priceMinor:order.priceMinor,currency:"CNY",
      qrTtlSeconds:checkoutQrTtlSeconds(orderExpiresAtSeconds,Math.floor(Date.now()/1000)),
      status:"pending",note:"请以微信支付结果和服务端权益到账为准"},200);
  } catch(error) {
    if(error instanceof BillingConflictError && error.message==="Organization payment already pending")
      return reply({error:"本机构已有待支付订单，请先核对原订单",code:"ORG_PAYMENT_PENDING"},409);
    if(error instanceof BillingConflictError && error.message==="Organization already has paid seats")
      return reply({error:"本机构的付费席位合同仍有效；请在合同到期后再续购",
        code:"ORG_LICENSE_ALREADY_ACTIVE"},409);
    if(error instanceof BillingConflictError &&
       (error.message==="Organization owner verification required" ||
        error.message==="Organization seat product not activated"))
      return reply({code:"ORG_OWNER_VERIFICATION_REQUIRED"},403);
    if(error instanceof BillingConflictError && error.message==="Service payment already pending")
      return reply({error:"此面试次数包已有待支付订单，请先查询原订单，避免重复扣款",
        code:"INTERVIEW_PAYMENT_PENDING"},409);
    if(error instanceof BillingConflictError &&
       error.message==="Item payment already pending")
      return reply({error:"该商品已有待支付订单，请先完成或关闭原订单，避免重复扣款",
        code:"ITEM_PAYMENT_PENDING"},409);
    if(error instanceof BillingConflictError && error.message==="Item already owned")
      return reply({error:"已购买该商品，请在我的账号中使用",code:"ALREADY_OWNED"},409);
    // If the provider reply was lost, this order may exist remotely.
    // Return its ID only to this authenticated buyer; never create a replacement.
    return reply({error:"微信支付暂时不可用",code:"CHECKOUT_UNAVAILABLE",
      orderCreated,orderId:createdOrderId},503);
  }
}
