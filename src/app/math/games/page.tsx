import type {Metadata} from "next";
import Link from "next/link";
import styles from "../math-portal.module.css";
export const metadata:Metadata={title:"互动数学学习｜游戏化数学任务｜SOC THINK",description:"以游戏和生活情境作为数学学习体验皮肤，共享统一题库、评分和学情证据。",robots:{index:false,follow:false}};
const SKINS=[
 {n:"01",title:"数学保卫战",desc:"把数学推理转化为能量、装备和防御任务。奖励由真正完成的数学目标触发，而不是单纯在线时长。"},
 {n:"02",title:"森林商店",desc:"在购买、找零、预算、分配和资源管理中练习数与运算、比例和估算。"},
 {n:"03",title:"超级建筑师",desc:"用测量、几何、空间关系和优化问题完成建筑任务。"},
 {n:"04",title:"数学侦探社",desc:"从线索、条件、排除、分类讨论和逻辑推理中找到问题结构。"},
 {n:"05",title:"星际探险",desc:"把数列、规律、坐标、路线和函数关系嵌入探索任务。"},
 {n:"06",title:"数学农场",desc:"通过统计、分组、平均分、面积和资源配置解决真实任务。"},
];
export default function MathGames(){return <div><header className={styles.detailHero}><span className={styles.eyebrow}>INTERACTIVE LEARNING SKINS</span><h1>让数学进入故事与真实任务</h1><p>游戏不是另一套题库，也不另建成绩系统。每个场景只负责呈现数学任务、交互和反馈；题目版本、正确答案、评分、提示策略与学习证据由统一教学内核管理。</p></header><section className={styles.section}><div className={styles.cards}>{SKINS.map(x=><article className={styles.card} key={x.n}><div className={styles.cardTop}><span className={styles.cardNo}>{x.n} / EXPERIENCE SKIN</span><span className={styles.statusPending}>研发规划</span></div><h3>{x.title}</h3><p>{x.desc}</p></article>)}</div></section><section className={styles.section}><div className={styles.notice}>这些是已确定的互动学习方向，不代表六款游戏已经全部开发上线。正式接入时必须使用统一数学任务、评分和作答事件接口；游戏里的帮助、提示和协作必须进入学情记录。</div><div className={styles.actions}><Link className={styles.secondary} href="/math/training">先进入现有数学训练</Link></div></section></div>}
