import type {Metadata} from "next";
import ClassicMathShell from "@/components/ClassicMathShell";
import {listTrainingExamProfiles} from "@/lib/training-question-bank";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"国际数学竞赛｜袋鼠数学·澳洲AMC·美国AMC｜SOC THINK",description:"SOC THINK国际数学竞赛模拟、竞赛训练卷和赛事资源。",alternates:{canonical:"/math/competitions"}};
export default function MathCompetitions(){return <ClassicMathShell exams={listTrainingExamProfiles()}/>;}
