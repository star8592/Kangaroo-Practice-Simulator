import assert from "node:assert/strict";
import {isExamBundleStudentReady} from "../src/lib/question-bank";
import type {ExamBundle} from "../src/lib/types";
const question={id:"rights-fixture",year:2026,level:"G9",grades:"9",language:"zh/en",
 questionNo:1,points:1,concept:"algebra",stem:"求值",stemEn:"Evaluate",choices:[],answer:"1",
 solution:"1",sourceFile:"fixture.pdf",verified:true,examReady:true};
function bundle(sourceRegistryId?:string):ExamBundle{return {profile:{id:"rights-fixture",name:"fixture",grades:"9",
 durationSeconds:600,questionCount:1,initialScore:0,maxScore:1,wrongPenaltyMode:"fixed",wrongPenaltyValue:0,
 studentReady:true,sourceRegistryId},questions:[question]};}
assert.equal(isExamBundleStudentReady(bundle()),false,"missing source registry must fail closed");
assert.equal(isExamBundleStudentReady(bundle("unknown-unregistered-source")),false,"unknown source must fail closed");
assert.equal(isExamBundleStudentReady(bundle("maa-historical-archive")),false,"registry denial must be honored");
assert.equal(isExamBundleStudentReady(bundle("maa-official-samples")),true,"explicitly display-approved sample source remains available");
console.log("QUESTION_BANK_RIGHTS_FAIL_CLOSED_PASS missing=blocked unknown=blocked restricted=blocked approved=allowed");
