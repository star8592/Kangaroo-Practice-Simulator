"use client";
import { useCallback, useEffect, useState } from "react";
import styles from "./classroom.module.css";

type Teacher = {
  account_id: string; name: string; status: string;
  applied_at: string; reviewed_at?: string | null;
};
type Candidate={
  account_id:string;name:string;
  teacher_status:string;authorization_source?:"platform"|"classroom";last_login_at:number|null;
};
const API = "/english/pronunciation/classroom-api";

async function jsonResponse(url:string, init?:RequestInit) {
  const response = await fetch(url,{
    credentials:"same-origin",cache:"no-store",...init,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 404 || response.status === 503) throw new Error("课堂服务尚未部署完成，教师审批暂不可用");
    if (response.status === 401 || response.status === 403) throw new Error("请使用已绑定的站点所有者微信身份登录");
    throw new Error(body?.error || "请求失败");
  }
  return body;
}

export default function ClassroomAdminClient({ initialSubject, ownerBound, ownerEmailVerified, ownerContactEmail, emailDeliveryReady, siteOwner, legacyAdmin, wechatLoggedIn }: {
  initialSubject:string;
  ownerBound: boolean; ownerEmailVerified: boolean; ownerContactEmail: string; emailDeliveryReady: boolean;
  siteOwner: boolean; legacyAdmin: boolean; wechatLoggedIn: boolean;
}) {
  const [email,setEmail] = useState(ownerContactEmail);
  const [code,setCode] = useState("");
  const [step,setStep] = useState<"email"|"verify">("email");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [teachers,setTeachers] = useState<Teacher[]>([]);
  const [listError,setListError] = useState("");
  const [userSearch,setUserSearch] = useState("");
  const [candidates,setCandidates] = useState<Candidate[]>([]);
  const [searchDone,setSearchDone] = useState(false);
  // Keep the exact main-site account selection when following the link from
  // the paginated user directory. We never infer identity from a nickname.
  const [sourceLookup,setSourceLookup] = useState(
    initialSubject?"subject="+encodeURIComponent(initialSubject):""
  );
  useEffect(()=>{
    if(!siteOwner||!initialSubject)return;
    let active=true;
    jsonResponse(API+"/admin/users?subject="+encodeURIComponent(initialSubject))
      .then(result=>{
        if(!active)return;
        setCandidates(Array.isArray(result?.users)?result.users:[]);
        setSearchDone(true);
      })
      .catch(e=>{if(active)setMessage(e instanceof Error?e.message:"账号读取失败")});
    return()=>{active=false};
  },[initialSubject,siteOwner]);

  const refresh = useCallback(async () => {
    try {
      const result = await jsonResponse(API + "/admin/teachers");
      setTeachers(Array.isArray(result?.requests) ? result.requests : []);
      setListError("");
    } catch (e) {setListError(e instanceof Error ? e.message : "课堂服务暂不可用");}
  },[]);
  useEffect(() => {
    if (!siteOwner) return;
    let active = true;
    jsonResponse(API + "/admin/teachers")
      .then(result => {
        if (!active) return;
        setTeachers(Array.isArray(result?.requests) ? result.requests : []);
        setListError("");
      })
      .catch(e => {
        if (active) setListError(e instanceof Error ? e.message : "课堂服务暂不可用");
      });
    return () => { active = false; };
  },[siteOwner]);

  async function bootstrap(action: "start"|"confirm"|"claim"|"email/start"|"email/confirm") {
    setBusy(true);setMessage("");
    try {
      const result=await jsonResponse("/api/admin/site-owner/" + action,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(action==="start" || action==="claim" || action==="email/start"?{email}:{email,code}),
      });
      if(result?.ok && (action==="start" || action==="email/start")) {
        setStep("verify");setMessage("验证码已发送到该邮箱，10 分钟内完成绑定");
      } else {
        setMessage("站点所有者绑定成功，即将更新后台权限");
        window.location.reload();
      }
    } catch (e) {setMessage(e instanceof Error ? e.message : "绑定失败");}
    finally {setBusy(false);}
  }
  async function decision(t:Teacher,approve:boolean) {
    if(!window.confirm("确认" + (approve?"批准":"撤销") + "教师「" + t.name + "」？"))return;
    setBusy(true);setMessage("");
    try {
      await jsonResponse(API + "/admin/teachers/" + encodeURIComponent(t.account_id) + "/decision",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({approve}),
      });
      setMessage("教师「" + t.name + "」权限已更新");
      await refresh();
    } catch(e) {setMessage(e instanceof Error ? e.message : "操作失败");}
    finally {setBusy(false);}
  }
  async function findExistingWechatUsers() {
    if(!siteOwner||busy||[...userSearch.trim()].length<2)return;
    setBusy(true);setMessage("");
    try {
      const query="q="+encodeURIComponent(userSearch.trim().slice(0,60));
      const found=await jsonResponse(API+"/admin/users?"+query);
      setSourceLookup(query);
      setCandidates(Array.isArray(found.users)?found.users:[]);
      setSearchDone(true);
    } catch(e){setMessage(e instanceof Error?e.message:"微信用户搜索失败");}
    finally{setBusy(false);}
  }
  async function directTeacher(candidate:Candidate,approve:boolean){
    if(!window.confirm("确认"+(approve?"开通":"撤销")+"「"+candidate.name+"」（账号尾号 "+candidate.account_id.slice(-8)+"）的英语课堂实际任课资格？"))return;
    setBusy(true);setMessage("");
    try {
      await jsonResponse(API+"/admin/teachers/direct",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({account_id:candidate.account_id,approve}),
      });
      setMessage("已更新「"+candidate.name+"」的英语课堂任课权限");
      const found=await jsonResponse(API+"/admin/users?"+sourceLookup);
      setCandidates(Array.isArray(found.users)?found.users:[]);
      await refresh();
    } catch(e){setMessage(e instanceof Error?e.message:"直接授权失败");}
    finally{setBusy(false);}
  }
  return <div className={styles.stack}>
    <section className={styles.panel}>
      <h2>英语跟读 · 实际任课授权</h2>
      <p>英语发音教师优先使用平台统一模块授权，即可创建本人班级。这里保留历史课堂单独审批记录。请从<a href="/admin/users">统一用户列表</a>选择微信账号，或按昵称搜索后核对账号尾号。已获授权的教师可在此进入真实工作台进行只读排障，不会改变教师登录状态或教学数据。</p>
      {siteOwner?<>
        <form className={styles.form} onSubmit={e=>{e.preventDefault();void findExistingWechatUsers();}}>
          <label>搜索微信用户昵称（至少 2 个字）
            <input type="search" maxLength={60} value={userSearch}
              onChange={e=>setUserSearch(e.target.value)} placeholder="输入老师微信昵称"/>
          </label>
          <button type="submit" disabled={busy||[...userSearch.trim()].length<2}>按昵称搜索</button>
        </form>
        {initialSubject&&<p className={styles.tip}>来自统一用户列表 · 正在核对所选账号 {initialSubject}。真实授权前请确认账号信息。</p>}
        {searchDone && !candidates.length && <p>没有找到符合条件的已验证微信账号，请从用户列表重新核对。</p>}
        <div className={styles.list}>{candidates.map(c=><div className={styles.teacher} key={c.account_id}>
          <div><strong>{c.name}</strong><p>账号尾号 {c.account_id.slice(-8)} · {c.teacher_status==="approved"?"英语任课已开通":"英语任课未开通"}</p></div>
          {c.teacher_status==="approved"&&<a href={"/english/pronunciation/app/admin/teacher-preview/"+encodeURIComponent(c.account_id)}>查看教师工作台</a>}
          {c.authorization_source==="platform"
            ? <a href="/admin/platform-authorizations">修改平台教师授权</a>
            : <button type="button" disabled={busy}
                onClick={()=>void directTeacher(c,c.teacher_status!=="approved")}>
                {c.teacher_status==="approved"?"撤销原课堂任课":"开通原课堂任课"}
              </button>}
        </div>)}</div>
      </>:<p className={styles.tip}>仅已绑定的站点所有者可以直接指定教师。</p>}
      {message&&<p role="status" className={styles.tip}>{message}</p>}
    </section>
    <section className={styles.panel}>
      <div className={styles.titleRow}><div><h2>英语跟读 · 任课教师名单</h2>
        <p>此处仅管理历史课堂独立审批记录。现在的新教师请统一到平台模块授权管理开通；授权撤销不删除历史课堂资料。</p></div>
        <button type="button" disabled={!siteOwner || busy} onClick={()=>void refresh()}>刷新申请</button></div>
      {siteOwner&&!listError&&<p className={styles.tip}>
        原课堂独立审批记录：已批准 {teachers.filter(t=>t.status==="approved").length} 人 · 待审批 {teachers.filter(t=>t.status==="pending").length} 人 · 已撤销 {teachers.filter(t=>t.status==="revoked").length} 人
      </p>}
      {!siteOwner
        ? <p className={styles.tip}>完成站点所有者绑定后，才可审批教师。</p>
        : listError
          ? <p role="status" className={styles.warn}>{listError}</p>
          : teachers.length===0
            ? <p>暂无教师申请。</p>
            : <div className={styles.list}>{teachers.map(t=><div className={styles.teacher} key={t.account_id}>
                <div><strong>{t.name}</strong><p>状态：{t.status==="pending"?"待审批":t.status==="approved"?"已批准":"已撤销"}</p></div>
                {t.status==="approved"&&<a href={"/english/pronunciation/app/admin/teacher-preview/"+encodeURIComponent(t.account_id)}>查看教师工作台</a>}
                <button type="button" disabled={busy} onClick={()=>void decision(t,t.status!=="approved")}>
                  {t.status==="approved"?"移除教师（撤销权限）":t.status==="revoked"?"恢复教师资格":"批准为教师"}
                </button>
              </div>)}</div>}
    </section>
    <details className={styles.panel} open={!siteOwner}>
      <summary>管理员身份和安全设置{siteOwner?" · 主站微信已验证":""}</summary>
      {siteOwner
        ? <><p className={styles.ok}>你的主站微信已通过所有者身份绑定。今后可使用该微信登录管理教师。</p>
            {!ownerEmailVerified && <p className={styles.warn}>绑定邮箱尚未通过验证码验证，仅作为联系地址，不能用于管理员登录或恢复权限。</p>}
            {!ownerEmailVerified && emailDeliveryReady && <div className={styles.form}>
              <p>当前联系邮箱：{ownerContactEmail}</p>
              {step==="verify" && <label>邮箱验证码<input type="text" inputMode="numeric" maxLength={6}
                value={code} onChange={e=>setCode(e.target.value)} placeholder="6 位验证码"/></label>}
              <button disabled={busy || (step==="verify" && code.length!==6)}
                onClick={()=>void bootstrap(step==="email"?"email/start":"email/confirm")}>
                {step==="email"?"验证已绑定邮箱":"完成邮箱验证"}</button>
            </div>}
          </>
        : ownerBound
          ? <p className={styles.warn}>网站已有所有者身份，请使用已绑定的微信登录。不会允许通过邮箱重复认领。</p>
          : <>
              <p>首次设置需要同时证明：现有管理员账号、本人微信登录、本人邮箱验证码。绑定一次即可。</p>
              <p className={styles.tip}>原管理员：{legacyAdmin?"已登录":"未登录"} · 微信身份：{wechatLoggedIn?"已登录":"未登录"}</p>
              {(!legacyAdmin || !wechatLoggedIn)
                ? <p className={styles.warn}>请先在本浏览器完成两项身份登录：
                  {!legacyAdmin && <a href="/admin/login">原管理员登录</a>}
                  {!legacyAdmin && !wechatLoggedIn && " · "}
                  {!wechatLoggedIn && <a href="/login?next=%2Fadmin%2Fclassroom">主站微信登录</a>}
                  ，再返回此页。</p>
                : <div className={styles.form}>
                    <label>所有者邮箱（验证码验证）<input type="email" autoComplete="email"
                      value={email} onChange={e=>setEmail(e.target.value)} placeholder="输入你控制的邮箱"/></label>
                    {step==="verify" &&
                      <label>邮箱验证码<input type="text" inputMode="numeric" maxLength={6}
                        value={code} onChange={e=>setCode(e.target.value)} placeholder="6 位数字验证码"/></label>}
                    <button type="button" disabled={busy || !email.trim() || (step==="verify" && code.length!==6)}
                      onClick={()=>void bootstrap(!emailDeliveryReady?"claim":step==="email"?"start":"confirm")}>
                      {busy?"正在验证…":!emailDeliveryReady?"管理员＋微信双重确认，立即开通":step==="email"?"向邮箱发送验证码":"验证并绑定为网站所有者"}</button>
                    {!emailDeliveryReady && <p className={styles.tip}>当前主站尚未启用邮箱发信。邮箱将记录为待验证联系地址，不作为权限凭据。</p>}
                  </div>}
            </>}
      {message && <p role="status" className={styles.tip}>{message}</p>}
    </details>
  </div>;
}
