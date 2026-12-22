import crypto from "node:crypto";
import {loadUsers} from "./auth";
import {atomicWriteJson,readJsonArrayStrict,userDataPath} from "./user-data-store";

type FamilyRecord={id:string;parentId:string;studentIds:string[];createdAt:number;classroomAccountIds?:Record<string,string>};
const FILE=userDataPath("families.json");
function load():FamilyRecord[]{return readJsonArrayStrict<FamilyRecord>(FILE)}
function save(rows:FamilyRecord[]){atomicWriteJson(FILE,rows)}
function familyForParent(parentId:string){return load().find(x=>x.parentId===parentId)||null}
export function addStudentToFamily(parentId:string,studentId:string){const rows=load();
 if(rows.some(x=>x.parentId!==parentId&&x.studentIds.includes(studentId)))throw new Error("该学生账号已属于其他家庭，请先联系原家庭解绑");
let f=rows.find(x=>x.parentId===parentId);if(!f){f={id:"fam_"+crypto.randomBytes(8).toString("hex"),parentId,studentIds:[],createdAt:Date.now()};rows.push(f)}if(!f.studentIds.includes(studentId))f.studentIds.push(studentId);save(rows);return f}
export function familyOwnsStudent(parentId:string,studentId:string){return !!familyForParent(parentId)?.studentIds.includes(studentId)}
export function publicFamilyStudents(parentId:string){const ids=new Set(familyForParent(parentId)?.studentIds||[]);return loadUsers().filter(x=>ids.has(x.id)&&x.role==="student"&&x.active).map(({pinHash,...u})=>{void pinHash;return u})}


/** Reuse an existing learner without changing its original grades or session ID.
 * A parent can bind only after the learner's own PIN is verified separately.
 */
export function linkVerifiedStudentToFamily(parentId:string,studentId:string){
 const u=loadUsers().find(x=>x.id===studentId&&x.role==="student"&&x.active);
 if(!u)throw new Error("学生账号不存在或已停用");
 if(familyOwnsStudent(parentId,studentId))return {studentId,alreadyLinked:true};
 addStudentToFamily(parentId,studentId);
 return {studentId,alreadyLinked:false};
}

/** Stable per-student classroom identity. For a family with exactly one child,
 * retain the legacy guardian-derived classroom ID so existing classroom
 * enrollments, attempts and recordings remain attached to that learner.
 * Once a family has multiple children, each new learner gets an isolated ID.
 */
export function classroomAccountIdForStudent(
 parentId:string,studentId:string,legacyAccountId:string,studentAccountId:string
){
 const rows=load(),family=rows.find(x=>x.parentId===parentId);
 if(!family||!family.studentIds.includes(studentId))throw new Error("该学生不属于当前家庭");
 const map=family.classroomAccountIds||{};
 const existing=map[studentId];
 if(existing)return existing;
 const assigned=Object.values(map);
 const accountId=family.studentIds.length===1&&assigned.length===0
  ?legacyAccountId:studentAccountId;
 if(assigned.includes(accountId))throw new Error("学生课堂身份已被其他孩子占用");
 family.classroomAccountIds={...map,[studentId]:accountId};
 save(rows);
 return accountId;
}
