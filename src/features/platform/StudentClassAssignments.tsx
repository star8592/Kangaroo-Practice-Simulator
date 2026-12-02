"use client";
import {useEffect,useState} from "react";
import {
  type StudentClassAssignment,type StudentTaskHistory,type StudentTaskItems,
  validAssignment,assignmentStatus,scoreLabel,
} from "./student-class-assignment-model";
import styles from "@/app/my/learning/learning-dashboard.module.css";

const ROOT="/english/pronunciation/classroom-api";
const ID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
async function get<T>(url:string,signal?:AbortSignal):Promise<T>{
 const res=await fetch(url,{credentials:"same-origin",cache:"no-store",signal});
 const body:unknown=await res.json().catch(()=>null);
 if(!res.ok){
  const msg=body&&typeof body==="object"&&"error" in body&&typeof body.error==="string"
   ?body.error:"课堂服务 HTTP "+res.status;
  throw Error(msg);
 }
 return body as T;
}

/** Student task directory with server-authorized practice entry. */
export default function StudentClassAssignments({tenant,classId}:{
 tenant:string;classId:string;
}){
 const [opening,setOpening]=useState<string|null>(null);
 const [openError,setOpenError]=useState("");
 const [items,setItems]=useState<StudentClassAssignment[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [selected,setSelected]=useState<string|null>(null);
 const [detail,setDetail]=useState<{task:StudentTaskItems;history:StudentTaskHistory}|null>(null);
 const [detailLoading,setDetailLoading]=useState(false);
 const [detailError,setDetailError]=useState("");
 const base=ROOT+"/student/tenants/"+tenant+"/classes/"+classId+"/assignments";

 useEffect(()=>{
  let active=true;
  const controller=new AbortController();
  if(!ID.test(tenant)||!ID.test(classId))return;
  void get<{assignments:unknown[]}>(base,controller.signal).then(value=>{
   if(!active)return;
   const valid=Array.isArray(value.assignments)?
    value.assignments.filter(validAssignment).slice(0,100):[];
   setItems(valid);
  }).catch(e=>{if(active&&e instanceof Error&&e.name!=="AbortError")setError(e.message);})
   .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;controller.abort();};
 },[base,tenant,classId]);

 async function startTask(task:StudentClassAssignment){
  if(opening||task.lifecycle!=="published")return;
  setOpening(task.id);setOpenError("");
  try{
   const response=await fetch(ROOT+"/student/tenants/"+tenant+(task.kind==="word"?"/word-assignments/":"/assignments/")+task.id+"/open",{method:"POST",credentials:"same-origin",cache:"no-store"});
   const body=await response.json();
   const prefix="/english/pronunciation/app/"+(task.kind==="word"?"w/":"a/")+tenant+"/";
   if(!response.ok||typeof body.practice_path!=="string"||!body.practice_path.startsWith(prefix)||!(task.kind==="word"?body.practice_path===prefix+task.id:/^[a-f0-9]{64}$/.test(body.practice_path.slice(prefix.length))))throw Error(body.error||"无法打开作业");
   window.location.assign(body.practice_path);
  }catch(e){setOpenError(e instanceof Error?e.message:"无法打开作业");}
  finally{setOpening(null);}
 }
 async function openTask(task:StudentClassAssignment){
  if(detailLoading)return;
  if(selected===task.id){setSelected(null);setDetail(null);setDetailError("");return;}
  if(!ID.test(task.id))return;
  setSelected(task.id);setDetail(null);setDetailError("");setDetailLoading(true);
  try{
   if(task.kind==="word"){
    const result=await get<{task:StudentTaskItems;history:StudentTaskHistory}>(ROOT+"/student/tenants/"+tenant+"/word-assignments/"+task.id+"/detail");
    if(result.task.assignment_id!==task.id)throw Error("作业编号不一致");
    setDetail(result);return;
   }
   const historyUrl=ROOT+"/tenants/"+tenant+"/assignments/"+task.id+"/my-attempts";
   const taskUrl=ROOT+"/student/tenants/"+tenant+"/assignments/"+task.id+"/items";
   const [taskData,historyData]=await Promise.all([
    get<StudentTaskItems>(taskUrl),get<StudentTaskHistory>(historyUrl)
   ]);
   setDetail({task:taskData,history:historyData});
  }catch(e){setDetailError(e instanceof Error?e.message:"暂时无法读取该作业");}
  finally{setDetailLoading(false);}
 }
 const invalid=!ID.test(tenant)||!ID.test(classId);
 const visibleError=invalid?"课堂编号无效":error;
 const pending=items.filter(a=>a.lifecycle==="published"&&!a.submitted).length;
 const finished=items.filter(a=>a.submitted).length;
 return <section className={styles.taskSection} aria-labelledby="student-class-tasks">
  <div className={styles.taskHeader}>
   <h4 id="student-class-tasks">老师布置的英语作业</h4>
   {!loading&&!visibleError?<span className={styles.taskCounts}>待完成 {pending} · 已提交 {finished}</span>:null}
  </div>
  {loading&&!invalid?<p role="status" className={styles.taskNotice}>正在读取本班真实作业…</p>:null}
  {visibleError?<p role="alert" className={styles.classError}>本班作业读取失败：{visibleError}。这不影响你继续自主学习。</p>:null}
  {!loading&&!visibleError&&items.length===0?<p className={styles.taskNotice}>这个班级暂未发布英语作业。请确认老师布置作业的班级是否与当前班级一致。</p>:null}
  {openError?<p role="alert" className={styles.classError}>{openError}</p>:null}
  {!visibleError&&items.length>0?<div className={styles.taskList}>
   {items.map(task=><div className={styles.taskCard} key={task.id}>
    <div className={styles.taskCardBody}>
     <div className={styles.taskTitle}><strong>{task.title}</strong>
      <span className={styles.taskStatus}>{assignmentStatus(task)}</span></div>
     <p>{task.kind==="mixed"?String(task.word_count??0)+" 词 + "+task.sentence_count+" 句":task.sentence_count+(task.kind==="word"?" 个单词或短语":" 句跟读")} · 已保存评分 {task.attempt_count} 次 · {task.kind==="mixed"?"跟读最佳":"最佳"} {scoreLabel(task.best_score)}
      {task.feedback_count>0?" · 老师反馈 "+task.feedback_count+" 条":""}</p>
    </div>
    {task.lifecycle==="published"?<button type="button" disabled={opening!==null} onClick={()=>void startTask(task)}>{opening===task.id?"正在打开…":task.submitted?"再次练习":task.claimed?"继续作业":"领取作业"}</button>:null}
    <button type="button" onClick={()=>void openTask(task)}
     aria-expanded={selected===task.id} aria-controls={"student-task-detail-"+task.id}>
     {selected===task.id?"收起作业":"查看作业与反馈"}
    </button>
    {selected===task.id?<div id={"student-task-detail-"+task.id} className={styles.taskDetails}>
      {detailLoading?<p role="status">正在核对本人的作业和反馈…</p>:null}
      {detailError?<p role="alert" className={styles.classError}>{detailError}</p>:null}
      {detail&&!detailLoading?<div>
        <h5>{task.kind==="word"?"本次要练习的词汇":"本次要练习的句子"}</h5>
        <ol>{Array.isArray(detail.task.items)&&detail.task.items.length?
          detail.task.items.map((item,i)=><li key={i}>{item.sentence}</li>):
          <li>当前作业暂无已发布的句子。</li>}</ol>
        {task.kind==="mixed"&&detail.task.vocabulary?.length?<><h5>本次要练习的词汇</h5><ol>{detail.task.vocabulary.map((item,i)=><li key={i}>{item.sentence}</li>)}</ol></>:null}
        <h5>我的练习结果</h5>
        <p>{detail.history.submitted?"作业已提交":"作业未提交"} · 已保存 {detail.history.attempt_count} 条{task.kind==="mixed"?"跟读":""}评分记录</p>
        {Array.isArray(detail.history.attempts)&&detail.history.attempts.length?
         <div className={styles.taskScores}>
          {detail.history.attempts.slice(0,6).map(h=><span key={h.attempt_id}>
            {scoreLabel(h.score)} · {new Date(h.time).toLocaleDateString("zh-CN")}
          </span>)}
         </div>:<p>还没有本作业的有效录音评分。</p>}
        {task.kind==="mixed"&&Array.isArray(detail.history.word_attempts)&&detail.history.word_attempts.length>0?<><h5>单词评分记录</h5><div className={styles.taskScores}>{detail.history.word_attempts.slice(0,6).map(h=><span key={h.attempt_id}>{h.word} · {scoreLabel(h.score)}</span>)}</div></>:null}
        {Array.isArray(detail.history.teacher_feedback)&&detail.history.teacher_feedback.length?
          <div className={styles.taskFeedback}><h5>老师给我的反馈</h5>
           {detail.history.teacher_feedback.map((f,i)=><div key={f.feedback_id||i}><p>{f.comment}</p>{f.has_audio&&f.feedback_id?<audio controls preload="none" aria-label="老师语音点评" src={ROOT+"/tenants/"+tenant+"/assignments/"+task.id+"/feedback-audio/"+f.feedback_id}/>:null}</div>)}
          </div>:<p>{task.kind==="word"?"词汇练习暂不支持教师文字反馈。":"老师暂未针对本作业留下反馈。"}</p>}

       </div>:null}
     </div>:null}
   </div>)}
  </div>:null}
 </section>;
}
