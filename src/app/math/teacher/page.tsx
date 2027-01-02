import type {Metadata} from "next";
import Link from "next/link";
import styles from "../math-portal.module.css";
export const metadata:Metadata={title:"数学教师工作台｜SOC THINK",description:"通过SOC THINK统一教师工作空间管理班级与学习活动。",robots:{index:false,follow:false}};
export default function MathTeacher(){return <div><header className={styles.detailHero}><span className={styles.eyebrow}>MATHEMATICS · TEACHER WORKSPACE</span><h1>数学教师工作台</h1><p>教师身份、班级和学生权限继续由SOC THINK主站统一管理。数学作业的独立发布、逐题证据和班级诊断正在接入，当前不展示虚构的数学班级数据。</p></header><section className={styles.section}><div className={styles.linkGrid}><Link className={styles.linkCard} href="/workspace"><strong>统一教师工作空间</strong><span>使用现有主站身份与教师权限进入工作台。</span><b>进入教师工作台 →</b></Link><Link className={styles.linkCard} href="/teachers"><strong>教师与班级目录</strong><span>查看目前已经开放的教师与班级服务。</span><b>查看目录 →</b></Link><Link className={styles.linkCard} href="/admin/classroom"><strong>平台课堂管理</strong><span>仅对具备相应管理员权限的账号开放。</span><b>进入管理入口 →</b></Link></div></section></div>}
