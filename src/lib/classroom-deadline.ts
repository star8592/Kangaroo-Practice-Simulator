import {ClassroomFailure} from "./classroom-web-core";
// Current schema supports an actual deadline, not scheduled future starts.
export function classroomDeadline(body:Record<string,unknown>,now=Date.now(),required=false):string{
 const DAY=86400000,today=new Date(now+8*3600000).toISOString().slice(0,10);
 if(body.start_date!=null&&body.start_date!==today)
  throw new ClassroomFailure(400,"当前版本发布后立即开始，请只设置截止日期");
 const value=body.end_date;
 if(value==null&&!required)return new Date(now+7*DAY).toISOString();
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new ClassroomFailure(400,"请选择正确的截止日期");
 const ms=Date.parse(value+"T00:00:00+08:00");
 if(!Number.isFinite(ms)||new Date(ms+8*3600000).toISOString().slice(0,10)!==value||ms+DAY<=now||ms+DAY>now+366*DAY)
  throw new ClassroomFailure(400,"截止日期不能早于今天或超过一年");
 return new Date(ms+DAY).toISOString();
}
