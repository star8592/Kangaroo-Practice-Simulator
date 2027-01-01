import type {Metadata} from "next";
import Link from "next/link";
import styles from "../math-portal.module.css";
export const metadata:Metadata={title:"数学训练中心｜口算·巧算·专题训练｜SOC THINK",description:"进入SOC THINK现有数学计算训练、年级专项练习和竞赛模拟。",alternates:{canonical:"/math/training"}};
const ITEMS=[
 {title:"1—12年级数学计算训练",desc:"按年级选择口算、巧算、分数、小数、代数和高中基础计算技能。",href:"/math/training/calculation",action:"进入在线训练"},
 {title:"数学计算课程与年级指南",desc:"查看各年级训练目标、技能配置、典型错误和训练建议。",href:"/math/training/guide",action:"查看训练指南"},
 {title:"数学竞赛模拟考试",desc:"进入现有国际竞赛模拟卷、考试流程和成绩分析。",href:"/math/competitions",action:"进入竞赛模拟"},
 {title:"错题复盘与学习记录",desc:"复查已保存的考试作答、题目快照和学习分析。",href:"/review",action:"查看错题复盘"},
];
export default function MathTraining(){return <div><header className={styles.detailHero}><span className={styles.eyebrow}>PRACTICE & ASSESSMENT</span><h1>数学训练中心</h1><p>先按学习目标选择训练，不把随机刷题当成完整学习。以下入口连接主站已有的真实训练服务，保留原有身份和记录。</p></header><section className={styles.section}><div className={styles.linkGrid}>{ITEMS.map(x=><Link className={styles.linkCard} href={x.href} key={x.href}><strong>{x.title}</strong><span>{x.desc}</span><b>{x.action} →</b></Link>)}</div></section></div>}
