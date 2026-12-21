import {NextRequest,NextResponse} from "next/server";
import {hasFullExamAccess} from "@/lib/exam-access";
import {userFromRequest} from "@/lib/auth";
import {keyQuestionMembershipOwner} from "@/lib/key-question-access";
import {loadKeyQuestionCatalog,KeyQuestionCatalogUnavailable,publicQuestionPayload} from "@/lib/key-question-catalog";

export const dynamic="force-dynamic";
export const revalidate=0;
const allowedModes=new Set(["original_paper","question_number","topic","cross_year","custom"]);
export async function POST(request:NextRequest){
  const user=userFromRequest(request);
  if(!hasFullExamAccess(user))return NextResponse.json({error:"请先登录考生账号",code:"AUTH_REQUIRED"},{status:401});
  const access=await keyQuestionMembershipOwner(request,user);
  if(!access.billingAvailable)return NextResponse.json({error:"关键题会员账本暂时不可用",code:"KEY_QUESTION_BILLING_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"private, no-store"}});
  if(!access.ownerId)return NextResponse.json({error:"关键题月度会员有效期内可组卷",code:"KEY_QUESTION_MEMBERSHIP_REQUIRED"},{status:402,headers:{"Cache-Control":"private, no-store"}});
  let body:Record<string,unknown>;
  try{body=await request.json();}catch{return NextResponse.json({error:"组卷条件格式无效"},{status:400});}
  const mode=String(body.mode||"custom");
  const count=Number(body.questionCount||20);
  const duration=Number(body.durationMinutes||60);
  if(!allowedModes.has(mode)||!Number.isInteger(count)||count<1||count>60||
     !Number.isInteger(duration)||duration<5||duration>180)
    return NextResponse.json({error:"组卷模式、题量或时长超出允许范围"},{status:400});
  const filters=["city","grade","schoolYear","school","examType","questionNo","topic"] as const;
  const selected=Object.fromEntries(filters.map(k=>[k,typeof body[k]==="string"?String(body[k]).trim().slice(0,100):""])) as Record<typeof filters[number],string>;
  try{
    const catalog=loadKeyQuestionCatalog();
    let candidates=catalog.records.filter(r=>
      (!selected.city||r.city===selected.city)&&(!selected.grade||r.grade===selected.grade)&&
      (!selected.schoolYear||r.school_year===selected.schoolYear)&&(!selected.school||r.school===selected.school)&&
      (!selected.examType||r.exam_type===selected.examType)&&(!selected.questionNo||r.question_no===selected.questionNo)&&
      (!selected.topic||r.topic===selected.topic));
    if(mode==="original_paper"){
      const paperId=typeof body.paperId==="string"?body.paperId:"";
      if(!paperId)return NextResponse.json({error:"原卷考试必须指定paperId"},{status:400});
      candidates=candidates.filter(r=>r.paper_id===paperId);
    }
    if(mode==="question_number"&&!selected.questionNo)
      return NextResponse.json({error:"题号专项必须指定原始题号"},{status:400});
    if(mode==="topic"&&!selected.topic)
      return NextResponse.json({error:"知识专题必须指定已审核专题"},{status:400});
    if(mode==="cross_year"){
      if(selected.schoolYear)return NextResponse.json({error:"跨年度组合不能限定为单一学年"},{status:400});
      const years=[...new Set(candidates.map(r=>r.school_year).filter((x):x is string=>!!x))].sort();
      if(years.length<2)return NextResponse.json({error:"当前筛选条件下不足两个学年，无法组成跨年度试卷",
        code:"CROSS_YEAR_COVERAGE_INSUFFICIENT",availableSchoolYears:years},{status:409});
      const groups=years.map(year=>candidates.filter(r=>r.school_year===year).sort((a,b)=>
        a.city.localeCompare(b.city)||a.question_no.localeCompare(b.question_no,undefined,{numeric:true})||
        a.question_id.localeCompare(b.question_id)));
      const balanced:typeof candidates=[];
      for(let i=0;groups.some(g=>i<g.length);i++)for(const group of groups)if(group[i])balanced.push(group[i]);
      candidates=balanced;
    }else{
      candidates=[...candidates].sort((a,b)=>
        (a.school_year||"").localeCompare(b.school_year||"")||
        a.city.localeCompare(b.city)||a.question_no.localeCompare(b.question_no,undefined,{numeric:true})||
        a.question_id.localeCompare(b.question_id));
    }
    if(mode==="original_paper")candidates.sort((a,b)=>a.question_no.localeCompare(b.question_no,undefined,{numeric:true}));
    const chosen=candidates.slice(0,count);
    return NextResponse.json({
      previewOnly:true,createsExam:false,consumesCredits:false,
      mode,requestedQuestionCount:count,availableQuestionCount:candidates.length,
      selectedQuestionCount:chosen.length,durationMinutes:duration,
      complete:chosen.length===count,
      shortage:Math.max(0,count-chosen.length),
      catalogRevision:catalog.generatedAt,
      filters:selected,
      questions:chosen.map(r=>({questionId:r.question_id,revisionId:r.revision_id,
        paperId:r.paper_id,paperTitle:r.paper_title,school:r.school,city:r.city,
        schoolYear:r.school_year,questionNo:r.question_no,topic:r.topic,
        payload:publicQuestionPayload(r.payload)})),
    },{headers:{"Cache-Control":"private, no-store"}});
  }catch(error){
    if(error instanceof KeyQuestionCatalogUnavailable)
      return NextResponse.json({error:error.message,code:"KEY_QUESTION_CATALOG_NOT_READY"},{status:503,headers:{"Cache-Control":"private, no-store"}});
    return NextResponse.json({error:"组卷预览暂时不可用",code:"KEY_QUESTION_CATALOG_ERROR"},{status:503,headers:{"Cache-Control":"private, no-store"}});
  }
}
