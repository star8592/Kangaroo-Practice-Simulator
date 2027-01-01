import type {Metadata} from "next";
import StudentPage from "@/components/math/StudentPage";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"我的数学学习报告｜SOC THINK",description:"查看个人数学考试、训练、行为证据与学习分析。",robots:{index:false,follow:false}};
export default async function MathLearning(){return <StudentPage/>;}
