// Existing Next handlers are migration DEBT, not permission to add Node business endpoints.
// The single Little Number Lab catch-all is a narrow session/role gateway: it
// authenticates existing Next sessions and proxies to Rust; Rust owns domain logic.
// Removal of a legacy handler is always allowed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const inventory=JSON.parse(fs.readFileSync(path.join(root,'docs/architecture/SOCTHINK_LEGACY_NEXT_API_INVENTORY_20261116.json'),'utf8'));
const legacy=new Map(inventory.entries.map(row=>[row.file,new Set(row.methods)]));
assert.equal(legacy.size,inventory.entries.length,'Duplicate inventory entries');
assert.equal(legacy.size,91,'Audit baseline must remain the verified 2026-11-16 list; do not expand it');
const METHODS=['GET','POST','PUT','PATCH','DELETE','OPTIONS','HEAD'];
const KEAI_AUTH_GATEWAY='src/app/api/keai/[...path]/route.ts';
const COMMERCE_PROXY_ROUTES=new Set([
 'src/app/api/activation/redeem/route.ts',
 'src/app/api/admin/commerce/issue-code/route.ts',
 'src/app/api/admin/commerce/issue-test-code/route.ts',
 'src/app/api/admin/commerce/lookup-activation/route.ts',
 'src/app/api/admin/commerce/revoke-code/route.ts',
 'src/app/api/admin/commerce/issue-gift-code/route.ts',
 'src/app/api/admin/commerce/revoke-gift-code/route.ts',
]);
function walk(dir){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(x=>{
  const p=path.join(dir,x.name);
  return x.isDirectory()?walk(p):[p];
 });
}
const present=walk(path.join(root,'src/app/api')).filter(p=>p.endsWith('/route.ts'))
 .map(p=>path.relative(root,p).split(path.sep).join('/')).sort();
let mutations=0;
const unexpected=[];
for(const file of present){
 const old=legacy.get(file);
 if(!old){
  if(COMMERCE_PROXY_ROUTES.has(file)){
   const source=fs.readFileSync(path.join(root,file),'utf8');
   assert.ok(source.includes('proxyCommerceRust'),file+' must delegate business work to the Rust commerce API');
   for(const forbidden of ['billingPool','client.query','sqlx::','createCipheriv','createDecipheriv','createHmac'])
    assert.ok(!source.includes(forbidden),file+' must not own business persistence or cryptography: '+forbidden);
   if(file.includes('/activation/redeem/')){
    assert.ok(source.includes('parentFromSessionToken')&&source.includes('PARENT_SESSION_COOKIE'),
      'activation gateway must derive the buyer identity from the signed parent session');
   }else{
    assert.ok(source.includes('platformAdminPrincipal')&&source.includes('sameOriginMutation'),
      'admin commerce gateway must enforce admin session and same-origin mutation');
   }
   continue;
  }
  if(file===KEAI_AUTH_GATEWAY){
   const source=fs.readFileSync(path.join(root,file),'utf8');
   assert.ok(source.includes('handleKeaiGet')&&source.includes('handleKeaiPost'),
     'Keai gateway must delegate to the session/role proxy');
   assert.ok(source.includes('export async function GET')&&source.includes('export async function POST'),
     'Keai gateway exposes only GET and POST');
   for(const method of ['PUT','PATCH','DELETE','OPTIONS','HEAD'])
    assert.ok(!source.includes('export const '+method),'Keai gateway must not expose '+method);
   continue;
  }
  unexpected.push('NEW_NEXT_HANDLER '+file);
  continue;
 }
 const source=fs.readFileSync(path.join(root,file),'utf8');
 const declared=new Set();
 for(const m of METHODS)
  if(new RegExp('export\\s+(?:async\\s+)?function\\s+'+m+'\\b|export\\s+const\\s+'+m+'\\b').test(source))
   declared.add(m);
 for(const method of declared){
  if(!old.has(method))unexpected.push('NEW_NEXT_BUSINESS_METHOD '+method+' '+file);
 }
 if([...declared].some(m=>['POST','PATCH','PUT','DELETE'].includes(m)))mutations++;
}
assert.deepEqual(unexpected,[],
 'SOC THINK front/backend boundary: new commerce handlers are allowed only as session-authenticated, same-origin, HMAC-signed Rust proxies');
console.log('SOCTHINK_NEXT_RUST_BOUNDARY=PASS verified_legacy='+inventory.entries.length+
 ' remaining_next='+present.length+' mutating_routes='+mutations+
 ' migrated_or_deleted='+[...legacy.keys()].filter(x=>!present.includes(x)).length+
 ' keai_auth_gateway='+(present.includes(KEAI_AUTH_GATEWAY)?1:0)+' rust_commerce_proxies='+COMMERCE_PROXY_ROUTES.size+' new_business_handlers=0');
