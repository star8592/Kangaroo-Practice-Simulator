"use client";

import {useState,type FormEvent} from "react";
import Link from "next/link";
import styles from "./activation.module.css";

const messages:Record<string,string>={
  LOGIN_REQUIRED:"请先登录家长账号，再激活卡密。",
  INVALID_CODE:"卡密格式不正确或不存在，请检查后重试。",
  CODE_ALREADY_USED:"这张卡密已被其他账号激活。",
  CODE_REVOKED:"这张卡密已失效，请联系购买渠道客服。",
  PRODUCT_UNAVAILABLE:"商品权益暂不可激活，请联系客服。",
  ACTIVATION_NOT_ENABLED:"激活服务正在准备中，请稍后再试。",
  ACTIVATION_UNAVAILABLE:"暂时无法完成激活，请稍后重试。",
  BILLING_UNAVAILABLE:"权益服务暂时不可用，请稍后重试。",
  PRODUCT_NOT_APPROVED_FOR_SALE:"该商品暂不可激活，请联系购买渠道客服。",
  COMMERCE_CRYPTO_UNAVAILABLE:"卡密验证服务暂时不可用，请稍后重试。",
  COMMERCE_DATABASE_UNAVAILABLE:"权益服务暂时不可用，请稍后重试。",
  REDEMPTION_NOT_ENABLED:"激活服务正在准备中，请稍后再试。",
  INTERNAL_AUTH_REQUIRED:"激活服务暂时不可用，请稍后重试。",
  INVALID_REQUEST:"卡密格式不正确，请检查后重试。",
};

export default function ActivationPage(){
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [orderId,setOrderId]=useState("");
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setError("");setOrderId("");
    const normalized=code.trim().toUpperCase();
    if(!/^[A-F0-9]{32}$/.test(normalized)){
      setError("请输入完整的 32 位卡密。");return;
    }
    setBusy(true);
    try{
      const response=await fetch("/api/activation/redeem",{
        method:"POST",credentials:"same-origin",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({code:normalized}),
      });
      const result=await response.json().catch(()=>({}));
      if(response.status===401){setError(messages.LOGIN_REQUIRED);return;}
      if(!response.ok){setError(messages[String(result.error||result.code||"")]||messages.ACTIVATION_UNAVAILABLE);return;}
      if(typeof result.orderId!=="string"){setError(messages.ACTIVATION_UNAVAILABLE);return;}
      setOrderId(result.orderId);
      setCode("");
    }catch{setError(messages.ACTIVATION_UNAVAILABLE)}
    finally{setBusy(false)}
  }
  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.brandHeader}>
          <p className={styles.brand}>
            <span>SOCTHINK</span>
            <i aria-hidden="true">·</i>
            <span>智量巧算</span>
          </p>
        </header>

        <section className={styles.card}>
          <div className={styles.content}>
            <div className={styles.intro}>
              <h1 className={styles.title}>激活学习权益</h1>
              <p className={styles.description}>
                输入购买后收到的卡密，将对应训练权益绑定到当前登录账号。
              </p>
            </div>

            {orderId?(
              <div className={styles.success} role="status">
                <p className={styles.successTitle}>激活成功</p>
                <p className={styles.successDescription}>学习权益已绑定到当前账号。</p>
                <Link href="/account" className={styles.successLink}>查看我的权益</Link>
              </div>
            ):(
              <form onSubmit={submit} className={styles.form}>
                <label htmlFor="activation-code" className={styles.label}>卡密</label>
                <input
                  id="activation-code" name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  value={code} onChange={event=>setCode(event.target.value.replace(/[^a-fA-F0-9]/g,"").slice(0,32))}
                  placeholder="请输入 32 位卡密" maxLength={32}
                  className={styles.input}
                  aria-describedby="activation-hint" required
                />
                <p id="activation-hint" className={styles.hint}>卡密不区分大小写；每张卡密只能绑定一个账号。</p>
                {error&&<p role="alert" className={styles.error}>{error}</p>}
                <button type="submit" disabled={busy||code.length!==32} className={styles.submit}>
                  {busy?"正在验证并激活…":"立即激活"}
                </button>
              </form>
            )}
          </div>
        </section>

        <footer className={styles.footer}>
          <p className={styles.loginLine}>
            尚未登录？<Link href="/login?next=%2Factivation" className={styles.loginLink}>登录家长账号</Link>
          </p>
          <p className={styles.safety}>请勿将卡密转发给他人。遇到问题请通过购买渠道联系售后。</p>
        </footer>
      </div>
    </main>
  );
}
