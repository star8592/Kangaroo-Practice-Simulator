// Central-platform candidate, server-only. No account or billing creation.
import crypto from "node:crypto";
export const PRODUCT="ai-teacher";
export const CAPABILITY="education.ai_teacher";
type Grant={capability:string;scopeKind:string;scopeId:string;role:string};
function validSecret(v:string|undefined):v is string{return typeof v==="string"&&v.length>=32&&v.length<=256}
export function backendAuthorized(configured:string|undefined,presented:string):boolean{
 if(!validSecret(configured)||!validSecret(presented))return false;
 const digest=(v:string)=>crypto.createHash("sha256").update(v).digest();
 return crypto.timingSafeEqual(digest(configured),digest(presented));
}
export function decision(accountId:string,grants:readonly Grant[],subjectKey:string|undefined){
 if(!validSecret(subjectKey)||!/^par_[a-f0-9]{18}$/.test(accountId))throw new Error("authorization unavailable");
 const authorized=grants.some(g=>g.capability===CAPABILITY&&g.scopeKind==="product"&&g.scopeId===""&&(g.role==="teacher"||g.role==="module-admin"));
 if(!authorized)return null;
 const subject="soc_"+crypto.createHmac("sha256",subjectKey).update(PRODUCT+":"+accountId).digest("hex").slice(0,40);
 return {subject,product:PRODUCT,active:true,role_authorized:true,custom_template_entitled:false};
}
