"use client";
import { useState } from "react";
import { ClassroomLesson, LessonGame, LESSON_MINUTES, LESSON_PHASES } from "./lesson-content";
import styles from "./classroom.module.css";

export default function KeaiClassroom({lesson,onGame,onBack,completedGames}:{lesson:ClassroomLesson;onGame:(game:LessonGame,phase:"a"|"b"|"h")=>void;onBack:()=>void;completedGames:string[]}) {
  const [marked,setMarked]=useState<number[]>([]);
  const [homeMarked,setHomeMarked]=useState<number[]>([]);
  const content=[lesson.warmup,lesson.concrete,lesson.game1.goal,lesson.bridge,lesson.game2.goal,lesson.review];
  const durations=[0,...LESSON_MINUTES.map((_,i)=>LESSON_MINUTES.slice(0,i+1).reduce<number>((a,b)=>a+b,0))];
  return <main className={styles.classroom}>
    <button className={styles.back} onClick={onBack}>返回探险乐园</button>
    <section className={styles.hero}><span className={styles.icon}>{lesson.icon}</span><div><p>第 {Number(lesson.id)} 课 · 45 分钟课堂</p><h1>{lesson.title}</h1><p>{lesson.objective}</p></div></section>
    <section className={styles.prep}><div><h2>课前准备</h2><p>{lesson.materials}</p></div><div><h2>教学起点</h2><p>{lesson.readiness}</p></div></section>
    <div className={styles.heading}><h2>课堂流程</h2><span>按孩子状态调整节奏 · 可随时休息</span></div>
    {content.map((text,index)=>{
      const game=index===2?lesson.game1:index===4?lesson.game2:null;
      const phase=index===2?"a":"b";
      return <article className={styles.phase} id={"phase-"+index} key={index}>
        <div className={styles.time}><strong>{LESSON_MINUTES[index]} 分钟</strong><small>{durations[index]}–{durations[index+1]} 分</small></div>
        <div className={styles.body}><h3>{LESSON_PHASES[index]}{game?" · "+game.title:""}</h3><p>{text}</p>
        {game?<><p className={styles.guide}>第一轮独立尝试；接着用实物或动作解释，再玩一轮换题。3回合为一组，可按孩子状态重复；不要帮答。逐题记录正确、尝试、提示、用时和错误。</p><button className={styles.play} onClick={()=>onGame(game,phase)}>{completedGames.includes(phase)?"再玩一次":"开始这个游戏"}</button>{completedGames.includes(phase)&&<span className={styles.done}>本次已走过游戏组（含跳过）</span>}</>:<button className={styles.check} onClick={()=>setMarked(old=>old.includes(index)?old.filter(i=>i!==index):[...old,index])} aria-pressed={marked.includes(index)}>{marked.includes(index)?"✓ 本次已走过":"标记本次完成"}</button>}
        </div>
      </article>
    })}
    <section className={styles.observation}><h2>老师观察与复测</h2><p>{lesson.observe}</p><p>游戏明细进入现有成长中心；实物活动标记仅在本次课堂页面显示，不作为能力分数或云端记录。</p><a href="/keai/dashboard#lesson-statistics">查看每课与游戏统计</a></section>
    <section className={styles.homework} id="homework"><h2>课后 · 阿姨陪练</h2><p>三个生活小游戏，每次约3–5分钟，孩子累了随时结束。第2或第3天换材料复测。</p>
      {lesson.homework.map((text,index)=><label className={styles.homeItem} key={index}><input type="checkbox" checked={homeMarked.includes(index)} onChange={()=>setHomeMarked(old=>old.includes(index)?old.filter(i=>i!==index):[...old,index])}/><span>{text}</span></label>)}
      <h3>iPad巩固 · {lesson.homeGame.title}</h3><p>{lesson.homeGame.goal}（3个回合，可重复，不要求连续做）</p><button className={styles.play} onClick={()=>onGame(lesson.homeGame,"h")}>开始课后游戏</button>
      <p className={styles.guide}>勾选仅为本次陪练提醒，尚未同步至家庭后台；网页游戏记录会进入已有记录系统。</p>
    </section>
  </main>;
}
