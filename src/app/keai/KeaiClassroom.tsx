"use client";
import { useState } from "react";
import { ClassroomLesson, LessonGame, LESSON_MINUTES, LESSON_PHASES } from "./lesson-content";
import styles from "./classroom.module.css";
import garden from "./keai.module.css";

const phaseIcons=["🌱","🧺","🎮","✏️","🧩","🌟"];
export default function KeaiClassroom({lesson,onGame,onBack,onSpeak,completedGames}:{lesson:ClassroomLesson;onGame:(game:LessonGame,phase:"a"|"b"|"h")=>void;onBack:()=>void;onSpeak:(text:string)=>void;completedGames:string[]}) {
  const [marked,setMarked]=useState<number[]>([]);
  const [homeMarked,setHomeMarked]=useState<number[]>([]);
  const content=[lesson.warmup,lesson.concrete,lesson.game1.goal,lesson.bridge,lesson.game2.goal,lesson.review];
  const durations=[0,...LESSON_MINUTES.map((_,i)=>LESSON_MINUTES.slice(0,i+1).reduce<number>((a,b)=>a+b,0))];
  const done=marked.length+Number(completedGames.includes("a"))+Number(completedGames.includes("b"));
  return <section className={styles.classroom}>
    <div className={styles.breadcrumb}><button className={garden.backButton} onClick={onBack}>← 返回探险乐园</button></div>
    <section className={garden.hero+" "+styles.hero}>
      <div className={garden.heroCopy}>
        <span className={garden.eyebrow}>第 {Number(lesson.id)} 课 · 45 分钟课堂</span>
        <h1 aria-label={lesson.title}>{lesson.title.split(" · ")[0]}<br/><em>{lesson.title.split(" · ")[1]}</em></h1>
        <p>{lesson.objective}</p><button type="button" className={styles.speakButton} onClick={()=>onSpeak(lesson.objective)}>🔊 听老师读</button>
        <a className={garden.startButton+" "+styles.jump} href="#classroom-flow">进入本课 <span>→</span></a>
      </div>
      <div className={garden.heroScene+" "+styles.scene} aria-hidden="true">
        <div className={garden.cloud+" "+garden.cloudA}/><div className={garden.cloud+" "+garden.cloudB}/><div className={garden.sun}>☼</div>
        <div className={garden.numberFloat+" "+garden.numberOne}>1</div><div className={garden.numberFloat+" "+garden.numberTwo}>2</div><div className={garden.numberFloat+" "+garden.numberThree}>3</div>
        <div className={garden.island}><div className={garden.islandHill}/><div className={garden.bunny+" "+styles.themeIcon}>{lesson.icon}</div><div className={garden.flower}>🌼</div><div className={garden.tinyTree}>🌳</div><div className={garden.islandSign}>{lesson.title.split(" · ")[0]}</div></div>
        <div className={garden.sparkle+" "+garden.sparkleA}>✦</div><div className={garden.sparkle+" "+garden.sparkleB}>✧</div>
      </div>
    </section>
    <section className={styles.prep}><div><span className={styles.prepIcon}>🎒</span><div><h2>课前准备</h2><p>{lesson.materials}</p><button type="button" className={styles.speakButton} onClick={()=>onSpeak(lesson.materials)}>🔊 听老师读</button></div></div><div><span className={styles.prepIcon}>🌿</span><div><h2>教学起点</h2><p>{lesson.readiness}</p><button type="button" className={styles.speakButton} onClick={()=>onSpeak(lesson.readiness)}>🔊 听老师读</button></div></div></section>
    <div className={styles.heading} id="classroom-flow"><div><h2>课堂流程</h2><p>按孩子状态调整节奏 · 可随时休息</p></div><div className={styles.lessonProgress}><span>已走过 {done} / 6</span><div className={garden.progressTrack}><i style={{width:done/6*100+"%"}}/></div></div></div>
    <div className={styles.timeline}>
    {content.map((text,index)=>{
      const game=index===2?lesson.game1:index===4?lesson.game2:null;
      const phase=index===2?"a":"b";
      const checked=game?completedGames.includes(phase):marked.includes(index);
      return <article className={styles.phase} data-done={checked} id={"phase-"+index} key={index}>
        <div className={styles.phaseSide}><span className={styles.phaseIcon} data-tone={index%4}>{phaseIcons[index]}</span><div className={styles.time}><strong>{LESSON_MINUTES[index]} 分钟</strong><small>{durations[index]}–{durations[index+1]} 分</small></div></div>
        <div className={styles.body}><h3>{LESSON_PHASES[index]}{game?" · "+game.title:""}</h3><p>{text}</p><button type="button" className={styles.speakButton} onClick={()=>onSpeak(text)}>🔊 听老师读</button>
        {game?<><p className={styles.guide}>第一轮独立尝试；接着用实物或动作解释，再玩一轮换题。3回合为一组，可按孩子状态重复；不要帮答。逐题记录正确、尝试、提示、用时和错误。</p><button className={styles.play} onClick={()=>onGame(game,phase)}>{completedGames.includes(phase)?"再玩一次":"开始这个游戏"}</button>{completedGames.includes(phase)&&<span className={styles.done}>本次已走过游戏组（含跳过）</span>}</>:<button className={styles.check} onClick={()=>setMarked(old=>old.includes(index)?old.filter(i=>i!==index):[...old,index])} aria-pressed={marked.includes(index)}>{marked.includes(index)?"✓ 本次已走过":"标记本次完成"}</button>}
        </div>
      </article>
    })}
    </div>
    <section className={styles.observation}><span className={styles.prepIcon}>🔎</span><div><h2>老师观察与复测</h2><p>{lesson.observe}</p><button type="button" className={styles.speakButton} onClick={()=>onSpeak(lesson.observe)}>🔊 听老师读</button><p className={styles.guide}>游戏明细进入现有成长中心；实物活动标记仅在本次课堂页面显示，不作为能力分数或云端记录。</p><a href="/keai/dashboard#lesson-statistics">查看每课与游戏统计 ↗</a></div></section>
    <section className={styles.homework} id="homework"><div className={styles.homeworkHead}><span className={styles.prepIcon}>🏡</span><div><h2>课后 · 阿姨陪练</h2><p>三个生活小游戏，每次约3–5分钟，孩子累了随时结束。第2或第3天换材料复测。</p></div></div>
      {lesson.homework.map((text,index)=><div className={styles.homeItem} key={index}><label><input type="checkbox" checked={homeMarked.includes(index)} onChange={()=>setHomeMarked(old=>old.includes(index)?old.filter(i=>i!==index):[...old,index])}/><span>{text}</span></label><button type="button" className={styles.speakButton} onClick={()=>onSpeak(text)} aria-label={"朗读陪练任务"+(index+1)}>🔊</button></div>)}
      <div className={styles.homeGame}><span className={styles.phaseIcon} data-tone="2">🎮</span><div><h3>iPad巩固 · {lesson.homeGame.title}</h3><p>{lesson.homeGame.goal}（3个回合，可重复，不要求连续做）</p><button className={styles.play} onClick={()=>onGame(lesson.homeGame,"h")}>开始课后游戏</button></div></div>
      <p className={styles.guide}>勾选仅为本次陪练提醒，尚未同步至家庭后台；网页游戏记录会进入已有记录系统。</p>
    </section>
    <footer className={garden.homeFooter}>Little Number Lab · 和数字做朋友</footer>
  </section>;
}
