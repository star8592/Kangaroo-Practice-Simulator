import type {Metadata} from "next";
import Link from "next/link";
import styles from "../math-portal.module.css";
export const metadata:Metadata={title:"数学作业与学情系统｜SOC THINK",description:"数学课堂作业、课后独立作业、延迟复测和迁移任务的统一教学系统建设说明。",robots:{index:false,follow:false}};
const TYPES=[
 {n:"01",title:"课堂作业",desc:"紧贴当堂教学目标，记录示范、讲解、提示、协作和独立完成状态，帮助教师判断是否需要调整教学。"},
 {n:"02",title:"课后作业",desc:"检查学生离开课堂后的独立应用。单独记录家长/教师辅助、提示依赖和重复练习，避免把辅助正确算成独立掌握。"},
 {n:"03",title:"延迟复测",desc:"经过预设间隔，用未见过的题目检查知识保持；不把刚做过的原题重复答对当作长期掌握。"},
 {n:"04",title:"迁移任务",desc:"改变表征、情境或问题目标，检查学生能否识别相同的数学关系并选择正确策略。"},
];
export default function MathHomework(){return <div><header className={styles.detailHero}><span className={styles.eyebrow}>HOMEWORK & LEARNING EVIDENCE</span><h1>作业不是交一张答案纸，<br/>而是留下可解释的学习证据。</h1><p>数学作业系统正在接入主站统一身份、题库和学情分析。当前页面先明确四种作业类型及数据口径；数学教师端发布、学生端领取、自动批改和逐题事件闭环尚未通过端到端验收，因此暂不显示虚构的班级、学生或作业数据。</p></header><section className={styles.section}><div className={styles.cards}>{TYPES.map(x=><article className={styles.card} key={x.n}><span className={styles.cardNo}>{x.n} / TASK TYPE</span><h3>{x.title}</h3><p>{x.desc}</p></article>)}</div></section><section className={styles.section}><div className={styles.notice}>正式作业闭环验收标准：绑定题目与评分版本；记录首次作答、修改、提示、辅助和有效作答时间；区分独立/辅助表现；错误证据可复核；断线恢复不重复计分；教师可查看班级共性问题；学生仅查看本人获授权报告。</div><div className={styles.actions}><Link className={styles.secondary} href="/math/teacher">进入现有教师工作台</Link><Link className={styles.secondary} href="/math/learning">查看现有学生学习中心</Link></div></section></div>}
