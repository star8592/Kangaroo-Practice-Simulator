import type {Metadata} from "next";
import MathPracticeLanding from "@/app/math-practice/page";
export const metadata:Metadata={title:"数学计算课程与年级指南｜SOC THINK",description:"查看小学至高中各年级的数学计算技能目标与训练指南。",alternates:{canonical:"/math/training/guide"}};
export default function MathTrainingGuide(){return <MathPracticeLanding/>;}
