import {Pool} from "pg";
import {voucherPreviewEnabled} from "./commerce/voucher-preview";

type RuntimeRole="ingress"|"reader";
const localHosts=new Set(["127.0.0.1","localhost"]);
function validUrl(raw:string|undefined,role:RuntimeRole,env:NodeJS.ProcessEnv){
 if(!raw)return false;
 try{
  const u=new URL(raw),expectedUser=`wuhan_scoring_${role}_runtime`;
  if(!["postgres:","postgresql:"].includes(u.protocol)||!localHosts.has(u.hostname)||u.searchParams.get("sslmode")||u.hash)return false;
  if(env.NODE_ENV==="production")return u.username===expectedUser&&Boolean(u.password)&&u.pathname==="/socthink_wuhan_scoring_prod"&&!u.search&&(!u.port||u.port==="5432");
  const roleOption=u.searchParams.get("options");
  return u.username===(env.USER||"")&&u.pathname==="/wuhan_stage_ci"&&roleOption===`-c role=wuhan_scoring_${role}_runtime`;
 }catch{return false}
}
export function wuhanScoringEnabled(env:NodeJS.ProcessEnv=process.env){
 if(env.NODE_ENV==="production"){
  return env.SOCTHINK_WUHAN_ASYNC_SCORING==="1"&&Boolean(env.SOCTHINK_WUHAN_STAGE_KEY_FILE?.startsWith("/"))&&
   validUrl(env.SOCTHINK_WUHAN_SCORING_DATABASE_URL,"ingress",env)&&
   validUrl(env.SOCTHINK_WUHAN_SCORING_READER_DATABASE_URL,"reader",env);
 }
 return env.SOCTHINK_WUHAN_ASYNC_PREVIEW==="1"&&Boolean(env.SOCTHINK_WUHAN_STAGE_KEY_FILE?.startsWith("/"))&&voucherPreviewEnabled(env)&&
  validUrl(env.SOCTHINK_WUHAN_SCORING_DATABASE_URL,"ingress",env)&&
  validUrl(env.SOCTHINK_WUHAN_SCORING_READER_DATABASE_URL,"reader",env);
}
let ingress:Pool|undefined,reader:Pool|undefined;
function createPool(config:ConstructorParameters<typeof Pool>[0],label:string){
 const pool=new Pool(config);
 // node-postgres emits idle-client errors on the pool; without a listener an
 // otherwise recoverable connection reset can become an uncaught process error.
 pool.on("error",()=>console.error(label+"_IDLE_CONNECTION_ERROR"));
 return pool;
}
export function wuhanScoringPool(){
 if(!wuhanScoringEnabled())throw new Error("Wuhan scoring database is disabled");
 if(!ingress)ingress=createPool({connectionString:process.env.SOCTHINK_WUHAN_SCORING_DATABASE_URL,max:2,connectionTimeoutMillis:3000,idleTimeoutMillis:10000,statement_timeout:15000,application_name:"socthink-wuhan-ingress"},"WUHAN_INGRESS_DB");
 return ingress;
}
export function wuhanScoringReaderPool(){
 if(!wuhanScoringEnabled())throw new Error("Wuhan scoring database is disabled");
 if(!reader)reader=createPool({connectionString:process.env.SOCTHINK_WUHAN_SCORING_READER_DATABASE_URL,max:2,connectionTimeoutMillis:3000,idleTimeoutMillis:10000,statement_timeout:10000,application_name:"socthink-wuhan-reader"},"WUHAN_READER_DB");
 return reader;
}
export async function closeWuhanScoringPoolsForTests(){
 const pools=[ingress,reader].filter(Boolean) as Pool[];ingress=undefined;reader=undefined;
 await Promise.all(pools.map(p=>p.end()));
}
