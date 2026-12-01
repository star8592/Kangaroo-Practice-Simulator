import crypto from 'node:crypto';
import path from 'node:path';
import {readFile,stat} from 'node:fs/promises';
import {ClassroomFailure} from './classroom-web-core';
// Kept outside any static document root. Only the authenticated assignment
// route may call this reader after checking the exact assigned sentence.
export function classroomReferenceKey(sentence:string):string{
 return crypto.createHash('sha256').update('kokoro-af_heart-v1\0'+sentence.trim(),'utf8').digest('hex');
}
export async function readClassroomReference(sentence:string):Promise<Response>{
 const root=process.env.SOCTHINK_CLASSROOM_REFERENCE_DIR?.trim()||'/var/lib/socthink/accent-classroom/reference-v1';
 const file=path.join(root,classroomReferenceKey(sentence)+'.mp3');
 let bytes:Buffer;
 try{const info=await stat(file);if(!info.isFile()||info.size<1000||info.size>1048576)throw Error('invalid clip');bytes=await readFile(file);}
 catch{throw new ClassroomFailure(404,'示范音频正在准备，请稍后重试');}
 return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'audio/mpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
