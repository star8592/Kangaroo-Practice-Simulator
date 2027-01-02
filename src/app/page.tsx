import SocthinkPortal from "@/components/SocthinkPortal";

// Read the free-trial feature flag at request time, not during static build.
export const dynamic="force-dynamic";

export const metadata={
 title:"SOC THINK｜多学科学习、教师教学与考试培训",
 description:"SOC THINK 综合 AI 教育平台：数学竞赛、英语、校内学科、职业训练与考试测评，提供个人学习与教师机构教学服务。",
 alternates:{canonical:"/"},
};

export default function Home(){return <SocthinkPortal/>;}
