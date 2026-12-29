import Link from "next/link";
import {DIGITAL_SALES_POLICY_VERSION,DIGITAL_SALES_POLICY_SHORT_ZH} from "@/lib/digital-sales-policy";

export const metadata={title:"售后与退款 · SOCTHINK",alternates:{canonical:"/digital-purchase-policy"}};

export default function DigitalPurchasePolicyPage(){
  return <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-900">
    <div className="mx-auto max-w-2xl">
      <Link href="/activation" className="text-sm text-slate-500 hover:text-blue-700">← 返回卡密激活</Link>
      <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold tracking-widest text-slate-500">SOCTHINK · 智量巧算</p>
        <h1 className="mt-3 text-2xl font-bold">售后与退款</h1>
        <p className="mt-3 text-sm leading-7 text-slate-600">激活和退款是两件独立的事。遇到订单、付款、卡密或权益问题，请按下面步骤处理。</p>
        <div className="mt-7 space-y-5">
          <div>
            <h2 className="font-semibold">1. 查看订单</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">登录购买时使用的账号，核对商品、付款状态和交付记录。</p>
            <Link href="/account" className="mt-2 inline-flex text-sm font-semibold text-blue-700 underline underline-offset-4">查看我的订单</Link>
          </div>
          <div className="border-t border-slate-100 pt-5">
            <h2 className="font-semibold">2. 联系原购买渠道</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">通过下单的平台联系商家售后，并准备订单编号、付款凭证及具体问题。卡密请勿公开发送；如需核验，只向已确认的官方售后渠道提供。</p>
          </div>
          <div className="border-t border-slate-100 pt-5">
            <h2 className="font-semibold">3. 退款核实与权益处理</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">未交付、无法正常使用、商品与约定严重不符及其他依法应处理的情形，将按订单和证据核查。只有支付平台确认退款完成后，才会同步处理对应卡密及已开通权益。</p>
          </div>
        </div>
        <div className="mt-7 rounded-xl bg-slate-50 p-4">
          <h2 className="font-semibold">数字商品购买规则</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">{DIGITAL_SALES_POLICY_SHORT_ZH}</p>
          <p className="mt-2 text-sm text-slate-600">具体规则版本：{DIGITAL_SALES_POLICY_VERSION}。法定消费者权利不受本说明限制。</p>
          <Link href="/digital-purchase-policy/v1" className="mt-2 inline-flex text-sm font-semibold text-blue-700 underline underline-offset-4">查看历史购买规则版本</Link>
        </div>
        <p className="mt-6 text-xs leading-5 text-slate-400">联系售后不代表退款已经批准或到账。任何售后规则均不限制依法享有的消费者权利。</p>
      </section>
    </div>
  </main>;
}
