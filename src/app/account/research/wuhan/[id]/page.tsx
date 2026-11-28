import {cookies} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {PARENT_SESSION_COOKIE,parentFromSessionToken} from "@/lib/parent-auth";
import {wuhanScoringEnabled,wuhanScoringReaderPool} from "@/lib/wuhan-scoring-db";
import {WuhanScoringPending} from "@/components/WuhanScoringPending";
import {WuhanResearchReport} from "@/components/WuhanResearchReport";
export const dynamic="force-dynamic";
export const metadata={robots:{index:false,follow:false}};
export default async function ResearchReportPage({params}:{params:Promise<{id:string}>}){
 if(!wuhanScoringEnabled())notFound();
 const {id}=await params;
 if(!/^[0-9a-f]{32}$/.test(id))notFound();
 const token=(await cookies()).get(PARENT_SESSION_COOKIE)?.value;
 const user=parentFromSessionToken(token);
 if(!token||!user?.active||!(user.wechatId||user.wechatOpenId))redirect("/login?next="+encodeURIComponent("/account/research/wuhan/"+id));
 let report:unknown=null,job:{state?:unknown}|null=null;
 try{
  const c=await wuhanScoringReaderPool().connect();
  try{
   report=(await c.query("SELECT exam_access_draft.read_research_report($1,$2) AS v",[user.id,id])).rows[0]?.v??null;
   if(!report)job=((await c.query("SELECT exam_access_draft.read_research_scoring($1,$2) AS v",[user.id,id])).rows[0]?.v as {state?:unknown}|undefined)??null;
  }finally{c.release()}
 }catch{return <section data-site-shell="content"><h1>研究报告暂不可用</h1><p>服务连接失败，不会生成成绩或扣次。</p></section>}
 if(!report&&(job?.state==="queued"||job?.state==="leased"))return <WuhanScoringPending attemptId={id} state={job.state}/>;
 if(!report&&job?.state==="failed")return <section data-site-shell="content"><h1>本次评分未完成</h1><p>没有生成有效成绩。请返回练习或联系老师，不会因本次评分失败扣次。</p><a href="/account">返回个人中心</a></section>;
 if(!report)notFound();
 return <WuhanResearchReport report={report}/>;
}
