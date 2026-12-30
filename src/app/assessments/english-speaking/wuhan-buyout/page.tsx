import Link from "next/link";
import {cookies} from "next/headers";
import {PARENT_SESSION_COOKIE,parentFromSessionToken} from "@/lib/parent-auth";
import {billingConfigured,billingPool,hasVerifiedItemEntitlement,hasGiftItemEntitlement} from "@/lib/billing-ledger";
import {nativeCheckoutAllowed,nativeCheckoutAllowedForBuyer} from "@/lib/wechat-native-flags";
import {WUHAN_EXAM_PRODUCT_ID,WUHAN_EXAM_CONTENT_ID,WUHAN_EXAM_TITLE,WUHAN_EXAM_PAGE,
  WUHAN_EXAM_BUY_PAGE,WUHAN_EXAM_SIMULATOR,wuhanProductSaleReady,type WuhanProductRow} from "@/lib/wuhan-exam-commerce";
import NativeCheckoutPanel from "@/app/membership/NativeCheckoutPanel";
import styles from "../english-speaking.module.css";
export const dynamic="force-dynamic";
export const metadata={title:WUHAN_EXAM_TITLE+" · 买断购买 | SOC THINK",robots:{index:false,follow:true}};
export default async function WuhanBuyout(){
  const jar=await cookies();
  const buyer=parentFromSessionToken(jar.get(PARENT_SESSION_COOKIE)?.value);
  const loggedIn=Boolean(buyer?.active&&(buyer.wechatId||buyer.wechatOpenId));
  let owned=false,offer:WuhanProductRow|undefined,failed=false;
  try {
    if(billingConfigured()){
      if(loggedIn&&buyer){
        owned=await hasVerifiedItemEntitlement(buyer.id,"exam",WUHAN_EXAM_CONTENT_ID);
        if(!owned&&process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED==="1")
          owned=await hasGiftItemEntitlement(buyer.id,"exam",WUHAN_EXAM_CONTENT_ID);
      }
      const r=await billingPool().query<WuhanProductRow>(
        "SELECT product_kind,content_kind,content_id,amount_minor,currency,title_zh,rights_approved,delivery_verified,access_restricted FROM billing_products WHERE id=$1 AND enabled=true",
        [WUHAN_EXAM_PRODUCT_ID]);
      if(r.rows[0]&&wuhanProductSaleReady(WUHAN_EXAM_PRODUCT_ID,r.rows[0]))offer=r.rows[0];
    }
  }catch{failed=true;}
  const mayPay=Boolean(offer&&loggedIn&&buyer&&nativeCheckoutAllowedForBuyer(buyer.id,WUHAN_EXAM_PRODUCT_ID));
  return <div className={styles.page}>
    <nav className={styles.crumbs}><Link href={WUHAN_EXAM_PAGE}>武汉英语听说备考</Link><span>/</span><span>购买与使用</span></nav>
    <header className={styles.hero}><h1>{WUHAN_EXAM_TITLE}</h1>
      <p>四题型模拟考试与专项训练。绑定微信账号，一次购买，不自动续费。</p></header>
    <section className={styles.journey}>
      {(owned||failed||!offer)&&<div className={styles.purchaseActions}><span>先免费体验，再决定是否购买；无需登录、扫码或付款</span><Link className={styles.trialAction} href="/english/pronunciation/app/exam-trial-wuhan">免费测试 · 四题型</Link></div>}
      {owned?<><h2>已购买</h2><p>当前微信账号已拥有此软件的使用权益。</p><div className={styles.heroLinks}><Link href={WUHAN_EXAM_SIMULATOR}>开始模拟考试</Link></div></>
        :failed?<p role="status">暂时无法查询权益或商品，请稍后重试；不会创建付款订单。</p>
        :!offer?<><h2>暂未开放购买</h2><p>支付与考试交付正在验收，暂不收款。</p><Link href={WUHAN_EXAM_PAGE}>返回武汉备考页</Link></>
        :!loggedIn?<><h2>¥{(Number(offer.amount_minor)/100).toFixed(2)} · 一次购买</h2><div className={styles.purchaseActions}><Link className={styles.buyAction} href={"/login?next="+encodeURIComponent(WUHAN_EXAM_BUY_PAGE)}>{nativeCheckoutAllowed()?"微信登录后购买":"微信登录后查看购买资格"}</Link><span>还没决定？无需登录、扫码或付款</span><Link className={styles.trialAction} href="/english/pronunciation/app/exam-trial-wuhan">先免费测试 · 四题型</Link></div></>
        :mayPay?<><div className={styles.checkoutHeading}><h2>微信扫码购买</h2><span className={styles.trialHint}>先免费体验，再决定是否购买；无需登录、扫码或付款</span><Link className={styles.trialAction} href="/english/pronunciation/app/exam-trial-wuhan">先免费测试 · 四题型</Link></div><NativeCheckoutPanel accountLoggedIn compact offerLabel="软件买断" successLabel="开始使用武汉听说考试" successHref={WUHAN_EXAM_BUY_PAGE} offers={[{kind:"item",id:WUHAN_EXAM_PRODUCT_ID,contentKind:"exam",contentId:WUHAN_EXAM_CONTENT_ID,titleZh:WUHAN_EXAM_TITLE,priceMinor:Number(offer.amount_minor),currency:"CNY"}]}/></>
        :<div className={styles.purchaseActions}><p role="status">当前账号暂不能创建付款订单。</p><Link className={styles.trialAction} href="/english/pronunciation/app/exam-trial-wuhan">先免费测试 · 四题型</Link></div>}
      <p><Link href="/digital-purchase-policy">购买与售后规则</Link> · <Link href="/account">我的订单</Link></p>
    </section>
  </div>;
}
