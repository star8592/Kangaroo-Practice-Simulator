"use client";

import {useState,type FormEvent} from "react";
import Link from "next/link";
import styles from "./activation.module.css";

const messages:Record<string,string>={
  LOGIN_REQUIRED:"请先登录家长账号，再激活卡密。",
  INVALID_CODE:"卡密不正确，请检查后重试。",
  CODE_ALREADY_USED:"这张卡密已经使用过。",
  CODE_REVOKED:"这张卡密已失效，请联系购买渠道售后。",
  PRODUCT_UNAVAILABLE:"该商品权益暂不可用。",
  ACTIVATION_NOT_ENABLED:"激活服务正在准备中，请稍后再试。",
  ACTIVATION_UNAVAILABLE:"暂时无法完成激活，请稍后重试。",
  BILLING_UNAVAILABLE:"权益服务暂时不可用，请稍后重试。",
  PRODUCT_NOT_APPROVED_FOR_SALE:"该商品暂不可激活。",
  COMMERCE_CRYPTO_UNAVAILABLE:"卡密验证服务暂时不可用。",
  COMMERCE_DATABASE_UNAVAILABLE:"权益服务暂时不可用。",
  REDEMPTION_NOT_ENABLED:"激活服务正在准备中，请稍后再试。",
  GIFT_CODE_ACCOUNT_MISMATCH:"这张卡密已绑定其他微信账号，请切换至首次激活的账号。",
  WECHAT_VERIFICATION_REQUIRED:"请先使用微信登录或绑定微信账号。",
  TEST_CODE_EXPIRED:"管理员测试卡已过期，请重新生成。",
  TEST_CODE_ACCOUNT_MISMATCH:"这张测试卡只允许当前管理员账号激活，请切换到生成测试卡时使用的家长账号。",
  INTERNAL_AUTH_REQUIRED:"激活服务暂时不可用。",
  INVALID_REQUEST:"卡密格式不正确，请检查后重试。",
};

export default function ActivationPage(){
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [needsLogin,setNeedsLogin]=useState(false);
  const [activated,setActivated]=useState(false);
  const [giftActivated,setGiftActivated]=useState(false);
  const [testExpiresAt,setTestExpiresAt]=useState<string|null>(null);

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setError("");setNeedsLogin(false);
    const normalized=code.trim().toUpperCase();
    if(!/^[A-F0-9]{32}$/.test(normalized)){
      setError("请检查卡密是否完整。");return;
    }
    setBusy(true);
    try{
      const response=await fetch("/api/activation/redeem",{
        method:"POST",credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({code:normalized}),
      });
      const result=await response.json().catch(()=>({}));
      if(response.status===401){setNeedsLogin(true);setError(messages.LOGIN_REQUIRED);return;}
      if(!response.ok){setError(messages[String(result.error||result.code||"")]||messages.ACTIVATION_UNAVAILABLE);return;}
      if(typeof result.orderId!=="string"){setError(messages.ACTIVATION_UNAVAILABLE);return;}
      setTestExpiresAt(result.testMode===true&&typeof result.expiresAt==="string"?result.expiresAt:null);
      setGiftActivated(result.giftMode===true);
      setActivated(true);setCode("");
    }catch{setError(messages.ACTIVATION_UNAVAILABLE)}
    finally{setBusy(false)}
  }

  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.brandHeader}>
          <p className={styles.brand}><span>SOCTHINK</span><i aria-hidden="true">·</i><span>智量巧算</span></p>
        </header>
        <section className={styles.card}>
          {activated?(
            <div className={styles.success} role="status">
              <p className={styles.successTitle}>{testExpiresAt?"管理员测试激活成功":"激活成功"}</p>
              <p className={styles.successDescription}>{testExpiresAt
                ?`这是临时测试权益，不产生订单或付款记录。有效至 ${new Date(testExpiresAt).toLocaleString("zh-CN")}。`
                :giftActivated?"考试使用权益已到账，请进入对应考试。":"权益已到账，现在可以开始使用。"}</p>
              <Link href={giftActivated?"/assessments/english-speaking/wuhan-buyout":"/account"} className={styles.successLink}>{giftActivated?"查看考试使用权益":"进入我的账户"}</Link>
            </div>
          ):(
            <>
              <h1 className={styles.title}>输入卡密，立即激活</h1>
              <form onSubmit={submit} className={styles.form}>
                <label htmlFor="activation-code" className={styles.srOnly}>卡密</label>
                <input
                  id="activation-code" name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  value={code} onChange={event=>setCode(event.target.value.replace(/[^a-fA-F0-9]/g,"").slice(0,32))}
                  placeholder="粘贴或输入卡密" maxLength={32}
                  className={styles.input} required aria-describedby="activation-hint"
                />
                <p id="activation-hint" className={styles.hint}>每张卡密只能激活一次。</p>
                {error&&<div role="alert" className={styles.error}>
                  <p>{error}</p>
                  {needsLogin&&<Link href="/login?next=%2Factivation" className={styles.loginLink}>登录家长账号</Link>}
                </div>}
                <button type="submit" disabled={busy||code.length!==32} className={styles.submit}>
                  {busy?"正在激活…":"立即激活"}
                </button>
              </form>
            </>
          )}
        </section>
        <footer className={styles.footer}>
          <Link href="/digital-purchase-policy" className={styles.afterSales}>售后与退款</Link>
        </footer>
      </div>
    </div>
  );
}
