import type {Metadata} from "next";
import Link from "next/link";
import styles from "../math-portal.module.css";
export const metadata:Metadata={title:"数学题库中心｜竞赛题·考试卷·专题资源｜SOC THINK",description:"进入SOC THINK现有数学题库、竞赛资源、考试模拟与题目审核入口。",alternates:{canonical:"/math/questions"}};
const ITEMS=[
 {title:"国际数学竞赛题库",desc:"袋鼠数学、澳洲AMC、美国AMC、加拿大CEMC等现有竞赛资源与模拟卷。",href:"/math/competitions"},
 {title:"数学试卷与训练资源",desc:"按赛事、年级、年份查找已入库的试卷和训练材料。",href:"/math/questions/resources"},
 {title:"考试与测评目录",desc:"查看当前可用的数学考试、诊断和模拟训练产品。",href:"/assessments"},
 {title:"数学题目审核",desc:"管理员权限下查看题目内容、来源和审核状态；此入口不会向普通学生开放管理权限。",href:"/admin/questions"},
];
export default function MathQuestions(){return <div><header className={styles.detailHero}><span className={styles.eyebrow}>QUESTION BANK & PROVENANCE</span><h1>数学题库中心</h1><p>中央题库持续积累，不以年份限制经典题的教学价值。每道题都应区分原始来源、改编关系和原创身份；来源核验、数学验证和公开展示权限是不同的审核状态。</p></header><section className={styles.section}><div className={styles.linkGrid}>{ITEMS.map(x=><Link className={styles.linkCard} href={x.href} key={x.href}><strong>{x.title}</strong><span>{x.desc}</span><b>打开入口 →</b></Link>)}</div></section><section className={styles.section}><div className={styles.notice}>题目被采集或存入内部题库，不自动意味着可以公开展示或商业再分发。系统继续沿用现有来源注册表和题目发布门控；零付费采集不等于绕过付费墙或访问控制。</div></section></div>}
