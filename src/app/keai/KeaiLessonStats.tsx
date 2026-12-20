"use client";
import { useState } from "react";
import { LESSONS } from "./lesson-content";
import styles from "./dashboard.module.css";

export type GameStats = {
  gameId: string; lessonId?: string; phase?: string; rounds:number; validRounds:number; skipped:number;
  sessions:number; practiceDays:number; todayRounds:number; lastPlayedAt:number|null;
  independent?:number; assisted?:number; unsuccessful?:number; independentRate?:number|null; accuracy?:number|null;
  medianDurationMs?:number|null; timedRounds?:number; totalAttempts?:number; retryRounds?:number; hintRounds?:number;
  errors?:{id:string;label:string;count:number}[]; hints?:{level:number;count:number}[];
  targets?:{target:number;rounds:number;independent:number;correct:number}[];
  daily?:{date:string;rounds:number;independent:number;assisted:number;unsuccessful:number}[];
};
type Role = "caregiver"|"parent"|"teacher";
const pct=(n?:number|null)=>n==null?"待观察":Math.round(n*100)+"%";
const engines=[
  ["count","点点数数"],["collect","小小商店"],["path","数字小路"],["detect","数字侦探"],
  ["frames","格阵侦探"],["rhythm","节奏乐队"],["compare","数量比大小"],["bonds","数字好朋友"],
  ["pattern","规律列车"],["shape","形状小侦探"],["measure","长度小工匠"],["classify","分类小侦探"],
  ["balance","天平平衡"],["area","铺砖小工匠"],
] as const;
function GameReport({title,goal,stats,role}:{title:string;goal?:string;stats?:GameStats;role:Role}){
  const n=stats?.validRounds||0;
  return <article className={styles.analyticsCard}>
    <h3>{title}</h3>{goal&&<p>{goal}</p>}
    {!stats?.rounds?<p className={styles.empty}>尚未练习 · 等待真实学习记录</p>:<>
      <div className={styles.analyticsMetrics}><span>练习回合 <b>{stats.rounds}</b></span><span>练习组 <b>{stats.sessions}</b></span><span>练习日期 <b>{stats.practiceDays}天</b></span><span>跳过 <b>{stats.skipped}</b></span>
      {role==="caregiver"?<span>今天记录 <b>{stats.todayRounds}</b></span>:<><span>独立率 <b>{pct(stats.independentRate)}</b></span><span>最终正确率 <b>{pct(stats.accuracy)}</b></span></>}</div>
      {role!=="caregiver"&&n>0&&<><div className={styles.outcomeBar} role="img" aria-label={`独立 ${stats.independent}，辅助 ${stats.assisted}，未完成 ${stats.unsuccessful}`}>
        <i style={{width:(stats.independent||0)/n*100+"%"}}/><i style={{width:(stats.assisted||0)/n*100+"%"}}/><i style={{width:(stats.unsuccessful||0)/n*100+"%"}}/>
      </div><div className={styles.outcomeLegend}><span>● 独立 {stats.independent}</span><span>● 辅助 {stats.assisted}</span><span>● 未完成 {stats.unsuccessful}</span></div></>}
      {role==="teacher"&&<details className={styles.analysisDetails}><summary>展开教学统计</summary>
        <div className={styles.analyticsMetrics}><span>重试回合 <b>{stats.retryRounds}</b></span><span>有提示回合 <b>{stats.hintRounds}</b></span><span>作答次数 <b>{stats.totalAttempts}</b></span><span>回合用时中位数 <b>{stats.medianDurationMs==null?"无数据":(stats.medianDurationMs/1000).toFixed(1)+"秒"}</b></span></div>
        <p>错误/重试类型：{stats.errors?.length?stats.errors.map(e=>e.label+" "+e.count+"次").join(" · "):"暂无记录"}</p>
        <p>提示级别：{stats.hints?.map(h=>h.level+"级 "+h.count+"次").join(" · ")||"暂无记录"}</p>
        {!!stats.targets?.length&&<><h4>各目标数字的表现</h4><div className={styles.analyticsRows}>{stats.targets.map(t=><div key={t.target}><span>目标 {t.target}</span><span>独立 {t.independent}/{t.rounds}</span><span>正确 {t.correct}/{t.rounds}</span></div>)}</div></>}
        {!!stats.daily?.length&&<><h4>最近14个有效练习日</h4><div className={styles.analyticsRows}>{stats.daily.map(d=><div key={d.date}><span>{d.date}</span><span>独立 {d.independent}/{d.rounds}</span><span>辅助 {d.assisted} · 未完成 {d.unsuccessful}</span></div>)}</div></>}
      </details>}
    </>}
  </article>;
}
export default function KeaiLessonStats({rows,allGames,role}:{rows:GameStats[];allGames:GameStats[];role:Role}){
  const [chosen,setChosen]=useState("01");
  const lesson=LESSONS.find(l=>l.id===chosen)||LESSONS[0];
  const parts=[["a","课堂游戏一",lesson.game1],["b","课堂游戏二",lesson.game2],["h","课后游戏",lesson.homeGame]] as const;
  const selected=parts.map(([phase,,game])=>rows.find(r=>r.lessonId===lesson.id&&r.phase===phase&&r.gameId===game.gameId));
  const sum=(key:"rounds"|"validRounds"|"independent"|"assisted"|"unsuccessful"|"skipped")=>selected.reduce((a,r)=>a+(r?.[key]||0),0);
  const valid=sum("validRounds");
  return <section className={styles.section} id="lesson-statistics">
    <div className={styles.sectionTitle}><div><h2>每课 · 每个游戏的学习统计</h2><p>按实际课次统计，课堂和家庭练习分别计算。</p></div></div>
    <div className={styles.lessonTabs}>{LESSONS.map(l=><button type="button" key={l.id} aria-pressed={l.id===lesson.id} onClick={()=>setChosen(l.id)}>{l.icon} 第{Number(l.id)}课 {rows.some(r=>r.lessonId===l.id&&r.rounds>0)?"· 有记录":""}</button>)}</div>
    <div className={styles.analyticsHead}><h3>{lesson.title}</h3><p>{lesson.objective}</p><a href={"/keai?lesson="+lesson.id}>打开本课 →</a></div>
    <div className={styles.analyticsMetrics}><span>全部记录 <b>{sum("rounds")}</b></span><span>已练游戏 <b>{selected.filter(s=>s?.rounds).length}/3</b></span>{role!=="caregiver"&&<span>本课独立率 <b>{pct(valid?sum("independent")/valid:null)}</b></span>}<span>跳过 <b>{sum("skipped")}</b></span></div>
    <div className={styles.analyticsGrid}>{parts.map(([phase,label,game],i)=><GameReport key={phase} title={label+" · "+game.title} goal={game.goal} stats={selected[i]} role={role}/>)}</div>
    <p className={styles.note}>统计基于当前档案中保留的已提交回合；独立与最终正确率均以非跳过回合为分母。无记录不是零分，不以一次游戏或速度判定能力。实物教学观察与生活作业尚未纳入云端统计。</p>
    {role!=="caregiver"&&<details className={styles.allGamesDisclosure}><summary className={styles.analyticsSubtitle}>各游戏能力累计统计</summary><p className={styles.note}>包含课堂、课后、日常陪练与自由探索的游戏记录。</p><div className={styles.analyticsGrid}>{engines.map(([id,title])=><GameReport key={id} title={title} stats={allGames.find(r=>r.gameId===id)} role={role}/>)}</div></details>}
  </section>;
}
