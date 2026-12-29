"use client";
import {useState} from "react";
type IssueResult={ok?:boolean;code?:string;codeId?:string;replayed?:boolean;error?:string};
type RevokeResult={ok?:boolean;revoked?:boolean;error?:string};
type LookupItem={codeId:string;productId:string;channel:string;externalOrderId:string|null;state:"issued"|"redeemed"|"revoked";priceMinor:number;currency:string;title:string;createdAt:string;redeemedAt:string|null;revokedAt:string|null;sourceOrderId:string|null;sourceOrderState:string|null};
type LookupResult={ok?:boolean;items?:LookupItem[];error?:string};
type TestIssueResult={ok?:boolean;code?:string;codeId?:string;expiresAt?:string;error?:string};
const field="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-600 focus:ring-2 focus:ring-slate-200";
const label="mb-1 block text-sm font-medium text-slate-700";
export default function ActivationWorkbench({mode,testEnabled=false}:{mode:"issue"|"refund";testEnabled?:boolean}){
  const [productId,setProductId]=useState("wuhan_2027_speaking_buyout_v1");
  const [channel,setChannel]=useState("xiaohongshu_personal");
  const [externalOrderId,setExternalOrderId]=useState("");
  const [paymentEvidence,setPaymentEvidence]=useState("");
  const [paymentVerified,setPaymentVerified]=useState(false);
  const [issued,setIssued]=useState<IssueResult|null>(null);
  const [testIssued,setTestIssued]=useState<TestIssueResult|null>(null);
  const [testBusy,setTestBusy]=useState(false);
  const [testConfirmed,setTestConfirmed]=useState(false);
  const [codeId,setCodeId]=useState("");
  const [lookup,setLookup]=useState("");
  const [lookupItems,setLookupItems]=useState<LookupItem[]>([]);
  const [lookupBusy,setLookupBusy]=useState(false);
  const [refundEvidence,setRefundEvidence]=useState("");
  const [refundVerified,setRefundVerified]=useState(false);
  const [message,setMessage]=useState("");
  const [isError,setIsError]=useState(false);
  const [busy,setBusy]=useState(false);

  async function issue(){
    setBusy(true);setMessage("");setIsError(false);setIssued(null);
    try{
      const response=await fetch("/api/admin/commerce/issue-code",{method:"POST",
        headers:{"content-type":"application/json"},credentials:"same-origin",
        body:JSON.stringify({productId,channel,externalOrderId,paymentEvidence,paymentVerified})});
      const result=await response.json() as IssueResult;
      if(!response.ok||!result.code||!result.codeId)throw new Error(result.error||"签发失败");
      setIssued(result);
    }catch(e){setIsError(true);setMessage(e instanceof Error?e.message:"签发失败")}
    finally{setBusy(false)}
  }
  async function issueTest(){
    setTestBusy(true);setMessage("");setIsError(false);setTestIssued(null);
    try{
      const response=await fetch("/api/admin/commerce/issue-test-code",{method:"POST",
        headers:{"content-type":"application/json"},credentials:"same-origin",
        body:JSON.stringify({productId})});
      const result=await response.json() as TestIssueResult;
      if(!response.ok||!result.ok||!result.code||!result.codeId||!result.expiresAt){
        const reason=result.error==="PARENT_LOGIN_REQUIRED"?"请先在同一浏览器登录待测试的家长账号。":
          result.error==="PARENT_WECHAT_VERIFICATION_REQUIRED"?"当前家长账号尚未完成微信验证，无法通过考试访问权限校验。":
          result.error||"管理员测试卡签发失败";
        throw new Error(reason);
      }
      setTestIssued(result);
    }catch(e){setIsError(true);setMessage(e instanceof Error?e.message:"管理员测试卡签发失败")}
    finally{setTestBusy(false)}
  }
  async function findOrder(){
    setLookupBusy(true);setMessage("");setIsError(false);setLookupItems([]);
    try{
      const response=await fetch("/api/admin/commerce/lookup-activation",{method:"POST",
        headers:{"content-type":"application/json"},credentials:"same-origin",
        body:JSON.stringify({lookup})});
      const result=await response.json() as LookupResult;
      if(!response.ok||!result.ok)throw new Error(result.error||"查询失败");
      setLookupItems(result.items||[]);
      if(!(result.items||[]).length)setMessage("没有找到匹配的订单或卡密。请使用完整订单号或卡密编号精确查询。");
    }catch(e){setIsError(true);setMessage(e instanceof Error?e.message:"查询失败")}
    finally{setLookupBusy(false)}
  }
  async function revoke(){
    setBusy(true);setMessage("");setIsError(false);
    try{
      const response=await fetch("/api/admin/commerce/revoke-code",{method:"POST",
        headers:{"content-type":"application/json"},credentials:"same-origin",
        body:JSON.stringify({codeId,externalOrderId,refundEvidence,refundVerified})});
      const result=await response.json() as RevokeResult;
      if(!response.ok||!result.ok){
        if(result.error==="REFUND_ORDER_MISMATCH")throw new Error("原购买订单号与这张卡密的签发记录不一致，请核对后重试。");
        throw new Error(result.error||"撤销失败");
      }
      setMessage(result.revoked?"已撤销卡密，已兑换权益同步撤销。":"该卡密此前已撤销，无需重复处理。");
    }catch(e){setIsError(true);setMessage(e instanceof Error?e.message:"撤销失败")}
    finally{setBusy(false)}
  }

  if(mode==="refund")return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="space-y-1">
      <h2 className="text-lg font-semibold text-slate-900">确认退款后撤销权益</h2>
      <p className="text-sm leading-6 text-slate-600">请先在原购买平台完成退款并核对订单号、退款凭证。系统会再次核对卡密绑定的原订单；这里不会向支付平台发起退款。</p>
    </div>
    <div className="mt-5 flex flex-col gap-3 sm:flex-row">
      <label className="min-w-0 flex-1"><span className={label}>按完整订单号或卡密编号查询</span><input className={field} value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="输入小红书订单号或 ac_…" onKeyDown={e=>{if(e.key==="Enter"&&!lookupBusy&&lookup.trim())findOrder()}}/></label>
      <button disabled={lookupBusy||!lookup.trim()} onClick={findOrder} className="self-end rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-800 disabled:opacity-40">{lookupBusy?"查询中…":"查询订单"}</button>
    </div>
    {lookupItems.length>0&&<div className="mt-4 space-y-3" aria-live="polite">
      <p className="text-sm font-medium text-slate-700">找到 {lookupItems.length} 条匹配记录。核对商品与订单后选择对应卡密：</p>
      {lookupItems.map(item=><article key={item.codeId} className="rounded-xl border border-slate-200 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium text-slate-900">{item.title}</span>
          <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-700">{item.state==="issued"?"未激活":item.state==="redeemed"?"已激活":"已撤销"}</span>
        </div>
        <p className="mt-2 break-all text-xs text-slate-600">卡密编号：{item.codeId}</p>
        <p className="mt-1 break-all text-xs text-slate-600">原订单：{item.externalOrderId||"未记录"} · 渠道：{item.channel}</p>
        <p className="mt-1 text-xs text-slate-600">金额：{(item.priceMinor/100).toFixed(2)} {item.currency} · 账本订单状态：{item.sourceOrderState||"尚未兑换"}</p>
        <button disabled={item.state==="revoked"||!item.externalOrderId} onClick={()=>{setCodeId(item.codeId);setExternalOrderId(item.externalOrderId||"");setMessage("");setIsError(false)}} className="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 disabled:opacity-40">{codeId===item.codeId?"已选中":"选择此记录"}</button>
      </article>)}
    </div>}
    <div className="mt-5 grid gap-4">
      <label className="block"><span className={label}>卡密编号</span><input className={field} value={codeId} onChange={e=>setCodeId(e.target.value.trim())} placeholder="ac_…"/></label>
      <label className="block"><span className={label}>原购买平台订单号</span><input className={field} value={externalOrderId} onChange={e=>setExternalOrderId(e.target.value)} placeholder="必须与签发时的订单号完全一致"/></label>
      <label className="block"><span className={label}>支付平台退款凭证号</span><input className={field} value={refundEvidence} onChange={e=>setRefundEvidence(e.target.value)} placeholder="退款单号或可审计凭证编号"/></label>
    </div>
    <label className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950">
      <input type="checkbox" className="mt-1" checked={refundVerified} onChange={e=>setRefundVerified(e.target.checked)}/>
      <span>我已核实支付平台退款成功，并确认退款单对应上述卡密。</span>
    </label>
    <button disabled={busy||!/^ac_[a-f0-9]{32}$/.test(codeId.trim())||!externalOrderId.trim()||!refundEvidence.trim()||!refundVerified}
      onClick={revoke} className="mt-4 rounded-lg border border-red-300 px-4 py-2.5 text-sm font-medium text-red-800 disabled:cursor-not-allowed disabled:opacity-40">
      {busy?"正在撤销…":"确认退款并撤销权益"}
    </button>
    {message&&<p role={isError?"alert":"status"} className={`mt-3 text-sm ${isError?"text-red-700":"text-emerald-800"}`}>{message}</p>}
  </section>;

  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="grid gap-4 sm:grid-cols-2">
      <label><span className={label}>商品 SKU</span><input className={field} value={productId} onChange={e=>setProductId(e.target.value)} placeholder="已审批的商品 ID"/></label>
      <label><span className={label}>销售渠道</span><select className={field} value={channel} onChange={e=>setChannel(e.target.value)}>
        <option value="xiaohongshu_personal">小红书个人店</option><option value="manual_transfer">人工转账</option><option value="other_approved">其他已批准渠道</option>
      </select></label>
      <label><span className={label}>外部订单号</span><input className={field} value={externalOrderId} onChange={e=>setExternalOrderId(e.target.value)} placeholder="平台订单号"/></label>
      <label><span className={label}>付款凭证编号</span><input className={field} value={paymentEvidence} onChange={e=>setPaymentEvidence(e.target.value)} placeholder="支付流水号"/></label>
    </div>
    <label className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
      <input type="checkbox" className="mt-1" checked={paymentVerified} onChange={e=>setPaymentVerified(e.target.checked)}/>
      <span>我已在支付平台独立核实订单已实际付款、金额正确且未退款。</span>
    </label>
    <button disabled={busy||!productId.trim()||!externalOrderId.trim()||!paymentEvidence.trim()||!paymentVerified}
      onClick={issue} className="mt-4 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40">
      {busy?"正在签发…":"确认并签发卡密"}
    </button>
    {message&&<p role="alert" className="mt-3 text-sm text-red-700">{message}</p>}
    {issued?.code&&<div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
      <p className="text-sm font-semibold text-emerald-900">{issued.replayed?"已恢复该订单原卡密":"卡密签发成功"}</p>
      <code className="mt-2 block break-all rounded-lg bg-white p-3 text-base tracking-wider text-slate-950">{issued.code}</code>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button onClick={()=>navigator.clipboard.writeText(issued.code||"")} className="rounded-lg border border-emerald-800 px-3 py-2 text-sm font-medium text-emerald-950">复制卡密</button>
        <span className="text-xs text-slate-600">卡密编号：{issued.codeId}</span>
      </div>
      <p className="mt-2 text-xs text-emerald-900">通过已确认的买家联系渠道交付，不要公开卡密。</p>
    </div>}
    {testEnabled&&<div className="mt-6 rounded-xl border border-dashed border-amber-400 bg-amber-50 p-4">
      <h3 className="font-semibold text-amber-950">管理员免付款测试卡</h3>
      <p className="mt-1 text-sm leading-6 text-amber-900">绑定当前已登录的家长账号；请先在同一浏览器登录待测试的家长账号。签发后10分钟内可激活，激活后提供60分钟临时测试权益。不会创建支付订单、不会计入营收，也不能转给其他账号。</p>
      <label className="mt-3 flex items-start gap-2 text-sm text-amber-950">
        <input type="checkbox" className="mt-1" checked={testConfirmed} onChange={e=>setTestConfirmed(e.target.checked)}/>
        <span>我确认这是当前账号的临时测试，不用于销售或交付客户。</span>
      </label>
      <button disabled={testBusy||!productId.trim()||!testConfirmed||!!testIssued?.code} onClick={issueTest}
        className="mt-3 rounded-lg border border-amber-700 px-4 py-2.5 text-sm font-semibold text-amber-950 disabled:cursor-not-allowed disabled:opacity-40">
        {testBusy?"正在生成测试卡…":testIssued?.code?"本次测试卡已生成":"生成免付款测试卡"}
      </button>
      {testIssued?.code&&<div className="mt-3 rounded-lg border border-amber-300 bg-white p-3">
        <p className="text-sm font-semibold text-amber-950">测试卡已生成（仅显示一次）</p>
        <code className="mt-2 block break-all rounded-lg bg-amber-50 p-3 text-base tracking-wider text-slate-950">{testIssued.code}</code>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button onClick={()=>navigator.clipboard.writeText(testIssued.code||"")} className="rounded-lg border border-amber-700 px-3 py-2 text-sm font-medium text-amber-950">复制测试卡</button>
          <span className="text-xs text-slate-600">卡密编号：{testIssued.codeId}</span>
        </div>
        <p className="mt-2 text-xs text-amber-900">请立即切换到当前家长账号打开 /activation 激活。测试卡有效至：{new Date(testIssued.expiresAt||"").toLocaleString("zh-CN")}。</p>
      </div>}
    </div>}
  </section>;
}
