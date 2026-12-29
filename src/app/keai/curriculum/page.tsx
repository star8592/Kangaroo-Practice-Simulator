import type { Metadata } from "next";
import curriculum from "../../../../data/curriculum/soc-think-global-math-curriculum-v1.json";
import styles from "./curriculum.module.css";

export const metadata: Metadata = {
  title: "可爱个性化数学课程地图 · SOC THINK",
  description: "为可爱定制的数学启蒙至小学一年级课程地图。",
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
type PilotUnit = { id: string; stageLabel: string; title: string; games: string[]; teachingTargets?: string[]; guardrail?: string };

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
  const pilot = curriculum.pilot as typeof curriculum.pilot & { currentFocus: string; profile: { observations: string[]; interests: string[] }; teachingGuardrails: string[]; units: PilotUnit[] };
  const unitCount = levels.reduce((total, level) => total + level.units.length, 0);
  return (
    <div className={styles.root} data-keai-layout="curriculum">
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
            <p>以新加坡数学 CPA、数的分解组合和问题解决方法为参考，结合可爱的真实能力起点，定制从数学启蒙到小学一年级的原创课程。</p>
            <div className={styles.heroMeta}>
              <span>{levels.length} 个学习阶段</span><span>{unitCount} 个课程单元</span><span>3 大内容领域</span>
            </div>
          </div>
          <div className={styles.heroMark}><span>1</span><small>→</small><span>10</span><small>→</small><span>100</span></div>
        </section>

        <section className={styles.notice}>
          <strong>课程地图 V1.2 · 当前生产范围：启蒙至小学一年级</strong>
          <p>本期只制作数学启蒙、幼小衔接和小学一年级内容，二年级及以上暂不纳入生产。年龄阶段仅供参考；可爱的实际起点以1–4数量基线观察为准，按跨日期、跨材料、跨排列和隔日保持证据升级，不按年龄、速度或题目数量赶进度。</p>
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
          <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>CURRICULUM MAP</span><h2>当前课程阶段</h2></div><span className={styles.count}>{levels.length} LEVELS</span></div>
          <div className={styles.levelList}>
            {levels.map((level, index) => (
              <details className={styles.level} key={level.id} open={level.id === "EY4"}>
                <summary>
                  <span className={styles.levelIndex}>{String(index + 1).padStart(2, "0")}</span>
                  <span className={styles.levelTitle}><strong>{level.label}</strong><small>{level.id} · {level.ageRange} 岁</small></span>
                  <span className={styles.unitCount}>{level.units.length} 个单元</span>
                  <span className={styles.chevron}>⌄</span>
                </summary>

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
          <div className={styles.sectionHeading}><div><span className={styles.eyebrow}>PERSONALIZED PATH · K-A01</span><h2>可爱个性化学习路径</h2></div><span className={styles.count}>EVIDENCE-LED</span></div>
          <div className={styles.pilotIntro}>
            <p>{pilot.currentFocus} 课程不按固定周数强制升级，先通过游戏化基线观察确认她真正掌握到哪里。</p>
            <div><strong>{pilot.name}</strong><span>当前入口：{pilot.entryLevel} · 低压力 · 不限时 · 不排名</span></div>
          </div>
          <div className={styles.profileGrid}>
            <article>
              <span className={styles.eyebrow}>CURRENT OBSERVATIONS</span>
              <h3>当前能力观察</h3>
              <ul>{pilot.profile.observations.slice(0, 4).map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
            <article>
              <span className={styles.eyebrow}>MOTIVATION</span>
              <h3>兴趣入口</h3>
              <ul>{pilot.profile.interests.map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
            <article>
              <span className={styles.eyebrow}>TEACHING GUARDRAILS</span>
              <h3>教学边界</h3>
              <ul>{pilot.teachingGuardrails.slice(0, 4).map((item) => <li key={item}>{item}</li>)}</ul>
            </article>
          </div>
          <div className={styles.pilotGrid}>
            {pilot.units.map((unit) => (
              <article className={styles.pilotUnit} key={unit.id}>
                <span>{unit.stageLabel}</span>
                <h3>{unit.title}</h3>
                {unit.teachingTargets && <ul className={styles.pilotTargets}>{unit.teachingTargets.slice(0, 3).map((target) => <li key={target}>{target}</li>)}</ul>}
                <div>{unit.games.map((game) => <small key={game}>{game}</small>)}</div>
                {unit.guardrail && <p className={styles.pilotGuardrail}>{unit.guardrail}</p>}
              </article>
            ))}
          </div>
          <p className={styles.footerNote}>兴趣入口：{pilot.profile.interests.join("；")} 倒数暂不作为日常主任务；先稳固一一对应、总量理解和任意起点顺数。五格阵加入遮挡推理；进阶前还要通过第2或第3天换材料、换排列的延迟复测。iPad互动提供声音、动画和触屏反馈，但保留真实物品操作与阿姨陪伴。</p>
        </section>

        <footer className={styles.footer}>SOC THINK · KEAI PERSONALIZED MATHEMATICS · V1.2.0</footer>
      </div>
    </div>
  );
}
