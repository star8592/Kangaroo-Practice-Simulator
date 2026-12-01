import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {companionCandidates,companionPreviewResponse} from "../src/lib/classroom-book-companion";
async function main(){
 const root=await mkdtemp(path.join(tmpdir(),"kb-companion-"));
 try{
  const dir=path.join(root,"companion-staging","unit1-1234567890abcdef");
  await mkdir(path.join(dir,"media"),{recursive:true});
  const hash="a".repeat(64),src="b".repeat(64),name=src+"-aac64.m4a",bytes=Buffer.from("0123456789");
  await writeFile(path.join(dir,"media",name),bytes);
  const good={media_id:hash,filename:name,kind:"audio",bytes:10,duration_seconds:2,source_sha256:src,verification:"header_match_teacher_review_required",activity_number:1};
  await writeFile(path.join(dir,"manifest.json"),JSON.stringify({schema:"kidsbox-private-media-candidate-v1",book_id:"book",source_sha256:src,publish_status:"private_staged_not_enabled",pages:[{pdf_page:9,printed_page:2,assets:[good,{...good,media_id:"c".repeat(64),filename:"../outside.m4a"},{...good,media_id:"d".repeat(64),bytes:11}]}]}));
  assert.equal((await companionCandidates(root,"book",src,8)).length,0);
  assert.equal((await companionCandidates(root,"other",src,9)).length,0);
  const c=await companionCandidates(root,"book",src,9);assert.equal(c.length,1);
  const full=companionPreviewResponse(new Request("http://localhost"),c[0]);assert.equal(full.status,200);assert.equal(await full.text(),"0123456789");
  const partial=companionPreviewResponse(new Request("http://localhost",{headers:{range:"bytes=2-5"}}),c[0]);assert.equal(partial.status,206);assert.equal(partial.headers.get("content-range"),"bytes 2-5/10");assert.equal(await partial.text(),"2345");
  const suffix=companionPreviewResponse(new Request("http://localhost",{headers:{range:"bytes=-3"}}),c[0]);assert.equal(await suffix.text(),"789");
  assert.equal(companionPreviewResponse(new Request("http://localhost",{headers:{range:"bytes=99-100"}}),c[0]).status,416);
  assert.equal(companionPreviewResponse(new Request("http://localhost",{headers:{range:"bytes=1-2,3-4"}}),c[0]).status,416);
  console.log("PASS: page isolation, book revision, path safety, size, full stream, ranges, invalid range");
 }finally{await rm(root,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
