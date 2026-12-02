const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const Module = require("node:module");
const source=fs.readFileSync("src/app/review/page.tsx","utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
let state, seen;
const mods={
 "next/headers":{cookies:async()=>({get:k=>state.cookies[k]?{value:state.cookies[k]}:undefined})},
 "next/navigation":{redirect:p=>{throw Error("redirect:"+p)},notFound:()=>{throw Error("notFound")}},
 "@/components/ReviewClient":{default:()=>null},
 "@/lib/auth":{SESSION_COOKIE:"student",userFromSessionToken:t=>t==="valid-student"?{id:"student-1"}:null,wechatBuyerStudyUser:id=>({id:"wx-"+id})},
 "@/lib/parent-auth":{PARENT_SESSION_COOKIE:"buyer",parentFromSessionToken:t=>t==="valid-wx"?{id:"buyer-1",active:true,wechatOpenId:"openid"}:t==="inactive-wx"?{id:"buyer-1",active:false,wechatOpenId:"openid"}:null},
 "@/lib/review-attempt":{buildReviewAttempt:(u,id)=>{seen=[u.id,id];return u.id===state.owner?{examId:"demo",questions:[]}:null}},
 "react/jsx-runtime":{jsx:(_c,props)=>props}
};
const m=new Module("review-route-test");
m.require=k=>{assert.ok(Object.hasOwn(mods,k),k);return mods[k]};
m._compile(code,"review-route-test.js");
const run=(cookies,owner,attemptId="attempt-123")=>{state={cookies,owner};seen=null;return m.exports.default({searchParams:Promise.resolve({attemptId})})};
(async()=>{
 let result=await run({buyer:"valid-wx"},"wx-buyer-1");assert.deepEqual(seen,["wx-buyer-1","attempt-123"]);assert.equal(result.initialAttempt.attemptId,"attempt-123");
 await run({student:"valid-student"},"student-1");assert.deepEqual(seen,["student-1","attempt-123"]);
 await run({buyer:"valid-wx",student:"valid-student"},"wx-buyer-1");assert.deepEqual(seen,["wx-buyer-1","attempt-123"]);
 await assert.rejects(run({buyer:"valid-wx"},"someone-else"),/notFound/);
 await assert.rejects(run({buyer:"inactive-wx"},"wx-buyer-1"),/redirect:\/login\?next=%2Freview%3FattemptId%3Dattempt-123/);
 await assert.rejects(run({},"none"),/redirect:\/login\?next=%2Freview%3FattemptId%3Dattempt-123/);
 console.log("PASS: 6 route cases (WeChat, student, precedence, ownership, inactive, unauthenticated return path)");
})().catch(e=>{console.error(e);process.exitCode=1});
