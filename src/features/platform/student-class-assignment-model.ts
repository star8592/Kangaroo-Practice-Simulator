export type StudentClassAssignment={
 id:string;kind?:"sentence"|"word";title:string;lifecycle:"published"|"closed";published_at:string|null;
 availability?:"scheduled"|"open"|"closed";starts_at?:string|null;due_at?:string|null;
 sentence_count:number;receipt_status:string;claimed:boolean;submitted:boolean;
 attempt_count:number;best_score:number|null;feedback_count:number;
};
export type StudentTaskHistory={
 receipt_status:string;submitted:boolean;attempt_count:number;
 attempts:Array<{attempt_id:string;score:number|null;time:string;model_version:string}>;
 teacher_feedback:Array<{comment:string;at:string;feedback_id?:string;has_audio?:boolean}>;
};
export type StudentTaskItems={
 assignment_id:string;title:string;lifecycle:"published"|"closed";
 items:Array<{ordinal:number;sentence:string}>;
};
export function validAssignment(value:unknown):value is StudentClassAssignment{
 if(!value||typeof value!=="object")return false;
 const a=value as Record<string,unknown>;
 return (a.kind===undefined||a.kind==="word"||a.kind==="sentence")&&typeof a.id==="string"&&/^[a-f0-9-]{36}$/i.test(a.id) &&
  typeof a.title==="string"&&a.title.length>0&&a.title.length<=160 &&
  (a.lifecycle==="published"||a.lifecycle==="closed") &&
  typeof a.sentence_count==="number"&&a.sentence_count>=0 &&
  typeof a.attempt_count==="number"&&a.attempt_count>=0 &&
  typeof a.feedback_count==="number"&&a.feedback_count>=0 &&
  typeof a.submitted==="boolean"&&typeof a.claimed==="boolean" &&
  (a.best_score===null||(typeof a.best_score==="number"&&
   Number.isFinite(a.best_score)&&a.best_score>=0&&a.best_score<=100));
}
export function assignmentStatus(a:StudentClassAssignment):string{
 if(a.submitted)return "已提交";
 if(a.lifecycle==="closed"||a.availability==="closed")return "已结束";
 if(a.availability==="scheduled")return "未到开始日期";
 if(a.claimed||a.attempt_count>0)return "练习中";
 return "待开始";
}
export function scoreLabel(score:number|null):string{
 return typeof score==="number"&&Number.isFinite(score)&&score>=0&&score<=100?
  (Math.round(score*10)/10).toString()+" 分":"暂无评分";
}

export function canStartAssignment(a:StudentClassAssignment,now=Date.now()):boolean{
 if(a.lifecycle!=="published"||a.availability==="scheduled"||a.availability==="closed")return false;
 if(a.starts_at&&Date.parse(a.starts_at)>now)return false;
 if(a.due_at&&Date.parse(a.due_at)<=now)return false;
 return true;
}
export function assignmentDateLabel(a:StudentClassAssignment):string{
 const format=(v:string,exclusive=false)=>{
  const ms=Date.parse(v);
  return Number.isFinite(ms)?new Date(ms+8*3600000-(exclusive?1:0)).toISOString().slice(0,10):"";
 };
 const start=a.starts_at?format(a.starts_at):"",end=a.due_at?format(a.due_at,true):"";
 return start&&end?start+" 至 "+end+"（北京时间）":end?"截止 "+end+"（北京时间）":"";
}
