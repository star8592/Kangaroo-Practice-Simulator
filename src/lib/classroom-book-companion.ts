import path from "node:path";
import {createReadStream} from "node:fs";
import {readFile,stat,readdir} from "node:fs/promises";
import {Readable} from "node:stream";

type Asset={media_id:string;filename:string;kind:"audio"|"story"|"song";bytes:number;duration_seconds:number;source_sha256:string;verification:string;activity_number?:number|null};
type Candidate={asset:Asset;file:string};
const hex=/^[a-f0-9]{64}$/;
const safeFile=/^[a-f0-9]{64}-[a-z0-9-]+\.(m4a|mp4)$/;
export async function companionCandidates(root:string,bookId:string,sourceSha:string,page:number):Promise<Candidate[]>{
 const base=path.join(root,"companion-staging");
 const dirs=await readdir(base,{withFileTypes:true}).catch(()=>[]);
 const found=new Map<string,Candidate>();
 for(const d of dirs.filter(d=>d.isDirectory()&&/^unit(?:[1-9]|1[0-2])-[a-f0-9]{16}$/.test(d.name)).sort((a,b)=>a.name.localeCompare(b.name))){
  try{
   const dir=path.join(base,d.name);
   const m=JSON.parse(await readFile(path.join(dir,"manifest.json"),"utf8"));
   if(m.schema!=="kidsbox-private-media-candidate-v1"||m.book_id!==bookId||m.source_sha256!==sourceSha||m.publish_status!=="private_staged_not_enabled")continue;
   for(const p of m.pages??[]){
    if(p.pdf_page!==page||p.printed_page!==page-7)continue;
    for(const a of p.assets??[]){
     if(!hex.test(a.media_id)||!safeFile.test(a.filename)||!hex.test(a.source_sha256)||!a.filename.startsWith(a.source_sha256+"-")||!["audio","story","song"].includes(a.kind)||!Number.isSafeInteger(a.bytes)||a.bytes<1||a.bytes>50_000_000||!Number.isFinite(a.duration_seconds)||a.duration_seconds<=0)continue;
     if((a.kind==="audio")!==a.filename.endsWith(".m4a"))continue;
     const file=path.join(dir,"media",a.filename);
     const st=await stat(file).catch(()=>null);
     if(!st?.isFile()||st.size!==a.bytes)continue;
     found.set(a.media_id,{asset:{media_id:a.media_id,filename:a.filename,kind:a.kind,bytes:a.bytes,duration_seconds:a.duration_seconds,source_sha256:a.source_sha256,verification:a.verification,activity_number:a.activity_number??null},file});
    }
   }
  }catch{continue}
 }
 return [...found.values()].sort((a,b)=>(a.asset.activity_number??99)-(b.asset.activity_number??99));
}
export function companionPreviewResponse(req:Request,c:Candidate):Response{
 const {asset,file}=c;
 const size=asset.bytes;
 const headers:Record<string,string>={"Content-Type":asset.kind==="audio"?"audio/mp4":"video/mp4","Accept-Ranges":"bytes","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
 const range=req.headers.get("range");
 let start=0,end=size-1;
 if(range){
  const m=/^bytes=(\d*)-(\d*)$/.exec(range);
  if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416,headers:{...headers,"Content-Range":`bytes */${size}`}});
  if(!m[1])start=Math.max(0,size-Number(m[2]));
  else {start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]));}
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>end||start>=size)return new Response(null,{status:416,headers:{...headers,"Content-Range":`bytes */${size}`}});
  headers["Content-Range"]=`bytes ${start}-${end}/${size}`;
 }
 headers["Content-Length"]=String(end-start+1);
 return new Response(Readable.toWeb(createReadStream(file,{start,end})) as ReadableStream<Uint8Array>,{status:range?206:200,headers});
}
