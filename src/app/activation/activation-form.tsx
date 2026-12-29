"use client";

import {useState,type FormEvent} from "react";
import Link from "next/link";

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
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
      <section className="mx-auto w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6">
          <p className="text-sm font-semibold tracking-wide text-blue-700">SOCTHINK · 智量巧算</p>
          <h1 className="mt-3 text-2xl font-bold">激活学习权益</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">输入购买后收到的卡密，将对应训练权益绑定到当前登录账号。</p>
        </div>
        {orderId?(
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4" role="status">
            <p className="font-semibold text-emerald-800">激活成功</p>
            <p className="mt-1 text-sm text-emerald-700">学习权益已绑定到当前账号。</p>
            <Link href="/account" className="mt-4 inline-flex rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">查看我的权益</Link>
          </div>
        ):(
          <form onSubmit={submit} className="space-y-4">
            <label htmlFor="activation-code" className="block text-sm font-medium text-slate-700">卡密</label>
            <input
              id="activation-code" name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
              value={code} onChange={event=>setCode(event.target.value.replace(/[^a-fA-F0-9]/g,"").slice(0,32))}
              placeholder="请输入 32 位卡密" maxLength={32}
              className="w-full rounded-xl border border-slate-300 px-4 py-3 font-mono text-base tracking-wider outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
              aria-describedby="activation-hint" required
            />
            <p id="activation-hint" className="text-xs text-slate-500">卡密不区分大小写；每张卡密只能绑定一个账号。</p>
            {error&&<p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            <button type="submit" disabled={busy||code.length!==32} className="w-full rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300">
              {busy?"正在验证并激活…":"立即激活"}
            </button>
          </form>
        )}
        <div className="mt-6 border-t border-slate-100 pt-4 text-sm text-slate-500">
          尚未登录？<Link href="/login?next=%2Factivation" className="font-medium text-blue-700 hover:underline">登录家长账号</Link>
          <p className="mt-2">请勿将卡密转发给他人。遇到问题请通过购买渠道联系售后。</p>
        </div>
      </section>
    </main>
  );
}
