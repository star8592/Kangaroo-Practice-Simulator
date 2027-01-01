import type {Metadata} from "next";
import Link from "next/link";
import styles from "./math-portal.module.css";
import { GRADE_PROFILES } from "@/lib/arithmetic";
import { ARITHMETIC_GRADE_GUIDE } from "@/lib/arithmetic-grade-guide";

export const metadata:Metadata={
  title:"数学教学体系｜小学·初中·高中课程、训练与学情｜SOC THINK",
  description:"SOC THINK 数学教学体系：小学到高中课程地图、数学训练、国际竞赛题库、教师作业与学情分析，以及互动式数学学习。",
  alternates:{canonical:"/math"},
};

const MODULES=[
 {no:"01 / CURRICULUM",title:"课程体系",status:"基础框架已开放",description:"以年级、知识主题、先修关系和能力目标组织课程。当前先开放已有证据支持的1—12年级计算能力地图，其他知识主线按课程审定逐步接入。",href:"/math/curriculum",action:"查看12年级课程地图"},
 {no:"02 / PRACTICE",title:"训练中心",status:"现有训练可用",description:"连接原有口算、巧算、数学专项训练和学段训练入口；保留既有账号、答题记录和诊断能力。",href:"/math/training",action:"进入训练中心"},
 {no:"03 / QUESTION BANK",title:"题库中心",status:"现有题库可用",description:"连接国际竞赛、历史试卷、专题训练和已审核题目。题目来源、原题/改编/原创身份及审核状态分别管理。",href:"/math/questions",action:"浏览题库资源"},
 {no:"04 / HOMEWORK",title:"作业与学情",status:"统一内核研发中",description:"规划课堂作业、课后独立作业、延迟复测和迁移任务。完整数学教师布置与逐题证据闭环尚在研发，不把英语作业功能冒充数学功能。",href:"/math/homework",action:"查看作业体系"},
 {no:"05 / INTERACTIVE",title:"互动学习",status:"场景接入研发中",description:"把数学保卫战、森林商店、建筑师、侦探等体验作为可替换皮肤，共享数学题目、评分和学习证据。",href:"/math/games",action:"查看互动学习规划"},
 {no:"06 / COMPETITIONS",title:"竞赛与模拟考试",status:"现有竞赛系统可用",description:"保留袋鼠数学、澳洲AMC、美国AMC、CEMC等既有赛制、模拟卷和考试服务。",href:"/math/competitions",action:"进入国际数学竞赛"},
] as const;

export default function MathematicsHome(){
 const gradeCount=Object.keys(GRADE_PROFILES).length;
 const skillCount=Object.values(GRADE_PROFILES).reduce((n,p)=>n+p.skills.length,0);
 return <div>
  <section className={styles.hero}>
   <div><span className={styles.eyebrow}>SOC THINK · MATHEMATICS EDUCATION OS</span>
    <h1>让数学学习从一道题，<br/>连接到完整的成长路径。</h1>
    <p>小学、初中、高中连续衔接。课程目标、题目来源、课堂与课后作业、互动训练和学情证据逐步整合在同一个数学教学体系中。学生使用同一账号，教师在统一工作空间组织教学。</p>
    <div className={styles.actions}><Link className={styles.primary} href="/math/curriculum">查看课程体系</Link><Link className={styles.secondary} href="/math/training">开始数学训练</Link></div>
   </div>
   <aside className={styles.heroPanel}><small>LEARNING CONTINUUM · G1—G12</small><strong>从数感与计算，<br/>走向代数、函数与综合推理。</strong><span>当前已结构化的计算能力配置：{gradeCount}个年级 · {skillCount}项技能条目。完整课程地图持续扩展，不把尚未审定的内容标成已开放。</span></aside>
  </section>
  <section className={styles.section}>
   <div className={styles.sectionHead}><div><span className={styles.eyebrow}>ONE LEARNING SYSTEM</span><h2>一个教学内核，六个学习入口</h2></div><p>各入口逐步接入同一题库、身份和学情体系</p></div>
   <div className={styles.cards}>{MODULES.map((m)=><Link href={m.href} className={styles.card} key={m.no}>
    <div className={styles.cardTop}><span className={styles.cardNo}>{m.no}</span><span className={m.status.includes("研发")?styles.statusPending:styles.status}>{m.status}</span></div>
    <h3>{m.title}</h3><p>{m.description}</p><span className={styles.cardAction}>{m.action} →</span>
   </Link>)}</div>
  </section>
  <section className={styles.section}>
   <div className={styles.sectionHead}><div><span className={styles.eyebrow}>GRADE MAP</span><h2>小学、初中、高中连续进阶</h2></div><Link href="/math/curriculum" className={styles.cardAction}>完整课程地图 →</Link></div>
   <div className={styles.gradeGrid}>{([1,2,3,4,5,6,7,8,9,10,11,12] as const).map(g=>{
    const p=GRADE_PROFILES[g],guide=ARITHMETIC_GRADE_GUIDE[g];
    return <article className={styles.gradeCard} key={g}><small>GRADE {g}</small><h3>{p.titleZh}</h3><p>{guide.headline}</p><div className={styles.skillList}>{p.skills.slice(0,3).map(s=><span key={s.id}>{s.labelZh}</span>)}</div></article>;
   })}</div>
  </section>
  <section className={styles.section}><div className={styles.notice}>课程地图当前展示的是代码中已有的年级计算能力配置，并非宣称小学至高中全部数学知识体系已经完成。几何、数论、统计、函数、证明、建模、竞赛专题等将按真实教材、考试要求、教师教研和题目证据逐步建立。</div></section>
 </div>;
}
