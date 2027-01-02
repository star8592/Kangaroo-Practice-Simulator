import type {Metadata} from "next";
import ResourceLibraryPage from "@/components/math/ResourceLibraryPage";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"数学试卷与训练资源｜SOC THINK",description:"按竞赛、年份与年级查找已核查的数学练习试卷。",alternates:{canonical:"/math/questions/resources"}};
export default async function MathQuestionResources(){return <ResourceLibraryPage/>;}
