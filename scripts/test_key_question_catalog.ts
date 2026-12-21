import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {loadKeyQuestionCatalog,KeyQuestionCatalogUnavailable,publicQuestionPayload,keyQuestionFacets} from "../src/lib/key-question-catalog";
import {NextRequest} from "next/server";
import {GET as catalogGet} from "../src/app/api/key-question/catalog/route";
import {POST as previewPost} from "../src/app/api/key-question/blueprints/preview/route";

const dir=fs.mkdtempSync(path.join(os.tmpdir(),"key-question-catalog-"));
const file=path.join(dir,"catalog.json");
const record={
 revision_id:"rev-1",question_id:"q-1",source_sha:"a".repeat(64),payload_sha:"b".repeat(64),
 paper_id:"paper-1",paper_title:"武汉测试卷",school:"测试学校",city:"武汉",grade:"初中九年级",
 school_year:"2025-2026",exam_type:"期中",exam_date:null,question_no:"T9",topic:"函数",
 question_type:"解答题",rights_id:"rights-1",rights_basis:"written_permission",
 rights_holder:"测试权利人",evidence_uri:"https://example.invalid/license",
 evidence_sha256:"c".repeat(64),territory:"CN",attribution_required:1,
 attribution_text:"来源：测试",payload:{stem_blocks:[{kind:"text",text:"求函数值"}],
 options:[],figures:[],answer:"secret-answer",solution:"secret-solution"}
};
const manifest={schemaVersion:"key-question-catalog/1",generatedAt:"2026-12-21T00:00:00Z",
 sourceDatabase:"fixture.sqlite",sourceDatabaseSchemaVersion:1,sourceDatabaseUserVersion:0,
 questionCount:1,rightsGate:"active-explicit-commercial-display-and-redistribution",records:[record]};
const bytes=Buffer.from(JSON.stringify(manifest));
fs.writeFileSync(file,bytes);
process.env.SOCTHINK_KEY_QUESTION_CATALOG_PATH=file;
process.env.SOCTHINK_KEY_QUESTION_CATALOG_SHA256=crypto.createHash("sha256").update(bytes).digest("hex");
const loaded=loadKeyQuestionCatalog();
assert.equal(loaded.questionCount,1);
assert.deepEqual(keyQuestionFacets(loaded.records).questionNumbers,["T9"]);
const publicPayload=publicQuestionPayload(record.payload);
assert.equal("answer" in publicPayload,false);
assert.equal("solution" in publicPayload,false);
assert.equal((publicPayload.stem_blocks as unknown[]).length,1);
process.env.SOCTHINK_KEY_QUESTION_CATALOG_SHA256="0".repeat(64);
assert.throws(()=>loadKeyQuestionCatalog(),KeyQuestionCatalogUnavailable);
delete process.env.SOCTHINK_KEY_QUESTION_CATALOG_PATH;
delete process.env.SOCTHINK_KEY_QUESTION_CATALOG_SHA256;
const duplicate={...manifest,records:[record,record],questionCount:2};
const duplicateBytes=Buffer.from(JSON.stringify(duplicate));
fs.writeFileSync(file,duplicateBytes);
process.env.SOCTHINK_KEY_QUESTION_CATALOG_PATH=file;
process.env.SOCTHINK_KEY_QUESTION_CATALOG_SHA256=crypto.createHash("sha256").update(duplicateBytes).digest("hex");
assert.throws(()=>loadKeyQuestionCatalog(),KeyQuestionCatalogUnavailable);
delete process.env.SOCTHINK_KEY_QUESTION_CATALOG_PATH;
delete process.env.SOCTHINK_KEY_QUESTION_CATALOG_SHA256;
fs.rmSync(dir,{recursive:true,force:true});

async function testRoutes(){
 const unauthCatalog=await catalogGet(new NextRequest("https://example.invalid/api/key-question/catalog"));
 assert.equal(unauthCatalog.status,401);
 const unauthPreview=await previewPost(new NextRequest("https://example.invalid/api/key-question/blueprints/preview",{
  method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({mode:"custom",questionCount:10})
 }));
 assert.equal(unauthPreview.status,401);
 console.log("KEY_QUESTION_CATALOG_API_PASS hash_verified=true duplicate_revisions_blocked=true answer_redaction=true unauthenticated_access=401");
}
void testRoutes();
