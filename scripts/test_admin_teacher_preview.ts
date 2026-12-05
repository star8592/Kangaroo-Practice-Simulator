import assert from "node:assert/strict";
import {NextRequest} from "next/server";
import {actorForClassroomRequest,ClassroomFailure,type Actor} from "../src/lib/classroom-web-core";

const owner:Actor={masterId:"par_0123456789abcdef01",accountId:"11111111-1111-4111-8111-111111111111",name:"owner",admin:true};
const teacher:Actor={masterId:"par_abcdef012345678901",accountId:"22222222-2222-4222-8222-222222222222",name:"teacher",admin:false};
const target="33333333-3333-4333-8333-333333333333";
function request(method:string,query=""){return new NextRequest("https://socthink.cn/english/pronunciation/classroom-api/teacher/classes"+query,{method})}
async function failure(promise:Promise<unknown>,status:number){
 await assert.rejects(promise,(error:unknown)=>error instanceof ClassroomFailure&&error.status===status);
}
async function main(){
 assert.equal(await actorForClassroomRequest(request("GET"),owner),owner,"normal admin requests must retain their own identity");
 assert.equal(await actorForClassroomRequest(request("GET"),teacher),teacher,"normal teacher requests must remain unchanged");
 await failure(actorForClassroomRequest(request("GET","?teacher_preview_account_id="+target),teacher),403);
 await failure(actorForClassroomRequest(request("POST","?teacher_preview_account_id="+target),owner),403);
 await failure(actorForClassroomRequest(request("GET","?teacher_preview_account_id=not-a-uuid"),owner),400);
 await failure(actorForClassroomRequest(request("GET","?teacher_preview_account_id="+target+"&teacher_preview_account_id="+target),owner),400);
 console.log("PASS admin teacher preview authorization contract: normal identity, non-admin denial, read-only POST denial, malformed and duplicate target denial");
}
void main();
