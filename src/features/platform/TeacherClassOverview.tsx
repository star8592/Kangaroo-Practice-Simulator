"use client";

import {useEffect,useState,type FormEvent} from "react";
import styles from "@/app/workspace/workspace.module.css";

type TeacherClass={id:string;tenant_id:string;name:string};
const API="/english/pronunciation/classroom-api";
const TEACHER="/english/pronunciation/app/teacher/homework";

function validClass(value:unknown):value is TeacherClass{
 if(!value||typeof value!=="object")return false;
 const c=value as Record<string,unknown>;
 return typeof c.id==="string"&&typeof c.tenant_id==="string"&&typeof c.name==="string";
}
async function request(path:string,body?:object){
 const r=await fetch(API+path,{credentials:"same-origin",cache:"no-store",
  ...(body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}:{})});
 const data=await r.json().catch(()=>null);
 if(!r.ok||!data)throw Error(data?.error||"操作失败，请重试");
 return data;
}
async function getClasses():Promise<TeacherClass[]>{
 const data=await request("/teacher/classes");
 if(!Array.isArray(data.classes))throw Error("无法读取班级");
 return data.classes.filter(validClass);
}
export default function TeacherClassOverview(){
 const [classes,setClasses]=useState<TeacherClass[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [name,setName]=useState("");
 const [creating,setCreating]=useState(false);
 const [showCreate,setShowCreate]=useState(false);
 const [notice,setNotice]=useState("");
 useEffect(()=>{
  let active=true;
  void getClasses().then(items=>{if(active)setClasses(items)})
   .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"无法读取班级")})
   .finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[]);
 async function createClass(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(creating||loading||name.trim().length<2)return;
  setCreating(true);setError("");setNotice("");
  try{
   const before=await getClasses();
   const created=await request(before.length?"/teacher/classes/create":"/teacher/onboard",{class_name:name.trim()});
   const after=await getClasses();
   setClasses(after);
   if(!after.some(c=>c.id===created.class_id&&c.tenant_id===created.tenant_id&&!before.some(b=>b.id===c.id&&b.tenant_id===c.tenant_id)))
    throw Error("未确认新班级，请核对列表后再试");
   setName("");setShowCreate(false);setNotice("班级已创建");
  }catch(reason){setError(reason instanceof Error?reason.message:"创建失败，请核对班级列表")}
  finally{setCreating(false)}
 }
 return <>
  <nav className={styles.quickGrid} aria-label="教学快捷操作">
   <a href={TEACHER+"#teacher-materials"}>我的教材</a>
   <a href="#teacher-own-classes">我的班级</a>
   <a href={TEACHER+"#teacher-new-assignment"}>布置作业</a>
   <a href={TEACHER+"#teacher-reports"}>作业与成绩</a>
  </nav>
  <section className={styles.classSection} aria-labelledby="teacher-own-classes">
   <div className={styles.headingRow}>
    <h2 id="teacher-own-classes">我的班级</h2>
    <button className={styles.createButton} type="button" disabled={loading||creating} aria-expanded={showCreate} onClick={()=>setShowCreate(v=>!v)}>{showCreate?"取消":"＋ 创建班级"}</button>
   </div>
   {showCreate&&<form className={styles.createForm} onSubmit={createClass}>
    <label htmlFor="workspace-class-name">班级名称</label>
    <input id="workspace-class-name" value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={60} required placeholder="例如：二年级英语A班"/>
    <button className={styles.createButton} type="submit" disabled={creating||name.trim().length<2}>{creating?"创建中…":"确认创建"}</button>
   </form>}
   {loading&&<p role="status">正在加载班级…</p>}
   {error&&<p role="alert" className={styles.error}>{error}</p>}
   {notice&&<p role="status">{notice}</p>}
   {!loading&&!error&&!classes.length&&<p>还没有班级，请先创建。</p>}
   <div className={styles.classGrid}>
    {classes.map(item=><article key={item.tenant_id+":"+item.id} className={styles.classCard}>
     <h3>{item.name}</h3>
     <div className={styles.classActions}><a href={TEACHER+"?classId="+encodeURIComponent(item.id)+"#teacher-classes"}>打开班级</a><a href={TEACHER+"?classId="+encodeURIComponent(item.id)+"#teacher-new-assignment"}>布置作业</a><a href={TEACHER+"?classId="+encodeURIComponent(item.id)+"#teacher-reports"}>成绩</a></div>
    </article>)}
   </div>
  </section>
 </>;
}
