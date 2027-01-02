import {cookies} from "next/headers";
import Link from "next/link";
import {redirect} from "next/navigation";
import {platformAdminPrincipal} from "@/lib/platform-admin-principal";
import GiftWorkbench from "./gift-workbench";
import ActivationWorkbench from "./workbench";

export const dynamic="force-dynamic";
export const metadata={title:"卡密履约 · SOC THINK",robots:{index:false,follow:false}};
export default async function ActivationAdminPage({searchParams}:{searchParams:Promise<{view?:string}>}){
  const principal=platformAdminPrincipal(await cookies());
  if(!principal)redirect("/admin/login");
  const {view}=await searchParams;
  const mode=view==="refund"?"refund":"issue";
  return <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
    <header className="space-y-2">
      <p className="text-sm font-medium text-slate-500">SOCTHINK · 管理员工具</p>
      <h1 className="text-2xl font-semibold text-slate-950">{mode==="refund"?"退款与权益撤销":"卡密签发"}</h1>
      <p className="text-sm leading-6 text-slate-600">{mode==="refund"?"仅在支付平台确认退款完成后撤销对应权益；本页面不会发起资金退款。":"核验真实付款后，按订单签发卡密。重复处理同一订单不会重复发卡。"}</p>
      {mode==="refund"
        ?<Link href="/admin/commerce/activation" className="inline-flex text-sm font-semibold text-blue-700 underline underline-offset-4">← 返回卡密签发</Link>
        :<Link href="/admin/commerce/activation?view=refund" className="inline-flex text-sm font-semibold text-blue-700 underline underline-offset-4">前往退款与权益撤销 →</Link>}
    </header>
    {mode==="issue"&&process.env.SOCTHINK_ACTIVATION_GIFT_ENABLED==="1"&&<GiftWorkbench/>}
    <ActivationWorkbench mode={mode} testEnabled={process.env.SOCTHINK_ACTIVATION_TEST_ENABLED==="1"}/>
  </div>;
}
