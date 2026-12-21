import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type KeyQuestionRecord = {
  revision_id:string; question_id:string; source_sha:string; payload_sha:string;
  paper_id:string; paper_title:string; school:string|null; city:string;
  grade:string; school_year:string|null; exam_type:string|null; exam_date:string|null;
  question_no:string; topic:string|null; question_type:string|null;
  rights_id:string; rights_basis:string; rights_holder:string; evidence_uri:string;
  evidence_sha256:string; territory:string; attribution_required:number;
  attribution_text:string|null; payload:Record<string,unknown>;
};
export type KeyQuestionCatalog = {
  schemaVersion:"key-question-catalog/1"; generatedAt:string;
  sourceDatabase:string; sourceDatabaseDataVersion:number;
  questionCount:number; rightsGate:string; records:KeyQuestionRecord[];
};
export class KeyQuestionCatalogUnavailable extends Error {
  constructor(message="关键题题库尚未完成正式发布"){super(message);this.name="KeyQuestionCatalogUnavailable";}
}
let cache:{path:string;sha:string;mtime:number;size:number;catalog:KeyQuestionCatalog}|null=null;
function validText(x:unknown):x is string{return typeof x==="string"&&x.trim().length>0;}
function recordOk(x:unknown):x is KeyQuestionRecord{
  if(!x||typeof x!=="object")return false;
  const r=x as Record<string,unknown>;
  return ["revision_id","question_id","source_sha","payload_sha","paper_id","paper_title",
    "city","grade","question_no","rights_id","rights_basis","rights_holder","evidence_uri",
    "evidence_sha256","territory"].every(k=>validText(r[k])) &&
    r.payload!==null&&typeof r.payload==="object"&&!Array.isArray(r.payload)&&
    Array.isArray((r.payload as Record<string,unknown>).stem_blocks)&&
    ((r.payload as Record<string,unknown>).stem_blocks as unknown[]).length>0;
}
export function loadKeyQuestionCatalog():KeyQuestionCatalog{
  const configured=process.env.SOCTHINK_KEY_QUESTION_CATALOG_PATH?.trim();
  const expected=process.env.SOCTHINK_KEY_QUESTION_CATALOG_SHA256?.trim().toLowerCase();
  if(!configured||!expected||!/^[a-f0-9]{64}$/.test(expected))
    throw new KeyQuestionCatalogUnavailable("关键题题库尚未发布或完整性校验未配置");
  const filename=path.resolve(configured);
  let stat:fs.Stats;
  try{stat=fs.statSync(filename);}catch{throw new KeyQuestionCatalogUnavailable();}
  if(!stat.isFile()||stat.size<2||stat.size>100*1024*1024)
    throw new KeyQuestionCatalogUnavailable("关键题题库文件无效");
  if(cache&&cache.path===filename&&cache.sha===expected&&cache.mtime===stat.mtimeMs&&cache.size===stat.size)
    return cache.catalog;
  const bytes=fs.readFileSync(filename);
  const actual=crypto.createHash("sha256").update(bytes).digest("hex");
  if(actual!==expected)throw new KeyQuestionCatalogUnavailable("关键题题库完整性校验失败");
  let parsed:unknown;
  try{parsed=JSON.parse(bytes.toString("utf8"));}catch{throw new KeyQuestionCatalogUnavailable("关键题题库格式无效");}
  if(!parsed||typeof parsed!=="object")throw new KeyQuestionCatalogUnavailable();
  const c=parsed as Record<string,unknown>;
  if(c.schemaVersion!=="key-question-catalog/1"||!Array.isArray(c.records)||
     c.questionCount!==c.records.length||!c.records.every(recordOk))
    throw new KeyQuestionCatalogUnavailable("关键题题库版本或记录结构不匹配");
  const ids=new Set<string>();
  for(const r of c.records as KeyQuestionRecord[]){
    if(ids.has(r.question_id))throw new KeyQuestionCatalogUnavailable("题库中存在重复题目修订");
    ids.add(r.question_id);
  }
  const catalog=c as unknown as KeyQuestionCatalog;
  cache={path:filename,sha:expected,mtime:stat.mtimeMs,size:stat.size,catalog};
  return catalog;
}
export function publicQuestionPayload(payload:Record<string,unknown>):Record<string,unknown>{
  const redact=(value:unknown):unknown=>{
    if(Array.isArray(value))return value.map(redact);
    if(!value||typeof value!=="object")return value;
    const out:Record<string,unknown>={};
    for(const [key,item] of Object.entries(value as Record<string,unknown>)){
      if(/answer|solution|explanation|scoring|rubric|marking|correct/i.test(key))continue;
      out[key]=redact(item);
    }
    return out;
  };
  return redact(payload) as Record<string,unknown>;
}
export function keyQuestionFacets(records:KeyQuestionRecord[]){
  const values=(field:"city"|"grade"|"school_year"|"school"|"exam_type"|"question_no"|"topic")=>
    [...new Set(records.map(r=>r[field]).filter((v):v is string=>typeof v==="string"&&!!v.trim()))].sort();
  return {cities:values("city"),grades:values("grade"),schoolYears:values("school_year"),
    schools:values("school"),examTypes:values("exam_type"),questionNumbers:values("question_no"),
    topics:values("topic"),questionCount:records.length};
}
