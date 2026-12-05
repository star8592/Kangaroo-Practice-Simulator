import path from "node:path";
import {readFile,access} from "node:fs/promises";
import type {NextRequest} from "next/server";
import type {PoolClient} from "pg";
import {companionCandidates,companionPreviewResponse} from "@/lib/classroom-book-companion";
import {
 type Actor,ClassroomFailure,id,teacher,tx,jsonBody
} from "@/lib/classroom-web-core";

const BOOK_ID="kids-box-student-1";
const SOURCE_SHA="67e8ae9405469552379e29e18a1b2058865f12beb99907b3a2d88c5da50ac31d";
const ROOT=()=>path.join(
 process.env.SOCTHINK_TEACHER_BOOKS_DIR?.trim()||"/var/lib/socthink/teacher-books",BOOK_ID
);
type BookSection={id:string;title:string;unit_number:number|null;
 start_pdf_page:number;end_pdf_page:number;page_count:number;pages:number[];
 printed_start_page:number|null;ocr_review_status:string;audio_source_status:string};
type BookManifest={id:string;title:string;source_sha256:string;source_pdf_pages:number;
 source_type:string;sections:BookSection[]};
async function manifest():Promise<BookManifest>{
 try{
  const data=JSON.parse(await readFile(path.join(ROOT(),"metadata/book_manifest.json"),"utf8")) as BookManifest;
  if(data.id!==BOOK_ID||data.source_sha256!==SOURCE_SHA||
    data.source_pdf_pages!==94||data.sections.length!==18)
   throw new Error("Book manifest checksum and page coverage mismatch");
  return data;
 }catch{throw new ClassroomFailure(503,"教材库正在初始化，请稍后再试")}
}
const safeSection=(x:string)=>/^(?:unit-\d{2}|review-\d{2}|front|word-list|back)$/.test(x);
type TeacherSourceNote={
 printed_page:number;
 lesson_activity:string[];
 candidate_text:string;
 practice_words:string[];
 read_questions:string[];
 templates:string[];
 phonics:string[];
 requires_official_audio:boolean;
 note:string;
};
/** Scanned source hints stay outside public assets and are teacher-only.
 * The manifest is authoritative for both units and the four explicitly
 * approved supplementary sections. Front matter/back cover remain source
 * images without falsely promoted OCR notes.
 */
async function reviewedSourceNote(book:BookManifest,p:number):Promise<
 (TeacherSourceNote&{unit_number:number|null;section_id?:string})|null>{
 const section=book.sections.find(s=>p>=s.start_pdf_page&&p<=s.end_pdf_page);
 if(!section)return null;
 const unit=section.unit_number;
 const supplementary=unit===null;
 const allowedSupplementary=["review-01","review-02","review-03","word-list"];
 if(supplementary&&!allowedSupplementary.includes(section.id))return null;
 if(!supplementary&&(!Number.isInteger(unit)||unit<1||unit>12))return null;
 const basename=supplementary
   ?"supplementary_source_notes.json"
   :"unit"+String(unit)+"_source_notes.json";
 const expectedSchema=supplementary
   ?"kidsbox1-supplementary-source-observed-v1"
   :"kidsbox1-unit"+unit+"-source-observed-v1";
 try{
  const data=JSON.parse(await readFile(path.join(ROOT(),"metadata",basename),"utf8")) as
   {schema:string;book_id:string;source_sha256:string;
    publish_status:string;pages:Record<string,TeacherSourceNote&{section_id?:string}>};
  if(data.schema!==expectedSchema||
     data.book_id!==BOOK_ID||data.source_sha256!==SOURCE_SHA||
     data.publish_status!=="teacher_review_required")return null;
  const note=data.pages[String(p)];
  if(!note||note.printed_page!==p-7||
     typeof note.candidate_text!=="string"||note.candidate_text.length>1800||
     !Array.isArray(note.practice_words)||!Array.isArray(note.read_questions)||
     !Array.isArray(note.lesson_activity)||!Array.isArray(note.templates)||
     !Array.isArray(note.phonics)||typeof note.note!=="string"||
     note.requires_official_audio!==true)return null;
  // Review listening activities, paper crafts and glossary pages contain no
  // verified audio/scoring transcript. Never promote them to exercise text.
  if(supplementary&&(note.section_id!==section.id||
     note.candidate_text!==""||note.practice_words.length!==0||
     note.read_questions.length!==0||note.templates.length!==0))return null;
  return {...note,unit_number:unit,...(supplementary?{section_id:section.id}:{})};
 }catch{return null;}
}
async function pageDraft(db:PoolClient,tenant:string,cl:string,p:number,book:BookManifest){
 const reviewed=await db.query([
  "SELECT reviewed_text,version,reviewed_at",
  "FROM accent.teacher_book_page_reviews",
  "WHERE tenant_id=$1 AND class_id=$2 AND book_id=$3 AND pdf_page=$4"
 ].join(" "),[tenant,cl,BOOK_ID,p]);
 const saved=reviewed.rows[0];
 const source_note=await reviewedSourceNote(book,p);
 const companion_media=(await companionCandidates(ROOT(),BOOK_ID,SOURCE_SHA,p)).map(({asset})=>({id:asset.media_id,kind:asset.kind,activity_number:asset.activity_number,duration_seconds:asset.duration_seconds,verification:asset.verification}));
 try{
  const data=JSON.parse(await readFile(
   path.join(ROOT(),"ocr","page-"+String(p).padStart(3,"0")+".json"),"utf8")) as
   {text_draft:string;confidence:number;source_sha256:string};
  if(data.source_sha256!==SOURCE_SHA)throw new Error("Revision mismatch");
  return {pdf_page:p,confidence:data.confidence,
   text_draft:saved?.reviewed_text??data.text_draft,
   review_status:saved?"teacher_verified":"unverified_ocr_draft",
   reviewed_version:saved?.version??0,reviewed_at:saved?.reviewed_at??null,
   source_note,companion_media,companion_preview_enabled:process.env.SOCTHINK_KIDSBOX_TEACHER_MEDIA_PREVIEW==="1",student_scoring_ready:false};
 }catch{
  return {pdf_page:p,confidence:null,text_draft:saved?.reviewed_text??"",
   review_status:saved?"teacher_verified":"not_available",
   reviewed_version:saved?.version??0,reviewed_at:saved?.reviewed_at??null,
   source_note,companion_media,companion_preview_enabled:process.env.SOCTHINK_KIDSBOX_TEACHER_MEDIA_PREVIEW==="1",student_scoring_ready:false};
 }
}
function privateMedia(data:Buffer,type:string,name?:string):Response{
 return new Response(new Uint8Array(data),{headers:{
  "Content-Type":type,"Cache-Control":"private, no-store",
  "X-Content-Type-Options":"nosniff",
  "Content-Length":String(data.byteLength),
  ...(name?{"Content-Disposition":'inline; filename="'+name+'"'}:{})
 }});
}
/** The exact user-supplied book is teacher-only, never under Next public assets.
 * Students get only teacher-approved words/sentences through ordinary homework.
 */
export async function teacherBookHandler(req:NextRequest,p:string[],a:Actor):
 Promise<unknown|Response|undefined>{
 if(p[0]!=="tenants"||p[2]!=="classes"||p[4]!=="books"||p.length<5)
  return undefined;
 const savingReview=req.method==="POST"&&p.length===9&&p[6]==="pages"&&p[8]==="review";
 if(req.method!=="GET"&&!savingReview)
  throw new ClassroomFailure(405,"教材库此操作暂不支持");
 const tenant=id(p[1]),cl=id(p[3]);
 return tx({tenant,account:a.accountId},async db=>{
  await teacher(db,a,tenant,cl);
  if(p.length===6&&p[5]==="digital"&&req.method==="GET"){
   const [books,units,items]=await Promise.all([
    db.query("SELECT id,title,edition,level,source_pages,status FROM accent.digital_textbooks ORDER BY title,id"),
    db.query("SELECT book_id,unit_number,title,source_start,source_end FROM accent.digital_textbook_units ORDER BY book_id,unit_number"),
    db.query("SELECT book_id,unit_number,item_key,source_page,payload,provenance,review_status FROM accent.digital_textbook_items WHERE kind='vocabulary' ORDER BY book_id,unit_number,source_page,item_key"),
   ]);
   const itemGroups=new Map<string,typeof items.rows>();
   for(const item of items.rows){
    const key=String(item.book_id)+":"+String(item.unit_number);
    const group=itemGroups.get(key)||[];group.push(item);itemGroups.set(key,group);
   }
   const unitGroups=new Map<string,Array<Record<string,unknown>>>();
   for(const unit of units.rows){
    const key=String(unit.book_id),unitKey=key+":"+String(unit.unit_number);
    const vocabulary=(itemGroups.get(unitKey)||[]).map(item=>({
     id:String(item.item_key),text:String(item.payload?.text||""),
     source_page:Number(item.source_page),provenance:String(item.provenance),
     review_status:String(item.review_status),
    }));
    const group=unitGroups.get(key)||[];
    group.push({...unit,vocabulary,vocabulary_count:vocabulary.length});
    unitGroups.set(key,group);
   }
   return {books:books.rows.map(book=>{
    const bookUnits=unitGroups.get(String(book.id))||[];
    return {...book,unit_count:bookUnits.length,
     vocabulary_count:bookUnits.reduce((sum,unit)=>sum+Number(unit.vocabulary_count||0),0),
     content_status:book.status==="published"?"published":book.status==="verified"?"verified":"draft",
     units:bookUnits};
   })};
  }
  const book=await manifest();
  const overview={id:BOOK_ID,title:book.title,total_pdf_pages:book.source_pdf_pages,
    source_type:"scanned_pdf",unit_count:12,section_count:18,
    audio_available:false,private_teacher_only:true,
    ocr_drafts_require_manual_review:true};
  if(p.length===5)return {books:[overview]};
  if(p[5]!==BOOK_ID)throw new ClassroomFailure(404,"教材不存在");
  if(p.length===6){
   const sections=await Promise.all(book.sections.map(async x=>{
    const pdfPath=path.join(ROOT(),"sections",x.id+".pdf");
    const sectionPdfReady=await access(pdfPath).then(()=>true).catch(()=>false);
    return {
     id:x.id,title:x.title,unit_number:x.unit_number,
     start_pdf_page:x.start_pdf_page,end_pdf_page:x.end_pdf_page,
     printed_start_page:x.printed_start_page,
     page_count:x.page_count,pages:x.pages,
     section_pdf_ready:sectionPdfReady,
     ocr_review_status:"not_reviewed",audio_source_status:"not_supplied"
    };
   }));
   return {...overview,sections};
  }
  if(p[6]==="pages"&&(p.length===8||p.length===9)){
   const page=Number(p[7]);
   if(!Number.isInteger(page)||page<1||page>94||String(page)!==p[7])
    throw new ClassroomFailure(404,"页码不存在");
   if(p.length===9&&/^[a-f0-9]{64}$/.test(p[8])&&req.method==="GET"){
    // Teacher permission checked above; no student route or public static path.
    // Until rights are confirmed, staged resources are listed but not streamed.
    if(process.env.SOCTHINK_KIDSBOX_TEACHER_MEDIA_PREVIEW!=="1")throw new ClassroomFailure(403,"教材媒体尚未启用");
    const candidate=(await companionCandidates(ROOT(),BOOK_ID,SOURCE_SHA,page)).find(c=>c.asset.media_id===p[8]);
    if(!candidate)throw new ClassroomFailure(404,"教材媒体不存在");
    return companionPreviewResponse(req,candidate);
   }
   if(p.length===9&&p[8]==="ocr"&&req.method==="GET")
    return pageDraft(db,tenant,cl,page,book);
   if(p.length===9&&p[8]==="review"&&req.method==="POST"){
    const body=await jsonBody(req,16000);
    const reviewedText=typeof body.text==="string"?body.text.trim():"";
    const prior=body.expected_version;
    if(body.confirmed_original!==true||!reviewedText||reviewedText.length>12000||
       !Number.isInteger(prior)||Number(prior)<0||Number(prior)>2147483646)
     throw new ClassroomFailure(400,"请先对照原书完成核对，再保存本页英文内容");
    const previous=await db.query([
     "SELECT version FROM accent.teacher_book_page_reviews",
     "WHERE tenant_id=$1 AND class_id=$2 AND book_id=$3 AND pdf_page=$4 FOR UPDATE"
    ].join(" "),[tenant,cl,BOOK_ID,page]);
    const actual=previous.rows[0]?.version??0;
    if(actual!==prior)
     throw new ClassroomFailure(409,"本页已在其他窗口更新，请刷新后再次核对");
    if(actual===0){
     const inserted=await db.query([
      "INSERT INTO accent.teacher_book_page_reviews",
      "(tenant_id,class_id,book_id,pdf_page,reviewer_account_id,reviewed_text,version)",
      "VALUES($1,$2,$3,$4,$5,$6,1) ON CONFLICT DO NOTHING RETURNING version"
     ].join(" "),[tenant,cl,BOOK_ID,page,a.accountId,reviewedText]);
     if(!inserted.rows.length)throw new ClassroomFailure(409,"本页刚被他人保存，请刷新重试");
     return {saved:true,pdf_page:page,reviewed_version:1,review_status:"teacher_verified"};
    }
    await db.query([
     "UPDATE accent.teacher_book_page_reviews",
     "SET reviewed_text=$5,reviewer_account_id=$6,version=version+1,reviewed_at=now()",
     "WHERE tenant_id=$1 AND class_id=$2 AND book_id=$3 AND pdf_page=$4"
    ].join(" "),[tenant,cl,BOOK_ID,page,reviewedText,a.accountId]);
    return {saved:true,pdf_page:page,reviewed_version:actual+1,review_status:"teacher_verified"};
   }
   if(p.length!==8||req.method!=="GET")throw new ClassroomFailure(404,"教材接口不存在");
   const key="raw-"+String(page-1).padStart(3,"0")+".jpg";
   const original=await readFile(path.join(ROOT(),"images",key)).catch(()=>null);
   if(original)return privateMedia(original,"image/jpeg");
   const webp="view-"+String(page-1).padStart(3,"0")+".webp";
   const optimized=await readFile(path.join(ROOT(),"optimized_images",webp)).catch(()=>null);
   if(!optimized)throw new ClassroomFailure(404,"教材页暂时不可用");
   return privateMedia(optimized,"image/webp");
  }
  if(p[6]==="sections"&&p.length===8&&safeSection(p[7])){
   const sec=book.sections.find(s=>s.id===p[7]);
   if(!sec)throw new ClassroomFailure(404,"教材单元不存在");
   const bytes=await readFile(path.join(ROOT(),"sections",sec.id+".pdf")).catch(()=>null);
   if(!bytes)throw new ClassroomFailure(404,"该教材单元尚未准备好");
   return privateMedia(bytes,"application/pdf",sec.id+".pdf");
  }
  throw new ClassroomFailure(404,"教材接口不存在");
 });
}
