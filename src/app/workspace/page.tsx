import Link from "next/link";
import {cookies} from "next/headers";
import {redirect} from "next/navigation";
import {PARENT_SESSION_COOKIE,parentFromSessionToken,isWechatNicknamePlaceholder} from "@/lib/parent-auth";
import {isSiteOwner} from "@/lib/site-owner";
import {myAuthorizedModules} from "@/lib/platform-grants";
import TeacherClassOverview from "@/features/platform/TeacherClassOverview";
import styles from "./workspace.module.css";

export const dynamic="force-dynamic";
export const metadata={title:"我的管理工作台｜SOC THINK",robots:{index:false,follow:false}};
export default async function Page(){
 const jar=await cookies();
 const me=parentFromSessionToken(jar.get(PARENT_SESSION_COOKIE)?.value);
 if(!me?.active||!(me.wechatId||me.wechatOpenId))redirect("/login?next=%2Fworkspace");
 if(isWechatNicknamePlaceholder(me.name))redirect("/account/profile?next=%2Fworkspace");
 let modules:Awaited<ReturnType<typeof myAuthorizedModules>>=[];
 let unavailable=false;
 try{modules=await myAuthorizedModules(me.id)}catch{unavailable=true}
 const owner=isSiteOwner(me);
 const otherModules=modules.filter(m=>m.id!=="english.pronunciation");
 return <div className={styles.shell}>
  <header className={styles.hero}>
   <h1>教师工作台</h1>
   <p>{me.name}，你好</p>
  </header>
  {owner?<div className={styles.ownerAction}><Link href="/admin">平台管理中心</Link><Link href="/admin/platform-authorizations">授权教师和模块</Link></div>:null}
  {!unavailable&&modules.some(m=>m.id==="english.pronunciation")?<TeacherClassOverview/>:null}
  {unavailable?<section role="alert" className={styles.notice}>
   <h2>权限服务暂时无法连接</h2>
   <p>为避免错误展示管理权限，已暂停加载模块；原产品工作台和学习记录没有被修改。</p>
  </section>:modules.length===0?<section className={styles.notice}>
   {owner?<><h2>平台管理权限已生效</h2>
    <p>当前微信账号已获平台管理员授权。这里的教学项目仍按独立的模块权限展示，不会凭平台身份自动伪造教师或班级授权。</p>
    <Link href="/admin">进入平台管理中心</Link></>:<>
    <h2>尚未获得项目管理权限</h2>
    <p>平台管理员授权后，这里才会出现相应模块。普通课程可以从学习首页打开。</p>
    <Link href="/english">浏览学习课程</Link></>}
  </section>:otherModules.length>0?<section aria-labelledby="my-modules">
   <h2 id="my-modules">其他教学项目</h2>
   <div className={styles.modules}>{otherModules.map(m=><article key={m.id} className={styles.module}>
    <small>{m.product}</small><h3>{m.name}</h3>
    <Link href={m.managementUrl}>进入管理 <span aria-hidden="true">→</span></Link>
   </article>)}</div>
  </section>:null}
  {owner&&<p className={styles.owner}><Link href="/admin/platform-authorizations">平台管理员 · 管理模块授权</Link></p>}
 </div>;
}
