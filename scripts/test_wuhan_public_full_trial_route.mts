import assert from "node:assert/strict";
import {NextRequest} from "next/server";
import {GET} from "../src/app/api/platform/billing/me/route";

const previous=process.env.SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED;
const previousFull=process.env.SOCTHINK_WUHAN_FULL_TRIAL_ENABLED;
process.env.SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED="1";
delete process.env.SOCTHINK_WUHAN_FULL_TRIAL_ENABLED;
const exact="/english/pronunciation/app/exam-simulator?paper=wuhan-2027&mode=simulation&edition=city&version=W2&set=WH01&access=full-trial";
const req=(uri:string)=>new NextRequest("https://socthink.cn/api/platform/billing/me",{
  headers:{"x-socthink-exam-original-uri":uri},
});
try{
  assert.equal((await GET(req(exact))).status,401,"feature flag off must keep the free full trial hidden and gated");
  process.env.SOCTHINK_WUHAN_FULL_TRIAL_ENABLED="1";
  assert.equal((await GET(req(exact))).status,204,"enabled exact public WH01 full trial must pass without login");
  assert.equal((await GET(req(exact+"&extra=1"))).status,401,"extra query must not bypass paid gate");
  assert.equal((await GET(req(exact.replace("set=WH01","set=WH02")))).status,401);
  assert.equal((await GET(req(exact.replace("mode=simulation","mode=practice")))).status,401);
  assert.equal((await GET(req(exact.replace("access=full-trial","access=full-trial&access=full-trial")))).status,401);
  assert.equal((await GET(req("/english/pronunciation/app/exam-simulator?paper=beijing-2026"))).status,204);
  assert.equal((await GET(req("https://evil.example/english/pronunciation/app/exam-simulator?paper=wuhan-2027"))).status,403);
  console.log("WUHAN_PUBLIC_FULL_TRIAL_ROUTE_PASS exact_WH01_18_item_only=true anonymous=true paid_gate_preserved=true");
}finally{
  if(previous===undefined)delete process.env.SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED;
  else process.env.SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED=previous;
  if(previousFull===undefined)delete process.env.SOCTHINK_WUHAN_FULL_TRIAL_ENABLED;
  else process.env.SOCTHINK_WUHAN_FULL_TRIAL_ENABLED=previousFull;
}
