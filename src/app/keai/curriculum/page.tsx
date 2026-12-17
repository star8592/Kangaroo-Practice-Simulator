import type { Metadata } from "next";
import curriculum from "../../../../data/curriculum/soc-think-global-math-curriculum-v1.json";
import styles from "./curriculum.module.css";

export const metadata: Metadata = {
  title: "SOC THINK 数学课程地图 · Little Number Lab",
  description: "以新加坡数学课程框架为参考的全球数学课程地图。",
  robots: { index: false, follow: false },
};

type Unit = {
  id: string;
  strand: string;
  title: string;
  bigIdea: string;
  prerequisites: string[];
  learningObjectives: string[];
  cpaRepresentations: string[];
  transferTasks: string[];
  reviewStatus: string;
};

const strandNames: Record<string, string> = {
  "number-and-algebra": "数与代数",
  "measurement-and-geometry": "度量与几何",
  "statistics-and-data": "统计与数据",
};
const bigIdeaNames: Record<string, string> = {
  quantity: "数量与基数",
  "part-whole": "部分与整体",
  "place-value": "位值",
  equivalence: "等价",
  invariance: "不变量",
  patterns: "模式与规律",
  measurement: "度量",
  representation: "表征",
  proportionality: "比例关系",
  "spatial-relations": "空间关系",
};
const cpaNames: Record<string, string> = {
  concrete: "实物操作",
  pictorial: "图像表征",
  abstract: "抽象符号",
  "symbolic-model": "符号与模型",
  "symbolic-introduction": "符号初步",
  movement: "身体动作",
  "number-line": "数轴",
  "five-frame": "五格阵",
  "ten-frame": "十格阵",
  "story-model": "故事模型",
  "varied-representations": "多种表征迁移",
};

export default function KeaiCurriculumPage() {
  const levels = curriculum.levels as Array<{
    id: string;
    label: string;
    ageRange: string;
    stage: string;
    alignmentStatus?: string;
    units: Unit[];
  }>;
  const pilot = curriculum.pilot;
  return (
    <main className={styles.root}>
      <header className={styles.header}>
        <a href="/keai/" className={styles.brand}><span>✿</span><strong>SOC THINK 数学课程</strong><small>GLOBAL MATH CURRICULUM</small></a>
        <nav>
          <a href="/keai/dashboard">成长中心</a>
          <a href="/keai/">孩子端</a>
        </nav>
      </header>

      <div className={styles.main}>
        <section className={styles.hero}>
          <div>
            <span className={styles.eyebrow}>SINGAPORE-INSPIRED · ORIGINAL CURRICULUM</span>
            <h1>从理解数量，到独立解决问题</h1>
            <p>以新加坡数学课程框架为主要参考，结合儿童认知发展与本地课程要求，建立可持续进阶的数学学习路径。</p>
            <div className={styles.heroMeta}>
              <span>12 个学习阶段</span><span>64 个课程单元</span><span>3 大内容领域</span>
            </div>
          </div>
          <div className={styles.heroMark}><span>1</span><small>→</small><span>10</span><small>→</small><span>100</span></div>
        </section>

        <section className={styles.notice}>
          <strong>课程地图 V1.0 · 内容蓝图</strong>
          <p>目前已建立完整阶段地图和首个幼儿试点结构。小学与初中单元是课程规划，不代表所有互动课件和练习已经制作上线；将按单元完成内容、审核和教学验收后逐步开放。</p>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>LEARNING FRAMEWORK</span><h2>三层教学路径</h2></div></div>
          <div className={styles.cpaGrid}>
            <article><span>C</span><h3>具体 · 操作</h3><p>积木、实物、分组、移动和生活情境。先让孩子“做出来”。</p></article>
            <article><span>P</span><h3>图像 · 表征</h3><p>点阵、五格/十格阵、数轴、数组、线段图和表格。让关系“看得见”。</p></article>
            <article><span>A</span><h3>抽象 · 表达</h3><p>数字、算式、符号、方程和推理语言。理解之后再“写出来”。</p></article>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>CURRICULUM MAP</span><h2>完整课程阶段</h2></div><span className={styles.count}>12 LEVELS</span></div>
          <div className={styles.levelList}>
            {levels.map((level, index) => (
              <details className={styles.level} key={level.id} open={level.id === "EY5"}>
                <summary>
                  <span className={styles.levelIndex}>{String(index + 1).padStart(2, "0")}</span>
                  <span className={styles.levelTitle}><strong>{level.label}</strong><small>{level.id} · {level.ageRange} 岁</small></span>
                  <span className={styles.unitCount}>{level.units.length} 个单元</span>
                  <span className={styles.chevron}>⌄</span>
                </summary>
                {level.alignmentStatus === "local-standard-crosswalk-required" && <p className={styles.alignment}>初中阶段：待完成中国及目标国际课程标准逐条映射</p>}
                <div className={styles.unitGrid}>
                  {level.units.map((unit) => (
                    <article className={styles.unit} key={unit.id}>
                      <div className={styles.unitTop}><span>{unit.id}</span><span>{strandNames[unit.strand]}</span></div>
                      <h3>{unit.title}</h3>
                      <p className={styles.bigIdea}>核心大观念：{bigIdeaNames[unit.bigIdea]}</p>
                      <ul>{unit.learningObjectives.map((objective, objectiveIndex) => <li key={objectiveIndex}>{objective}</li>)}</ul>
                      <div className={styles.tags}>{unit.cpaRepresentations.map((representation) => <span key={representation}>{cpaNames[representation] || representation}</span>)}</div>
                      {unit.prerequisites.length > 0 && <p className={styles.prereq}>前置：{unit.prerequisites.join("、")}</p>}
                    </article>
                  ))}
                </div>
              </details>
            ))}
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>FIRST PILOT · K-A01</span><h2>可爱五岁课程试点</h2></div><span className={styles.count}>8 WEEKS</span></div>
          <div className={styles.pilotIntro}>
            <p>从 1–5 数量理解开始，逐步建立数字映射、数序、部分—整体和 10 以内的实物加减。课程不按日历强制升级，以不同材料、不同日期的独立掌握证据决定进度。</p>
            <div><strong>{pilot.name}</strong><span>入门路径：{pilot.entryLevel} · 低压力 · 不限时 · 不排名</span></div>
          </div>
          <div className={styles.pilotGrid}>
            {pilot.units.map((unit) => (
              <article className={styles.pilotUnit} key={unit.id}>
                <span>{unit.weeks === "1-2" ? "第 1–2 周" : "第 " + unit.weeks + " 周"}</span>
                <h3>{unit.title}</h3>
                <div>{unit.games.map((game) => <small key={game}>{game}</small>)}</div>
              </article>
            ))}
          </div>
          <p className={styles.footerNote}>幼儿阶段以实物操作为主，iPad 互动负责辅助教学和过程性观察，不替代真实材料与成人陪伴。</p>
        </section>

        <footer className={styles.footer}>SOC THINK · GLOBAL MATHEMATICS CURRICULUM · V1.0.0</footer>
      </div>
    </main>
  );
}
