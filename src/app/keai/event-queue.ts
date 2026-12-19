type LearningEvent=Record<string,unknown>;
export type RecordSync="saved"|"offline"|"error";
const inFlight=new Set<string>();
const flushing=new Set<string>();
const prefix=(learner:string)=>"keai.pending.v2."+encodeURIComponent(learner)+".";
function keys(learner:string):string[]{
  const result:string[]=[];const start=prefix(learner);
  for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(start))result.push(k)}
  return result.sort();
}
async function post(event:LearningEvent,retry:boolean){
  return fetch("/api/keai/events",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...event,clientRetry:retry}),keepalive:true});
}
function eventId(){return crypto.randomUUID().replace(/-/g,"")}
export async function saveEvent(learner:string,event:LearningEvent):Promise<RecordSync>{
  const id=eventId(), payload={...event,clientEventId:id};
  const key=prefix(learner)+String(Date.now()).padStart(13,"0")+"."+id;
  let queued=false;
  try{localStorage.setItem(key,JSON.stringify(payload));queued=true}catch{}
  inFlight.add(key);
  try{
    const response=await post(payload,false);
    if(response.ok){if(queued)localStorage.removeItem(key);return "saved"}
    return queued?"offline":"error";
  }catch{return queued?"offline":"error"}
  finally{inFlight.delete(key)}
}
export async function flushQueuedEvents(learner:string){
  if(flushing.has(learner))return;flushing.add(learner);
  try{
    for(const key of keys(learner).filter(key=>!inFlight.has(key)).slice(0,20)){
      const raw=localStorage.getItem(key);if(!raw)continue;
      try{
        const res=await post(JSON.parse(raw),true);
        if(res.ok)localStorage.removeItem(key);
        if(res.status===429||res.status===401||res.status===403||res.status>=500)break;
      }catch{break}
    }
  }catch{}
  finally{flushing.delete(learner)}
}
