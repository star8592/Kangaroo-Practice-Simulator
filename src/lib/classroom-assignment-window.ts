import {ClassroomFailure} from "./classroom-web-core";

// Calendar dates are always Beijing dates. End is exclusive midnight of the next day.
export function assignmentWindow(body:Record<string,unknown>,now=Date.now(),required=false){
 const day=86400000, today=new Date(now+8*3600000).toISOString().slice(0,10);
 function date(value:unknown){
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new ClassroomFailure(400,"请选择正确的作业日期");
  const ms=Date.parse(value+"T00:00:00+08:00");
  if(!Number.isFinite(ms)||new Date(ms+8*3600000).toISOString().slice(0,10)!==value)throw new ClassroomFailure(400,"请选择正确的作业日期");
  return ms;
 }
 const start=body.start_date==null?(required?null:date(today)):date(body.start_date);
 const end=body.end_date==null?(required?NaN:date(today)+7*day):date(body.end_date)+day;
 if(!Number.isFinite(end)||end<=now||end>now+366*day||(start!==null&&start>=end))throw new ClassroomFailure(400,"截止日期须晚于当前时间及开始日期，且不超过一年");
 return {starts_at:start===null?null:new Date(start).toISOString(),due_at:new Date(end).toISOString()};
}
