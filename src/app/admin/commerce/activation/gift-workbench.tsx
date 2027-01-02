"use client";
import {useState,useRef} from "react";
export default function GiftWorkbench(){
 const [sku,setSku]=useState("wuhan_2027_speaking_buyout_v1");
 const [code,setCode]=useState("");
 const [id,setId]=useState("");
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [revokeId,setRevokeId]=useState("");
 const [revokeReason,setRevokeReason]=useState("");
 const [revokeMessage,setRevokeMessage]=useState("");
 const [revokeBusy,setRevokeBusy]=useState(false);
 const lock=useRef(false);
 async function revoke(){
  if(revokeBusy)return;
  setRevokeBusy(true);setRevokeMessage("");
  try{
   const r=await fetch("/api/admin/commerce/revoke-gift-code",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({codeId:revokeId.trim(),reason:revokeReason.trim()})});
   const data=await r.json();
   if(!r.ok||!data.ok)throw new Error(data.error||"撤销失败");
   setRevokeMessage(data.revoked?"已撤销赠送卡及对应权益。":"该卡此前已撤销。");
   setRevokeId("");setRevokeReason("");
  }catch(e){setRevokeMessage(e instanceof Error?e.message:"撤销失败")}
  finally{setRevokeBusy(false)}
 }
 async function issue(){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError("");setCode("");setId("");
  try{
   const r=await fetch("/api/admin/commerce/issue-gift-code",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({productId:sku})});
   const data=await r.json();
   if(!r.ok||!data.ok||!data.code)throw new Error(data.error||"签发失败");
   setCode(data.code);setId(data.codeId);
  }catch(e){setError(e instanceof Error?e.message:"签发失败")}
  finally{lock.current=false;setBusy(false)}
 }
 return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
 <h2 className="text-lg font-semibold">预签发卡密 · 库存／赠送</h2>
 <p className="text-sm text-slate-600">首激绑定账号。武汉中考卡覆盖2027备考周期；可预存至小红书，站内制卡不登记付款，销售以小红书订单为准。</p>
 <label className="block text-sm">商品编号<input className="mt-1 block w-full rounded-lg border p-3" value={sku} onChange={e=>setSku(e.target.value)} disabled={busy}/></label>
 <button className="rounded-lg bg-slate-900 px-4 py-3 text-white disabled:opacity-40" disabled={busy||!sku.trim()} onClick={issue}>{busy?"签发中…":"生成卡密"}</button>
 {error&&<p role="alert" className="text-red-700">{error}</p>}
 {code&&<div className="space-y-2"><code className="block break-all rounded-lg bg-slate-100 p-3">{code}</code><button className="rounded-lg border px-3 py-2" onClick={()=>navigator.clipboard.writeText(code).catch(()=>setError("复制失败，请手动复制"))}>复制卡密</button><p className="break-all text-xs">卡密编号：{id}</p><a className="text-blue-700 underline" href="/activation">客户激活入口</a></div>}
 <div className="border-t pt-4 space-y-3">
  <h3 className="font-medium">撤销赠送卡</h3>
  <p className="text-xs text-slate-500">仅管理员可操作。撤销后，已绑定账号的对应权益也会失效。</p>
  <input className="block w-full rounded-lg border p-3 text-sm" value={revokeId} onChange={e=>setRevokeId(e.target.value)} placeholder="赠送卡编号 gac_…" />
  <input className="block w-full rounded-lg border p-3 text-sm" value={revokeReason} onChange={e=>setRevokeReason(e.target.value)} placeholder="撤销原因（必填）" />
  <button className="rounded-lg border border-red-300 px-4 py-2 text-sm text-red-700 disabled:opacity-40" disabled={revokeBusy||!/^gac_[a-f0-9]{32}$/.test(revokeId.trim())||!revokeReason.trim()} onClick={revoke}>{revokeBusy?"撤销中…":"确认撤销赠送卡"}</button>
  {revokeMessage&&<p role="status" className="text-sm">{revokeMessage}</p>}
 </div>
 </section>
}
