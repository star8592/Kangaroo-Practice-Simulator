import Link from "next/link";
import styles from "./math-portal.module.css";

const NAV = [
  { href: "/math", label: "总览" },
  { href: "/math/curriculum", label: "课程体系" },
  { href: "/math/training", label: "训练中心" },
  { href: "/math/questions", label: "题库中心" },
  { href: "/math/homework", label: "作业与学情" },
  { href: "/math/games", label: "互动学习" },
  { href: "/math/learning", label: "我的学习" },
  { href: "/math/teacher", label: "教师工作台" },
];

export default function MathLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.portal}>
    <div className={styles.topline}>
      <Link href="/math" className={styles.brand}><span className={styles.brandMark}>∑</span><span><strong>SOC THINK MATH</strong><small>数学学习与成长系统</small></span></Link>
      <Link href="/workspace" className={styles.teacherLink}>教师工作台 ↗</Link>
    </div>
    <nav className={styles.nav} aria-label="数学教学体系导航">
      {NAV.map(item => <Link key={item.href} href={item.href} className={styles.navLink}>{item.label}</Link>)}
    </nav>
    {children}
    <footer className={styles.footer}><span>SOC THINK · 数学教学体系</span><span>同一题库 · 同一学情 · 多种学习方式</span><Link href="/">返回 SOC THINK 主站 ↗</Link></footer>
  </div>;
}
