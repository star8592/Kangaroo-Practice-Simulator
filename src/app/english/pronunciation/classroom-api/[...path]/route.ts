import {NextRequest,NextResponse} from "next/server";
import {ClassroomFailure,actor,admin,actorForClassroomRequest,resolveAdminTeacherPreviewTarget,tx,writeOrigin} from "@/lib/classroom-web-core";
import {teacherHandler,assignmentTeacherHandler} from "@/lib/classroom-web-teacher";
import {studentHandler} from "@/lib/classroom-web-student";
import {wordHomeworkHandler} from "@/lib/classroom-web-words";
import {teacherBookHandler} from "@/lib/classroom-web-books";
import {assessmentHandler} from "@/lib/classroom-web-assessment";

/** SOC THINK native classroom API. Runs in the already deployed Next.js Web
 * process on port 3000. It does not launch a second Rust/Node HTTP service.
 */
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
type Context={params:Promise<{path:string[]}>};
async function handle(req:NextRequest,context:Context):Promise<Response>{
  try{
    const {path}=await context.params;
    if(!Array.isArray(path)||path.length<1||path.length>9||
      path.some(p=>!p||p.length>160||!/^[-_a-zA-Z0-9]+$/.test(p)))
      throw new ClassroomFailure(404,"课堂接口不存在");
    if(path.length===1&&path[0]==="health"&&req.method==="GET"){
      return NextResponse.json(await tx({},async db=>{
        await db.query("SELECT 1");
        return {status:"ok",service:"socthink-web-classroom",
          auth:"socthink-unified-wechat",storage:"shared-postgresql-18",
          readiness:"postgres-select-1-v1",runtime:"existing-nextjs"};
      }),{headers});
    }
    if(req.method==="POST")writeOrigin(req);
    if(req.method!=="POST"&&req.method!=="GET")
      throw new ClassroomFailure(405,"不支持的请求方法");
    const user=actor(req);
    if(path.length===3&&path[0]==="admin"&&path[1]==="teacher-preview"&&path[2]==="start"&&req.method==="GET"){
      admin(user);
      const accountId=req.nextUrl.searchParams.get("account_id");
      if(!accountId)throw new ClassroomFailure(400,"请选择要查看的教师");
      const target=await resolveAdminTeacherPreviewTarget(user,accountId);
      await tx({tenant:target.tenantId,account:user.accountId,isAdmin:true},async db=>{
        await db.query([
          "INSERT INTO accent.audit_events",
          "(tenant_id,actor_id,action,resource_kind,resource_id,details)",
          "VALUES($1,$2,'admin_teacher_workspace_viewed','teacher_workspace',$3,",
          "jsonb_build_object('admin_account_id',$4::text,'admin_name',$5::text,'target_teacher_account_id',$6::text,'target_teacher_name',$7::text,'access_mode','read_only'))"
        ].join(" "),[target.tenantId,null,target.classId,user.accountId,user.name,target.actor.accountId,target.actor.name]);
      });
      return NextResponse.json({teacher_name:target.actor.name,class_name:target.className,has_class:Boolean(target.classId),read_only:true},{headers});
    }
    const requestActor=await actorForClassroomRequest(req,user);
    if(path.length===1&&path[0]==="me"&&req.method==="GET"){
      return NextResponse.json({
        account_id:requestActor.accountId,is_admin:requestActor.admin,
        admin_preview:requestActor.accountId!==user.accountId,
        student_id:requestActor.studentId||null,
        student_name:requestActor.studentId?requestActor.name:null,
        grade_label:requestActor.gradeLabel||null,
        identity_kind:requestActor.studentId?"family_student":"guardian"
      },{headers});
    }
    const result=await teacherHandler(req,path,requestActor) ??
      await assignmentTeacherHandler(req,path,requestActor) ??
      await studentHandler(req,path,requestActor) ??
      await assessmentHandler(req,path,requestActor) ??
      await wordHomeworkHandler(req,path,requestActor) ??
      await teacherBookHandler(req,path,requestActor);
    if(result===undefined)throw new ClassroomFailure(404,"课堂接口不存在");
    if(result instanceof Response)return result;
    return NextResponse.json(result,{headers});
  }catch(err){
    if(err instanceof ClassroomFailure)
      return NextResponse.json({error:err.message},{status:err.status,headers});
    // Do not leak SQL, DB credentials, student data, OAuth cookies or audio.
    console.error("classroom_web_request_failed",err instanceof Error?err.name:"unknown");
    return NextResponse.json({error:"课堂暂时不可用，请稍后重试"},{status:503,headers});
  }
}
export async function GET(req:NextRequest,ctx:Context){return handle(req,ctx)}
export async function POST(req:NextRequest,ctx:Context){return handle(req,ctx)}
