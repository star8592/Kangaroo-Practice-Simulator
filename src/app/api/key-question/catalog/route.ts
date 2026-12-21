import {NextRequest,NextResponse} from "next/server";
import {hasFullExamAccess} from "@/lib/exam-access";
import {userFromRequest} from "@/lib/auth";
import {keyQuestionMembershipOwner} from "@/lib/key-question-access";
import {keyQuestionFacets,loadKeyQuestionCatalog,KeyQuestionCatalogUnavailable,publicQuestionPayload} from "@/lib/key-question-catalog";

export const dynamic="force-dynamic";
export const revalidate=0;
export async function GET(request:NextRequest){
  const user=userFromRequest(request);
  if(!hasFullExamAccess(user))return NextResponse.json({error:"请先登录考生账号",code:"AUTH_REQUIRED"},{status:401});
  const access=await keyQuestionMembershipOwner(request,user);
  if(!access.billingAvailable)return NextResponse.json({error:"关键题会员账本暂时不可用",code:"KEY_QUESTION_BILLING_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"private, no-store"}});
  if(!access.ownerId)return NextResponse.json({error:"关键题月度会员有效期内可使用题库",code:"KEY_QUESTION_MEMBERSHIP_REQUIRED"},{status:402,headers:{"Cache-Control":"private, no-store"}});
  try{
    const catalog=loadKeyQuestionCatalog();
    const p=request.nextUrl.searchParams;
    const filters={city:p.get("city")||"",grade:p.get("grade")||"",schoolYear:p.get("schoolYear")||"",
      school:p.get("school")||"",examType:p.get("examType")||"",questionNo:p.get("questionNo")||"",topic:p.get("topic")||""};
    const records=catalog.records.filter(r=>
      (!filters.city||r.city===filters.city)&&(!filters.grade||r.grade===filters.grade)&&
      (!filters.schoolYear||r.school_year===filters.schoolYear)&&(!filters.school||r.school===filters.school)&&
      (!filters.examType||r.exam_type===filters.examType)&&(!filters.questionNo||r.question_no===filters.questionNo)&&
      (!filters.topic||r.topic===filters.topic));
    const limit=Math.min(100,Math.max(1,Number(p.get("limit")||50)||50));
    const offset=Math.min(10000,Math.max(0,Number(p.get("offset")||0)||0));
    const questions=records.slice(offset,offset+limit).map(r=>({
      questionId:r.question_id,revisionId:r.revision_id,paperId:r.paper_id,
      paperTitle:r.paper_title,school:r.school,city:r.city,grade:r.grade,
      schoolYear:r.school_year,examType:r.exam_type,examDate:r.exam_date,
      questionNo:r.question_no,topic:r.topic,questionType:r.question_type,
      attributionRequired:!!r.attribution_required,attributionText:r.attribution_text,
      payload:publicQuestionPayload(r.payload),
    }));
    return NextResponse.json({catalogRevision:catalog.generatedAt,total:records.length,
      facets:keyQuestionFacets(catalog.records),filters,pagination:{limit,offset},
      questions},{headers:{"Cache-Control":"private, no-store"}});
  }catch(error){
    if(error instanceof KeyQuestionCatalogUnavailable)
      return NextResponse.json({error:error.message,code:"KEY_QUESTION_CATALOG_NOT_READY"},{status:503,headers:{"Cache-Control":"private, no-store"}});
    return NextResponse.json({error:"关键题题库暂时不可用",code:"KEY_QUESTION_CATALOG_ERROR"},{status:503,headers:{"Cache-Control":"private, no-store"}});
  }
}
