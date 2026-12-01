import crypto from 'node:crypto';
import path from 'node:path';
import {mkdir,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {ClassroomFailure} from './classroom-web-core';
export function validReadAloudTarget(text:string):boolean{
 const t=text.trim();return t.length>=2&&t.length<=350&&/[A-Za-z]{2}/.test(t)&&t.split(/\s+/).length<=75&&/^[A-Za-z0-9 ,.!?'"\-:;()’“”—–]+$/u.test(t)&&(t.split(/\s+/).length>=2||/[.!?]$/.test(t))&&!/^(?:new sentences?|sentence patterns?|key sentences?|learning objectives?)\s*[:;]?$/i.test(t);
}
const root=()=>process.env.SOCTHINK_CLASSROOM_REFERENCE_DIR?.trim()||'/var/lib/socthink/accent-classroom/reference-v1';
const digest=(t:string)=>crypto.createHash('sha256').update(t).digest('hex');
const file=(t:string)=>path.join(root(),crypto.createHash('sha256').update('kokoro-af_heart-v1\0'+t.trim(),'utf8').digest('hex')+'.mp3');
function isMP3(data:Buffer){return data.length>=3000&&data.length<=1048576&&(data.subarray(0,3).toString()==='ID3'||(data[0]===255&&(data[1]&224)===224));}
export function validWordReferenceTarget(text:string):boolean{return text.length<=60&&/^(?:(?:Mr|Mrs|Ms)\. )?[A-Za-z]+(?:['-][A-Za-z]+)*(?: [A-Za-z]+(?:['-][A-Za-z]+)*){0,3}$/.test(text);}
export async function readClassroomReference(text:string,kind:'sentence'|'word'='sentence'){
 if(!(kind==='word'?validWordReferenceTarget(text):validReadAloudTarget(text)))throw new ClassroomFailure(400,'此作业内容不是有效英文朗读句，请联系老师重新布置');
 const data=await readFile(file(text)).catch(()=>null);return data&&isMP3(data)?data:null;
}
/** Caller must verify teacher and assignment scope before invoking. No public text-to-speech API. */
export async function prepareClassroomReferences(texts:string[],kind:'sentence'|'word'='sentence'){
 if(!texts.length||texts.length>30||!texts.every(kind==='word'?validWordReferenceTarget:validReadAloudTarget))throw new ClassroomFailure(400,'请只布置完整英文句子，不要选择标题或中文说明');
 const unique=[...new Set(texts)];const missing:string[]=[];
 for(const t of unique)if(!await readClassroomReference(t,kind))missing.push(t);
 if(!missing.length)return;
 await mkdir(root(),{recursive:true,mode:0o700});
 for(let offset=0;offset<missing.length;offset+=5){
  const batch=missing.slice(offset,offset+5);// Explicit word path on the loopback worker, with the exact target unchanged.
  const spoken=batch;let response:Response;
  try{response=await fetch('http://127.0.0.1:18101/'+(kind==='word'?'word-reference-batch':'reference-batch'),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(spoken),cache:'no-store',signal:AbortSignal.timeout(115000)});}catch{throw new ClassroomFailure(503,'示范音频生成服务暂不可用，请稍后重新发布作业');}
  if(!response.ok)throw new ClassroomFailure(503,'示范音频尚未准备好，请稍后重新发布作业');
  const result=await response.json() as {voice:string;clips:{digest:string;mp3:string}[]};
  if(result.voice!=='kokoro-af-heart'||!Array.isArray(result.clips)||result.clips.length!==batch.length)throw new ClassroomFailure(502,'示范音频返回异常');
  for(let i=0;i<batch.length;i++){
   const clip=result.clips[i];if(clip.digest!==digest(spoken[i])||typeof clip.mp3!=='string'||clip.mp3.length>1400000)throw new ClassroomFailure(502,'示范音频匹配失败');
   const data=Buffer.from(clip.mp3,'base64');if(!isMP3(data))throw new ClassroomFailure(502,'示范音频文件无效');
   const dest=file(batch[i]),tmp=dest+'.'+crypto.randomUUID()+'.tmp';
   try{await writeFile(tmp,data,{flag:'wx',mode:0o600});await rename(tmp,dest);}finally{await unlink(tmp).catch(()=>undefined);}
  }
 }
}
