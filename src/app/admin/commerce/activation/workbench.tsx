"use client";

import {useState} from "react";

type IssueResult={ok?:boolean;code?:string;codeId?:string;replayed?:boolean;error?:string};
type RevokeResult={ok?:boolean;revoked?:boolean;alreadyRevoked?:boolean;error?:string};

const field="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-600 focus:ring-2 focus:ring-slate-200";
const label="mb-1 block text-sm font-medium text-slate-700";

export default function ActivationWorkbench(){
  const [productId,setProductId]=useState("");
  const [channel,setChannel]=useState("xiaohongshu_personal");
  const [externalOrderId,setExternalOrderId]=useState("");
  const [paymentEvidence,setPaymentEvidence]=useState("");
  const [paymentVerified,setPaymentVerified]=useState(false);
  const [issueBusy,setIssueBusy]=useState(false);
  const [issueError,setIssueError]=useState("");
  const [issued,setIssued]=useState<IssueResult|null>(null);
  const [codeId,setCodeId]=useState("");
  const [refundEvidence,setRefundEvidence]=useState("");
  const [refundVerified,setRefundVerified]=useState(false);
  const [revokeBusy,setRevokeBusy]=useState(false);
  const [revokeMessage,setRevokeMessage]=useState("");

  async function issue(){
    setIssueBusy(true);setIssueError("");setIssued(null);
    try{
      const response=await fetch("/api/admin/commerce/issue-code",{method:"POST",
        headers:{"content-type":"application/json"},credentials:"same-origin",
        body:JSON.stringify({productId,channel,externalOrderId,paymentEvidence,paymentVerified})});
      const result=await response.json() as IssueResult;
      if(!response.ok||!result.code||!result.codeId)throw new Error(result.error||"签发失败");
      setIssued(result);setCodeId(result.codeId);
    }catch(error){setIssueError(error instanceof Error?error.message:"签发失败")}
    finally{setIssueBusy(false)}
  }
  async function revoke(){
    setRevokeBusy(true);setRevokeMessage("");
    try{
      const response=await fetch("/api/admin/commerce/revoke-code",{method:"POST",
        headers:{"content-type":"application/json"},credentials:"same-origin",
        body:JSON.stringify({codeId,refundEvidence,refundVerified})});
      const result=await response.json() as RevokeResult;
      if(!response.ok||!result.ok)throw new Error(result.error||"撤销失败");
      setRevokeMessage(result.alreadyRevoked?"该卡密此前已撤销。":"卡密已撤销，已兑换权益同步撤销。");
    }catch(error){setRevokeMessage(error instanceof Error?error.message:"撤销失败")}
    finally{setRevokeBusy(false)}
  }

  return <div className="space-y-6">
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 space-y-1">
        <h2 className="text-lg font-semibold text-slate-900">按订单签发一张卡密</h2>
        <p className="text-sm text-slate-600">同一渠道订单重复操作会恢复原卡密，不会重复签发。</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className={label}>商品 SKU</span><input className={field} value={productId} onChange={e=>setProductId(e.target.value)} placeholder="填写已审批的商品 ID"/></label>
        <label><span className={label}>销售渠道</span><select className={field} value={channel} onChange={e=>setChannel(e.target.value)}>
          <option value="xiaohongshu_personal">小红书个人店（人工核验）</option>
          <option value="manual_transfer">人工转账</option>
          <option value="other_approved">其他已批准渠道</option>
        </select></label>
        <label><span className={label}>外部订单号</span><input className={field} value={externalOrderId} onChange={e=>setExternalOrderId(e.target.value)} placeholder="平台订单号"/></label>
        <label><span className={label}>付款凭证编号</span><input className={field} value={paymentEvidence} onChange={e=>setPaymentEvidence(e.target.value)} placeholder="支付流水号或可审计凭证编号"/></label>
      </div>
      <label className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
        <input type="checkbox" className="mt-1" checked={paymentVerified} onChange={e=>setPaymentVerified(e.target.checked)}/>
        <span>我已在支付平台后台独立核实该订单已实际付款、金额正确且未退款。此操作会记录我的人工核验声明。</span>
      </label>
      <button disabled={issueBusy||!productId.trim()||!externalOrderId.trim()||!paymentEvidence.trim()||!paymentVerified}
        onClick={issue} className="mt-4 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40">
        {issueBusy?"正在签发…":"核验后签发卡密"}
      </button>
      {issueError&&<p role="alert" className="mt-3 text-sm text-red-700">{issueError}</p>}
      {issued?.code&&<div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <p className="text-sm font-semibold text-emerald-900">{issued.replayed?"已恢复该订单原卡密":"卡密签发成功"}</p>
        <code className="mt-2 block break-all rounded-lg bg-white p-3 text-base tracking-wider text-slate-950">{issued.code}</code>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button onClick={()=>navigator.clipboard.writeText(issued.code||"")} className="rounded-lg border border-emerald-800 px-3 py-2 text-sm font-medium text-emerald-950">复制卡密</button>
          <span className="text-xs text-slate-600">卡密编号：{issued.codeId}</span>
        </div>
        <p className="mt-2 text-xs text-emerald-900">请通过已确认的买家联系渠道交付。不要把卡密写入公开群聊、日志或商品描述。</p>
      </div>}
    </section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 space-y-1">
        <h2 className="text-lg font-semibold text-slate-900">核验退款并撤销权益</h2>
        <p className="text-sm text-slate-600">仅在退款已由支付平台确认后操作。已兑换权益会同步撤销。</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className={label}>卡密编号</span><input className={field} value={codeId} onChange={e=>setCodeId(e.target.value)} placeholder="ac_…"/></label>
        <label><span className={label}>退款凭证编号</span><input className={field} value={refundEvidence} onChange={e=>setRefundEvidence(e.target.value)} placeholder="平台退款单号"/></label>
      </div>
      <label className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
        <input type="checkbox" className="mt-1" checked={refundVerified} onChange={e=>setRefundVerified(e.target.checked)}/>
        <span>我已独立核实退款成功，并确认该退款单对应上述卡密。</span>
      </label>
      <button disabled={revokeBusy||!codeId.trim()||!refundEvidence.trim()||!refundVerified}
        onClick={revoke} className="mt-4 rounded-lg border border-red-300 px-4 py-2.5 text-sm font-medium text-red-800 disabled:cursor-not-allowed disabled:opacity-40">
        {revokeBusy?"处理中…":"确认退款并撤销卡密权益"}
      </button>
      {revokeMessage&&<p role="status" className="mt-3 text-sm text-slate-700">{revokeMessage}</p>}
    </section>
  </div>;
}
