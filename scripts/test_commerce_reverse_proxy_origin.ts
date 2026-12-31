import assert from "node:assert/strict";
import fs from "node:fs";
import {NextRequest} from "next/server";
import {sameOriginMutation} from "../src/lib/site-owner-bootstrap";

const env=process.env as Record<string,string|undefined>;
const prior=env.NODE_ENV;
env.NODE_ENV="production";
const make=(origin:string,site="same-origin")=>new NextRequest(
  "http://127.0.0.1:3000/api/admin/commerce/issue-gift-code",
  {method:"POST",headers:{origin,"sec-fetch-site":site}}
);
assert.equal(sameOriginMutation(make("https://socthink.cn")),true,
  "Canonical public HTTPS origin must pass behind internal HTTP reverse proxy");
assert.equal(sameOriginMutation(make("https://evil.test")),false,
  "Untrusted public origin must remain blocked");
assert.equal(sameOriginMutation(make("https://socthink.cn","cross-site")),false,
  "Cross-site mutations must remain blocked");
if(prior===undefined)delete env.NODE_ENV;else env.NODE_ENV=prior;
for(const name of ["issue-code","issue-gift-code","issue-test-code","lookup-activation","revoke-code","revoke-gift-code"]){
 const source=fs.readFileSync(`src/app/api/admin/commerce/${name}/route.ts`,"utf8");
 assert.ok(source.includes("sameOriginMutation(req)"),`${name} must use shared origin validation`);
 assert.ok(!source.includes("req.nextUrl.origin"),`${name} must not compare public origin with internal upstream origin`);
}
console.log("COMMERCE_REVERSE_PROXY_ORIGIN=PASS canonical-https+hostile-origin+cross-site+six-admin-routes");
