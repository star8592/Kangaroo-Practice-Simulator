import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {platformAdminPrincipal} from "@/lib/platform-admin-principal";
import ActivationWorkbench from "./workbench";

export const dynamic="force-dynamic";
export const metadata = { title: "卡密履约工作台 · SOC THINK", robots: { index: false, follow: false } };
export default async function ActivationAdminPage(){
  const principal=platformAdminPrincipal(await cookies());
  if(!principal)redirect("/admin/login");
  return <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8">
    <header className="space-y-2">
      <p className="text-sm font-medium text-slate-500">SOCTHINK · 管理员工具</p>
      <h1 className="text-2xl font-semibold text-slate-950">卡密签发与退款撤权</h1>
      <p className="text-sm leading-6 text-slate-600">用于人工核验外部平台付款后逐单签发。此工作台不读取小红书支付状态，也不会自动发消息给买家。</p>
    </header>
    <ActivationWorkbench/>
  </div>;
}
