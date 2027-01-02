import Link from "next/link";
import {cookies} from "next/headers";
import {PARENT_SESSION_COOKIE,parentFromSessionToken} from "@/lib/parent-auth";
import {billingConfigured,billingPool,hasVerifiedItemEntitlement,hasGiftItemEntitlement} from "@/lib/billing-ledger";
import {nativeCheckoutAllowed,nativeCheckoutAllowedForBuyer} from "@/lib/wechat-native-flags";
import {WUHAN_EXAM_PRODUCT_ID,WUHAN_EXAM_CONTENT_ID,WUHAN_EXAM_TITLE,WUHAN_EXAM_PAGE,
  WUHAN_EXAM_BUY_PAGE,WUHAN_EXAM_SIMULATOR,WUHAN_FREE_FULL_SIMULATOR,wuhanFullTrialEnabled,wuhanProductSaleReady,type WuhanProductRow} from "@/lib/wuhan-exam-commerce";
import NativeCheckoutPanel from "@/app/membership/NativeCheckoutPanel";
import styles from "../english-speaking.module.css";
export const dynamic="force-dynamic";
export const metadata={title:WUHAN_EXAM_TITLE+" · 买断购买 | SOC THINK",robots:{index:false,follow:true}};
const QUICK_TRIAL="/english/pronunciation/app/exam-trial-wuhan";
export default async function WuhanBuyout(){
  const jar=await cookies();
  const buyer=parentFromSessionToken(jar.get(PARENT_SESSION_COOKIE)?.value);
  const loggedIn=Boolean(buyer?.active&&(buyer.wechatId||buyer.wechatOpenId));
  let owned=false,offer:WuhanProductRow|undefined,failed=false;
  try {
    if(billingConfigured()){
      if(loggedIn&&buyer){
        owned=await hasVerifiedItemEntitlement(buyer.id,"exam",WUHAN_EXAM_CONTENT_ID);
        if(!owned)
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
      <p>四题型模拟考试与专项训练。先免费完成真实考试流程，再决定是否购买。</p></header>

    <section className={styles.freeExamChoices} aria-label="免费考试入口" data-testid="wuhan-free-entry-choices">
      {wuhanFullTrialEnabled()&&<article className={styles.freeExamPrimary}>
        <span className={styles.freeExamTag}>免费开放 · 微信登录后体验，无需付款</span>
        <h2>完整模拟考试</h2>
        <p>18项完整试题 · 四大题型 · 仿真考试流程 · 考后查看报告</p>
        <Link href={WUHAN_FREE_FULL_SIMULATOR} data-testid="wuhan-full-free-exam">立即开始免费完整模拟 →</Link>
      </article>}
      <article className={styles.freeExamSecondary}>
        <span className={styles.freeExamTag}>快速熟悉题型</span>
        <h2>四题型快速体验</h2>
        <p>每种题型体验一道原创题，先熟悉录音与作答方式。</p>
        <Link href={QUICK_TRIAL} data-testid="wuhan-four-type-trial">免费体验四种题型 →</Link>
      </article>
    </section>

    <section className={styles.activationEntry} aria-label="卡密激活入口" data-testid="wuhan-activation-entry">
      <div><h2>已有卡密？</h2><p>微信登录后输入卡密，首次激活绑定当前账号。卡密覆盖2027年武汉中考备考周期，截止以考试安排为准。</p></div>
      <Link href="/activation" data-testid="wuhan-activation-link">输入卡密并激活 →</Link>
    </section>

    <section className={styles.journey} data-testid="wuhan-purchase-section">
      {owned?<><h2>已开通</h2><p>当前微信账号已拥有此软件的使用权益。</p><div className={styles.heroLinks}><Link href={WUHAN_EXAM_SIMULATOR}>开始模拟考试</Link></div></>
        :failed?<><h2>购买状态暂不可用</h2><p role="status">暂时无法查询权益或商品，请稍后重试；不会创建付款订单。</p></>
        :!offer?<><h2>暂未开放购买</h2><p>支付与考试交付正在验收，暂不收款。</p><Link href={WUHAN_EXAM_PAGE}>返回武汉备考页</Link></>
        :!loggedIn?<><h2>正式版 · ¥{(Number(offer.amount_minor)/100).toFixed(2)} 一次购买</h2><p>登录微信账号后购买，权益绑定当前账号，不自动续费。</p><div className={styles.purchaseActions}><Link className={styles.buyAction} href={"/login?next="+encodeURIComponent(WUHAN_EXAM_BUY_PAGE)}>{nativeCheckoutAllowed()?"微信登录后购买":"微信登录后查看购买资格"}</Link></div></>
        :mayPay?<><div className={styles.checkoutHeading}><h2>正式版 · 微信扫码购买</h2><span className={styles.trialHint}>一次购买，不自动续费</span></div><NativeCheckoutPanel accountLoggedIn compact offerLabel="软件买断" successLabel="开始使用武汉听说考试" successHref={WUHAN_EXAM_BUY_PAGE} offers={[{kind:"item",id:WUHAN_EXAM_PRODUCT_ID,contentKind:"exam",contentId:WUHAN_EXAM_CONTENT_ID,titleZh:WUHAN_EXAM_TITLE,priceMinor:Number(offer.amount_minor),currency:"CNY"}]}/></>
        :<><h2>正式版 · ¥{(Number(offer.amount_minor)/100).toFixed(2)} 一次购买</h2><p role="status">当前账号暂不能创建付款订单，请稍后重试。</p></>}
      <p><Link href="/digital-purchase-policy">购买与售后规则</Link> · <Link href="/account">我的订单</Link></p>
    </section>
  </div>;
}
