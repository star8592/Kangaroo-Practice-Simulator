"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./keai.module.css";
import classroomStyles from "./classroom.module.css";
import KeaiClassroom from "./KeaiClassroom";
import { LESSONS, type LessonGame } from "./lesson-content";
import { saveEvent, flushQueuedEvents, type RecordSync } from "./event-queue";
import { EYE_BREAK_MS, advancePracticeClock, formatPracticeTime } from "./practice-clock";
import { gameRange, gameLimit, rhythmOffsets, initialProgress, advanceProgress, units, totalUnits, type Tier, type Progress } from "./difficulty";

type GameId = "count" | "collect" | "path" | "detect" | "frames" | "rhythm" | "compare" | "bonds" | "pattern" | "shape" | "measure" | "classify" | "balance" | "area";
type MaterialId = "apple" | "duck" | "flower" | "star" | "strawberry" | "orange" | "banana" | "pear" | "grape" | "toy" | "block" | "shell";
type Arrangement = "row" | "cluster" | "scattered" | "circle" | "vertical" | "five-frame-standard" | "five-frame-hidden";
type FrameMode = "build" | "hidden";
type PlanTask = {
  id: string;
  gameId: GameId;
  title: string;
  goal: string;
  durationMinutes: number;
  rangeMax: number;
  rangeMin?: number;
  direction?: "backward" | "forward";
  materialId?: MaterialId;
  arrangement?: Arrangement;
  frameMode?: FrameMode;
  reviewOfSessionId?: string;
  reviewDayOffset?: 2 | 3;
  caregiverTip: string;
  order?: number;
};
type Plan = { stage: string; tasks: PlanTask[]; note: string };
type Round = {
  expected: number;
  pair?: [number,number];
  rangeMax: number;
  objects: number;
  options?: number[];
  units?: number[];
  start?: number;
  direction?: "backward" | "forward";
  sequence?: number[];
  patternLevel?: number;
  items?: string[];
  hiddenIndex?: number;
  pathSteps?: number[];
  materialId?: MaterialId;
  arrangement?: Arrangement;
  frameMode?: FrameMode;
  totalCount?: number;
  visibleCount?: number;
  reviewOfSessionId?: string;
  reviewDayOffset?: 2 | 3;
};
type Stage = "action" | "answer" | "complete";
function clockNow() { return typeof performance !== "undefined" ? performance.now() : Date.now(); }

const GAME_META: Array<{ id: GameId; icon: string; title: string; sub: string; color: string }> = [
  { id: "count", icon: "🍎", title: "点点数数", sub: "换一换物品和摆法，再数一数", color: "peach" },
  { id: "collect", icon: "🧺", title: "小小商店", sub: "按数量完成不同小订单", color: "mint" },
  { id: "path", icon: "🐇", title: "数字小路", sub: "先学会从中间接着往前数", color: "blue" },
  { id: "detect", icon: "🔎", title: "数字侦探", sub: "找出藏起来的数字", color: "lilac" },
  { id: "frames", icon: "🧩", title: "五格阵侦探", sub: "摆一摆、藏一藏，发现数量关系", color: "yellow" },
  { id: "compare", icon: "⚖️", title: "数量比大小", sub: "看看哪一边更多", color: "mint" },
  { id: "bonds", icon: "🍓", title: "数字好朋友", sub: "把一个数分成两部分", color: "peach" },
  { id: "pattern", icon: "🚂", title: "规律列车", sub: "发现颜色和形状的重复规律", color: "lilac" },
  { id: "shape", icon: "🔷", title: "形状小侦探", sub: "观察边和角，认识平面图形", color: "blue" },
  { id: "measure", icon: "📏", title: "长度小工匠", sub: "用小积木量一量有多长", color: "yellow" },
  { id: "classify", icon: "🧺", title: "分类小侦探", sub: "发现物品的共同属性", color: "mint" },
  { id: "balance", icon: "⚖️", title: "天平平衡", sub: "找到让两边一样重的数量", color: "peach" },
  { id: "area", icon: "🧱", title: "铺砖小工匠", sub: "用整齐的方格认识面积", color: "blue" },
  { id: "rhythm", icon: "🥁", title: "节奏乐队", sub: "听一听，有几下？", color: "pink" },
];

const GAME_TIPS: Record<GameId, string> = {
  count: "每轮换一种小物件和摆法；让孩子自己点数，数完再问一共有几个。",
  collect: "换一种小物件和排列；拿错时先请她重新摆开，再慢慢点数验证。",
  path: "先从孩子熟悉的数字开始向前走一格；倒数暂缓，不追求速度。",
  detect: "先从左到右读一遍，再看看哪个位置空了。",
  frames: "先看一共有几个，再遮住一部分，让孩子自己推理；需要时再揭开验证。",
  compare: "先观察两边的数量，必要时逐个配对，再判断哪边更多。",
  bonds: "先看总数，再看已知的一部分，找出另一部分。",
  pattern: "先观察前面的颜色和形状，看看它们怎样重复。",
  shape: "慢慢观察图形的边和角，不用着急。",
  measure: "每一小格都是一个相同的单位，从头到尾量一量。",
  classify: "观察这个物品的特点，再把它送到正确的分类篮里。",
  balance: "天平两边一样重才会平衡，看看还需要添几个。",
  area: "一格铺一块砖，先看有几行，再看每行有几块。",
  rhythm: "听完再选，不需要抢答；可以请孩子轻轻跟着拍手。",
};


const VOICE_CLIPS: Record<string, string> = {
  "每个苹果，只数一次": "/keai/voice/b-v1/goal-count.mp3",
  "按数量完成小订单": "/keai/voice/b-v1/goal-collect.mp3",
  "向前走，也向后退": "/keai/voice/b-v1/goal-path.mp3",
  "找出藏起来的数字": "/keai/voice/b-v1/goal-detect.mp3",
  "把数量放进格子里": "/keai/voice/b-v1/goal-frames.mp3",
  "听一听，有几下？": "/keai/voice/b-v1/goal-rhythm.mp3",
  "每个物品，只数一次": "/keai/voice/b-v1/goal-count-generic.mp3",
  "从小兔子站着的数字开始，向前走一格。": "/keai/voice/b-v1/goal-path-forward.mp3",
  "从熟悉的数字开始，向前走一步。": "/keai/voice/b-v1/goal-path-forward.mp3",
  "看看哪一边更多": "/keai/voice/b-v1/goal-compare.mp3",
  "把一个数分成两部分": "/keai/voice/b-v1/goal-bonds.mp3",
  "发现颜色和形状的重复规律": "/keai/voice/b-v1/goal-pattern.mp3",
  "观察边和角，认识平面图形": "/keai/voice/b-v1/goal-shape.mp3",
  "用小积木量一量有多长": "/keai/voice/b-v1/goal-measure.mp3",
  "发现物品的共同属性": "/keai/voice/b-v1/goal-classify.mp3",
  "找到让两边一样重的数量": "/keai/voice/b-v1/goal-balance.mp3",
  "用整齐的方格认识面积": "/keai/voice/b-v1/goal-area.mp3",
  "每个苹果只数一次，最后说出一共有几个。": "/keai/voice/b-v1/goal-daily-count.mp3",
  "听到数量后，拿出一样多的水果。": "/keai/voice/b-v1/goal-daily-collect.mp3",

  "找到了，真不错！": "/keai/voice/b-v1/found.mp3",
  "没关系，再观察一下。我们慢慢来。": "/keai/voice/b-v1/retry-generic.mp3",
  "篮子里好像还少几个，再数一数。": "/keai/voice/b-v1/retry-collect-fewer.mp3",
  "篮子里好像多了一些，拿回几个试试。": "/keai/voice/b-v1/retry-collect-more.mp3",
  "还有几个格子需要放积木，再看一看。": "/keai/voice/b-v1/retry-frames-fewer.mp3",
  "我们把多出来的积木拿下来吧。": "/keai/voice/b-v1/retry-frames-more.mp3",
  "苹果都点过啦，一共有几个？": "/keai/voice/b-v1/apple-question.mp3",
  "仔细听一听": "/keai/voice/b-v1/listen-carefully.mp3",
  "有几下鼓声？": "/keai/voice/b-v1/beat-question.mp3",
  "今天的探险完成啦！": "/keai/voice/b-v1/finish.mp3",

  "从小兔子站着的数字开始，向后退一格。": "/keai/voice/b-v1/hint-path.mp3",
  "从左往右读一遍，想想中间应该接哪个数字。": "/keai/voice/b-v1/hint-detect.mp3",
  "每个苹果只点一次，可以从左边开始慢慢数。": "/keai/voice/b-v1/hint-count.mp3",
  "把篮子里的水果排成一排，再一个一个点数。": "/keai/voice/b-v1/hint-collect.mp3",
  "每个格子放一个积木，填好以后再数一遍。": "/keai/voice/b-v1/hint-frames.mp3",
  "可以再听一次鼓声，不用着急。": "/keai/voice/b-v1/hint-rhythm.mp3",
};

const GAME_INTRO_VOICE: Record<GameId,string> = {
  count:"每个物品，只数一次",
  collect:"按数量完成小订单",
  path:"从小兔子站着的数字开始，向前走一格。",
  detect:"找出藏起来的数字",
  frames:"把数量放进格子里",
  rhythm:"听一听，有几下？",
  compare:"看看哪一边更多",
  bonds:"把一个数分成两部分",
  pattern:"发现颜色和形状的重复规律",
  shape:"观察边和角，认识平面图形",
  measure:"用小积木量一量有多长",
  classify:"发现物品的共同属性",
  balance:"找到让两边一样重的数量",
  area:"用整齐的方格认识面积",
};

const DEFAULT_PLAN: Plan = {
  stage: "数感重建 · 1～3",
  note: "先从1–3把一一对应、总量理解和从中间接数练稳；基线会观察到4，只有证据稳定后才扩大范围。",
  tasks: [
    { id: "count", gameId: "count", title: "点点数数", goal: "每个苹果只数一次，最后说出一共有几个。", durationMinutes: 3, rangeMax: 3, caregiverTip: GAME_TIPS.count },
    { id: "collect", gameId: "collect", title: "小小商店", goal: "听到数量后，拿出一样多的水果。", durationMinutes: 3, rangeMax: 3, caregiverTip: GAME_TIPS.collect },
    { id: "path", gameId: "path", title: "小兔子接数小路", goal: "从熟悉的数字开始，向前走一步。", durationMinutes: 3, rangeMax: 4, direction: "forward", caregiverTip: GAME_TIPS.path },
  ],
};

function randomInt(min: number, max: number) {
  return min + Math.floor(Math.random() * (max - min + 1));
}
function shuffled<T>(values: T[]) {
  return [...values].sort(() => Math.random() - 0.5);
}
function answerChoices(answer: number, max: number) {
  const distractors = shuffled([...new Set([answer - 1, answer + 1, answer - 2, answer + 2].filter((n) => n >= 1 && n <= max))]).slice(0, 2);
  return shuffled([answer, ...distractors]);
}
const MATERIALS: Record<MaterialId, { emoji: string; name: string }> = {
  apple: { emoji: "🍎", name: "苹果" },
  duck: { emoji: "🦆", name: "小鸭子" },
  flower: { emoji: "🌼", name: "小花" },
  star: { emoji: "⭐", name: "星星" },
  strawberry: { emoji: "🍓", name: "草莓" },
  orange: { emoji: "🍊", name: "橘子" },
  banana: { emoji: "🍌", name: "香蕉" },
  pear: { emoji: "🍐", name: "梨子" },
  grape: { emoji: "🍇", name: "葡萄" },
  toy: { emoji: "🧸", name: "小玩具" },
  block: { emoji: "🧱", name: "积木" },
  shell: { emoji: "🐚", name: "贝壳" },
};

const COUNT_MATERIALS: MaterialId[] = ["apple", "duck", "flower", "star", "toy", "shell"];
const COLLECT_MATERIALS: MaterialId[] = ["strawberry", "apple", "orange", "banana", "pear", "grape"];
const FRAME_MATERIALS: MaterialId[] = ["block", "shell", "star", "flower"];
const ARRANGEMENTS: Arrangement[] = ["row", "cluster", "scattered", "circle", "vertical"];

function seedHash(value: string) {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function pickVariant<T>(values: T[], seed: string, roundIndex: number): T {
  return values[(seedHash(seed) + roundIndex - 1) % values.length];
}

function makeRound(task: PlanTask, roundIndex: number, seed: string): Round {
  const { gameId, rangeMax, direction } = task;
  const min = Math.max(1, Math.min(task.rangeMin || 1, rangeMax));
  const grouped = rangeMax > 10;
  const review = {
    reviewOfSessionId: task.reviewOfSessionId,
    reviewDayOffset: task.reviewDayOffset,
  };
  if(gameId==="classify"){
    const groups=[["🍎","🍌","🍓","🍐"],["🐶","🐱","🐰","🦊"],["🚗","🚲","🚌","🚂"],["🏠","🪑","🛏️","💡"]];
    const category=randomInt(1,Math.max(2,rangeMax));
    const items=groups[category-1];
    return {expected:category,rangeMax:Math.max(2,rangeMax),objects:1,items:[pickVariant(items,seed,roundIndex)],...review};
  }
  if(gameId==="balance"){
    const total=randomInt(Math.max(2,min),Math.max(2,rangeMax));
    const known=randomInt(1,total-1);
    return {expected:total-known,rangeMax,objects:0,pair:[total,known],...review};
  }
  if(gameId==="area"){
    const maxCells=Math.max(4,rangeMax);
    const rows=randomInt(2,Math.max(2,Math.min(10,Math.floor(Math.sqrt(maxCells)))));
    const cols=randomInt(2,Math.max(2,Math.min(10,Math.floor(maxCells/rows))));
    const expected=rows*cols;
    return {expected,rangeMax:Math.max(rangeMax,expected),objects:expected,pair:[rows,cols],...review};
  }
  if(gameId==="pattern"){
    const symbols=Math.max(2,Math.min(6,rangeMax));
    const patterns:Record<number,number[]>={2:[1,2,1,2,1,2],3:[1,1,2,1,1,2],4:[1,2,3,1,2,3],5:[1,2,2,3,4,1,2,2,3,4],6:[1,2,3,4,5,6,1,2,3,4,5,6]};
    const sequence=patterns[symbols]||patterns[2];
    const hiddenIndex=symbols<=2?3:Math.min(sequence.length-2,Math.max(2,roundIndex%sequence.length));
    return {expected:sequence[hiddenIndex],rangeMax:symbols,objects:0,sequence,hiddenIndex,...review};
  }
  if(gameId==="shape"){
    const expected=randomInt(min,rangeMax);
    return {expected,rangeMax,objects:0,start:expected,...review};
  }
  if(gameId==="measure"){
    const expected=randomInt(min,rangeMax);
    return {expected,rangeMax,objects:expected,...review};
  }
  if(gameId==="compare"){
    const a=randomInt(Math.max(2,min),Math.max(2,rangeMax));
    const b=randomInt(1,a-1);
    return {expected:a,rangeMax,objects:0,pair:roundIndex%2?[a,b]:[b,a],...review};
  }
  if(gameId==="bonds"){
    const total=randomInt(Math.max(2,min),Math.max(2,rangeMax));
    const known=randomInt(1,total-1);
    return {expected:total-known,rangeMax,objects:0,pair:[total,known],...review};
  }
  if (gameId === "count") {
    const expected = randomInt(min, rangeMax);
    const materialId = task.materialId || (roundIndex === 1 ? "apple" : pickVariant(COUNT_MATERIALS.slice(1,-1), seed, roundIndex));
    const arrangement = task.arrangement || pickVariant(ARRANGEMENTS.slice(0,-1), seed, roundIndex);
    const pieces = units(expected, grouped);
    return { expected, rangeMax, objects: pieces.length, units: pieces, materialId, arrangement, ...review };
  }
  if (gameId === "collect") {
    const expected = randomInt(min, rangeMax);
    const materialId = task.materialId || (roundIndex === 1 ? "strawberry" : pickVariant(COLLECT_MATERIALS.slice(1,-1), seed, roundIndex));
    const arrangement = task.arrangement || pickVariant(ARRANGEMENTS.slice(0,-1), seed, roundIndex);
    const pieces = grouped ? [...Array(Math.floor(rangeMax/10)).fill(10), ...Array(10).fill(1)] : units(Math.min(12, rangeMax + 2), false);
    return { expected, rangeMax, objects: pieces.length, units: pieces, materialId, arrangement, ...review };
  }
  if (gameId === "path") {
    const dir = direction || "forward";
    if (dir === "backward") {
      const start = randomInt(Math.max(2,min), Math.max(2, rangeMax));
      const pathSteps = [start - 1];
      return { expected: pathSteps[pathSteps.length - 1], rangeMax, objects: 0, start, direction: dir, pathSteps, ...review };
    }
    const availableSteps = task.id.startsWith("kl")?1:2;
    const upperStart=Math.max(1,rangeMax-availableSteps);
    const start = randomInt(Math.min(Math.max(1,min-1),upperStart),upperStart);
    const stepCount = task.id.startsWith("kl") ? 1 : Math.min(2, Math.max(1, rangeMax - start));
    const pathSteps = Array.from({ length: stepCount }, (_, index) => start + index + 1);
    return { expected: pathSteps[pathSteps.length - 1], rangeMax, objects: 0, start, direction: dir, pathSteps, ...review };
  }
  if (gameId === "detect") {
    const length = Math.min(4, rangeMax);
    const stride = grouped ? pickVariant([1,2,5,10],seed,roundIndex) : 1;
    const start = randomInt(Math.max(1, Math.min(min, rangeMax-(length-1)*stride)), Math.max(1, rangeMax-(length-1)*stride));
    const sequence = Array.from({ length }, (_, index) => start + index*stride);
    if (roundIndex % 2 === 0) sequence.reverse();
    const hiddenIndex = randomInt(1, Math.max(1, length - 2));
    return { expected: sequence[hiddenIndex], rangeMax, objects: 0, sequence, hiddenIndex, ...review };
  }
  if (gameId === "frames") {
    const frameMode = task.frameMode || (roundIndex % 2 === 0 ? "hidden" : "build");
    const materialId = task.materialId || pickVariant(FRAME_MATERIALS, seed, roundIndex);
    const maxTotal = Math.max(2, rangeMax);
    if (frameMode === "hidden") {
      const totalCount = randomInt(Math.max(2,min), maxTotal);
      const visibleCount = randomInt(1, totalCount - 1);
      return {
        expected: totalCount - visibleCount,
        rangeMax: Math.max(rangeMax, totalCount),
        objects: rangeMax,
        materialId,
        arrangement: "five-frame-hidden",
        frameMode,
        totalCount,
        visibleCount,
        ...review,
      };
    }
    const expected = randomInt(min, rangeMax);
    return {
      expected,
      rangeMax,
      objects: Math.max(5,rangeMax),
      materialId,
      arrangement: "five-frame-standard",
      frameMode,
      totalCount: expected,
      ...review,
    };
  }
  return { expected: randomInt(min, rangeMax), rangeMax, objects: 0, ...review };
}

export default function KeaiApp({initialLessonId=null,initialHomework=false,learnerKey}:{initialLessonId?:string|null;initialHomework?:boolean;learnerKey:string}) {
  const [tier,setTier]=useState<Tier>(10);
  const [adaptive,setAdaptive]=useState(true);
  const progression=useRef<Record<string,Progress>>({});
  const roundDone=useRef(false);
  const prefKey="keai.difficulty.v2."+learnerKey;
  function persist(t:Tier,a:boolean){try{localStorage.setItem(prefKey,JSON.stringify({tier:t,adaptive:a,progress:progression.current}));}catch{}}
  function difficultyFor(g:GameId){return progression.current[tier+":"+g] || initialProgress(tier);}
  function updateDifficulty(independent:boolean){if(!adaptive||task.reviewOfSessionId)return false;const before=difficultyFor(gameId);const after=advanceProgress(before,tier,independent);progression.current[tier+":"+gameId]=after;persist(tier,adaptive);return after.level>before.level;}
  function chooseTier(t:Tier){setTier(t);persist(t,adaptive);}
  useEffect(()=>{const timer=window.setTimeout(()=>{try{
    const current=localStorage.getItem(prefKey);
    const legacyKey=prefKey.replace("difficulty.v2.","difficulty.v1.");
    const legacy=!current?localStorage.getItem(legacyKey):null;
    const p=JSON.parse(current||legacy||"null");
    if(p){
      progression.current=p.progress||{};
      if(legacy){for(const [key,value] of Object.entries(progression.current)){if(key.startsWith("10:")){const item=value as Progress;item.level=Math.max(0,item.level-1);}}}
      setTier(p.tier===100?100:10);setAdaptive(p.adaptive!==false);
      if(legacy)try{localStorage.setItem(prefKey,JSON.stringify({tier:p.tier,adaptive:p.adaptive,progress:progression.current}))}catch{}
    }
  }catch{}},0);return ()=>window.clearTimeout(timer)},[prefKey]);
  const selector=<div className={styles.difficultyBar}><div role="group" aria-label="数字难度"><button aria-pressed={tier===10} onClick={()=>chooseTier(10)}>🌱 10 以内</button><button aria-pressed={tier===100} onClick={()=>chooseTier(100)}>🚀 100 以内</button></div><label><input type="checkbox" checked={adaptive} onChange={e=>{setAdaptive(e.target.checked);persist(tier,e.target.checked)}}/> 自适应进阶</label></div>;
  const [plan, setPlan] = useState<Plan>(DEFAULT_PLAN);
  const [screen, setScreen] = useState<"home" | "classroom" | "play" | "finish">(initialLessonId ? "classroom" : "home");
  const [lessonId, setLessonId] = useState<string | null>(initialLessonId);
  const [lessonPhase, setLessonPhase] = useState<"a" | "b" | "h" | null>(null);
  const [completedGames, setCompletedGames] = useState<string[]>([]);
  const [gameId, setGameId] = useState<GameId>("count");
  const [task, setTask] = useState<PlanTask>(DEFAULT_PLAN.tasks[0]);
  const [round, setRound] = useState<Round | null>(null);
  const [stage, setStage] = useState<Stage>("action");
  const [roundIndex, setRoundIndex] = useState(1);
  const [picked, setPicked] = useState<number[]>([]);
  const [tapped, setTapped] = useState<number[]>([]);
  const [wrongAnswers, setWrongAnswers] = useState<number[]>([]);
  const [attempts, setAttempts] = useState(1);
  const [hintLevel, setHintLevel] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [startedAt, setStartedAt] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [rhythmPlaying, setRhythmPlaying] = useState(false);
  const [beat, setBeat] = useState(0);
  const [syncState, setSyncState] = useState<"ready" | RecordSync>("ready");
  const latestEvent=useRef(0);
  const [practiceMs,setPracticeMs]=useState(0);
  const [eyeReminder,setEyeReminder]=useState(false);
  const [resting,setResting]=useState(false);
  const practiceClock=useRef(0);
  const practiceKey="keai.practice-clock.v1."+learnerKey;
  useEffect(()=>{
    const load=window.setTimeout(()=>{try{const n=Number(sessionStorage.getItem(practiceKey));if(Number.isFinite(n)&&n>=0){practiceClock.current=Math.min(n,EYE_BREAK_MS);setPracticeMs(practiceClock.current);setEyeReminder(n>=EYE_BREAK_MS);}}catch{}},0);
    return ()=>window.clearTimeout(load);
  },[practiceKey]);
  useEffect(()=>{
    let last=performance.now();
    const tick=()=>{const now=performance.now();const active=!document.hidden&&!resting&&!eyeReminder;const result=advancePracticeClock(practiceClock.current,now-last,active);last=now;practiceClock.current=Math.min(result.elapsed,EYE_BREAK_MS);setPracticeMs(practiceClock.current);if(result.reminder)setEyeReminder(true);try{sessionStorage.setItem(practiceKey,String(practiceClock.current))}catch{}};
    const visibility=()=>{last=performance.now()};
    const timer=window.setInterval(tick,1000);
    document.addEventListener("visibilitychange",visibility);
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",visibility)};
  },[eyeReminder,resting,practiceKey]);
  function resumePractice(){practiceClock.current=0;setPracticeMs(0);setEyeReminder(false);setResting(false);try{sessionStorage.setItem(practiceKey,"0")}catch{}}
  const audioRef = useRef<AudioContext | null>(null);
  const responseTimesRef = useRef<number[]>([]);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceCacheRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const timerRefs = useRef<number[]>([]);

  useEffect(() => {
    let active = true;
    if (initialHomework) window.setTimeout(()=>document.getElementById("homework")?.scrollIntoView(),200);
    fetch("/api/keai/plan", { cache: "no-store" })
      .then((response) => response.ok ? response.json() as Promise<Plan> : null)
      .then((value) => { if (active && value?.tasks?.length) setPlan(value); })
      .catch(() => undefined);
    for (const url of new Set(Object.values(VOICE_CLIPS))) {
      const audio = new Audio(url);
      audio.preload = "auto";
      voiceCacheRef.current.set(url, audio);
    }
    void flushQueuedEvents(learnerKey);
    const onOnline = () => { void flushQueuedEvents(learnerKey); };
    const queueTimer=window.setInterval(onOnline,30000);
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);window.clearInterval(queueTimer);
    };
  }, [initialHomework,learnerKey]);

  useEffect(() => () => {
    timerRefs.current.forEach((timer) => window.clearTimeout(timer));
    voiceCacheRef.current.forEach((audio) => { audio.pause(); audio.src = ""; });
    voiceCacheRef.current.clear();
    voiceAudioRef.current = null;
    audioRef.current?.close().catch(() => undefined);
  }, []);

  function tone(frequency = 520, duration = 0.14, wave: OscillatorType = "sine") {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const AudioContextClass = window.AudioContext;
      if (!AudioContextClass) return;
      audioRef.current = audioRef.current || new AudioContextClass();
      const context = audioRef.current;
      if (context.state === "suspended") void context.resume();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = wave;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.001, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.095, context.currentTime + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + duration + 0.02);
    } catch {}
  }

  function speak(text: string) {
    if (!soundEnabled || typeof window === "undefined") return;
    const url = VOICE_CLIPS[text];
    // Only the approved, manifest-verified Qwen3 B voice is allowed.
    if (!url) return;
    try {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      const current = voiceAudioRef.current;
      if (current) {
        current.pause();
        current.currentTime = 0;
      }
      const audio = voiceCacheRef.current.get(url) || new Audio(url);
      audio.currentTime = 0;
      voiceAudioRef.current = audio;
      void audio.play().catch(() => undefined);
    } catch {}
  }

  function beginRound(nextTask: PlanTask, nextIndex: number, seed = sessionId) {
    const band=gameRange(nextTask.gameId,tier,adaptive,difficultyFor(nextTask.gameId).level);
    const scoped=nextTask.reviewOfSessionId?nextTask:{...nextTask,rangeMin:band[0],rangeMax:band[1]};
    if(!nextTask.reviewOfSessionId && nextTask.id.startsWith("kl")) {scoped.rangeMax=Math.min(nextTask.rangeMax,gameLimit(nextTask.gameId));scoped.rangeMin=1;}

    const nextRound = makeRound(scoped, nextIndex, seed || nextTask.id);
    nextRound.options=answerChoices(nextRound.expected,nextRound.frameMode==="hidden"?(nextRound.totalCount||nextRound.rangeMax):nextRound.rangeMax);
    roundDone.current=false;
    setSyncState("ready");latestEvent.current++;
    setRound(nextRound);
    setRoundIndex(nextIndex);
    setStage(nextTask.gameId === "path" || nextTask.gameId === "detect" || nextTask.gameId === "compare" || nextTask.gameId === "bonds" || nextTask.gameId === "pattern" || nextTask.gameId === "shape" || nextTask.gameId === "measure" || nextTask.gameId === "classify" || nextTask.gameId === "balance" || nextTask.gameId === "area" || (nextTask.gameId === "frames" && nextRound.frameMode === "hidden") ? "answer" : "action");
    setPicked([]);
    setTapped([]);
    setWrongAnswers([]);
    setAttempts(1);
    setHintLevel(0);
    setFeedback("");
    setBeat(0);
    setRhythmPlaying(false);
    responseTimesRef.current = [];
    setStartedAt(clockNow());
  }

  function beginTask(nextTask: PlanTask, lessonContext?: { id: string; phase: "a" | "b" | "h" }) {
    tone(660, 0.12);
    const nonce = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "keai-" + Math.round(clockNow());
    const id = lessonContext ? "kl" + lessonContext.id + "-" + lessonContext.phase + "-" + nonce : nonce;
    setLessonPhase(lessonContext?.phase || null);
    setSessionId(id);
    setTask(nextTask);
    setGameId(nextTask.gameId);
    beginRound(nextTask, 1, id);
    setScreen("play");
    const introVoice=nextTask.gameId==="path" && nextTask.direction==="backward"
      ? "从小兔子站着的数字开始，向后退一格。"
      : VOICE_CLIPS[nextTask.goal] ? nextTask.goal : GAME_INTRO_VOICE[nextTask.gameId];
    speak(introVoice);
  }

  async function recordRound(
    answer: number | null,
    interactionCount: number,
    skipped = false,
    responseTimesMs: number[] = responseTimesRef.current,
  ) {
    if (!round) return;
    const payload = {
      sessionId,
      gameId,
      expected: round.expected,
      answer,
      attempts,
      hintLevel,
      durationMs: Math.min(900000,Math.max(0, Math.round(clockNow() - startedAt))),
      interactionCount,
      responseTimesMs: responseTimesMs.slice(0, 12),
      rangeMax: round.rangeMax,
      direction: round.direction,
      sequenceLength: round.pathSteps?.length || 1,
      materialId: round.materialId,
      arrangement: round.arrangement,
      frameMode: round.frameMode,
      totalCount: round.totalCount,
      visibleCount: round.visibleCount,
      reviewOfSessionId: round.reviewOfSessionId,
      reviewDayOffset: round.reviewDayOffset,
      wrongAnswers,
      skipped,
    };
    const generation=latestEvent.current;
    const saved = await saveEvent(learnerKey,payload);
    if(generation===latestEvent.current)setSyncState(saved);
  }

  function pushResponseTime(elapsed: number) {
    const previous = responseTimesRef.current;
    const next = [...previous, Math.min(900000,Math.max(previous[previous.length - 1] ?? 0, elapsed))];
    responseTimesRef.current = next.length > 12 ? [next[0], ...next.slice(-11)] : next;
    return responseTimesRef.current;
  }

  function complete(answer: number, interactionCount: number) {
    if (!round || stage === "complete" || roundDone.current) return;
    roundDone.current=true;
    const increased=updateDifficulty(attempts===1 && hintLevel===0 && wrongAnswers.length===0);
    const elapsed = Math.min(900000,Math.max(0, Math.round(clockNow() - startedAt)));
    const responseTimesMs = pushResponseTime(elapsed);
    setStage("complete");
    setFeedback(gameId === "frames" && round.frameMode === "hidden"
      ? `一共${round.totalCount}个，看到${round.visibleCount}个，藏起来${round.expected}个！`
      : increased ? "找到了！你用自己的办法发现了答案。下一轮挑战升级啦！" : "找到了！你用自己的办法发现了答案。");
    tone(660, 0.12);
    window.setTimeout(() => tone(820, 0.18), 100);
    speak("找到了，真不错！");
    void recordRound(answer, interactionCount, false, responseTimesMs);
  }

  function retry(answer: number, message: string) {
    if (stage === "complete") return;
    const elapsed = Math.min(900000,Math.max(0, Math.round(clockNow() - startedAt)));
    pushResponseTime(elapsed);
    setWrongAnswers((current) => [...current, answer].slice(-8));
    setAttempts((current) => Math.min(12, current + 1));
    setHintLevel((current) => Math.min(3, current + 1));
    setFeedback(message);
    tone(210, 0.12, "triangle");
    speak(message);
  }

  function chooseAnswer(answer: number, interactionCount = 1) {
    if (!round || stage !== "answer") return;
    if (answer === round.expected) complete(answer, interactionCount);
    else retry(answer, "没关系，再观察一下。我们慢慢来。");
  }

  function choosePathStep(answer: number) {
    if (!round || gameId !== "path" || stage !== "answer") return;
    const steps = round.pathSteps || [round.expected];
    const expectedStep = steps[picked.length];
    if (answer !== expectedStep) {
      retry(
        answer,
        round.direction === "backward"
          ? "没关系，先看看小兔子站在哪个数字上，再向后退一格。"
          : "没关系，先看看小兔子站在哪个数字上，再向前走一格。",
      );
      return;
    }
    const next = [...picked, answer];
    setPicked(next);
    tone(560 + next.length * 55, 0.11);
    if (next.length >= steps.length) {
      complete(answer, next.length);
      return;
    }
    setFeedback("真棒！现在从" + answer + (round.direction==="backward"?"开始，再向后退一步。":"开始，再向前走一步。"));
    speak(round.direction==="backward"?"从小兔子站着的数字开始，向后退一格。":"从小兔子站着的数字开始，向前走一格。");
  }

  function checkCollection() {
    if (!round || stage !== "action") return;
    const quantity=totalUnits(round.units||units(round.objects,false),picked);
    if (quantity === round.expected) complete(quantity, picked.length);
    else retry(quantity, quantity < round.expected ? "篮子里好像还少几个，再数一数。" : "篮子里好像多了一些，拿回几个试试。");
  }

  function checkFrame() {
    if (!round || stage !== "action") return;
    if (picked.length === round.expected) complete(picked.length, picked.length);
    else retry(picked.length, picked.length < round.expected ? "还有几个格子需要放积木，再看一看。" : "我们把多出来的积木拿下来吧。");
  }

  function tapObject(index: number) {
    if (stage !== "action" || tapped.includes(index)) return;
    const next = [...tapped, index];
    setTapped(next);
    tone(390 + next.length * 35, 0.08);
    if (round && next.length === round.objects) {
      setStage("answer");
      const materialName = MATERIALS[round?.materialId || "apple"].name;
      setFeedback("每个" + materialName + "都点过啦！现在想一想，一共有几个？");
      if (round?.materialId === "apple") speak("苹果都点过啦，一共有几个？");
    }
  }

  function togglePicked(index: number, maximum: number) {
    if (stage !== "action") return;
    setPicked((current) => {
      const next = current.includes(index) ? current.filter((item) => item !== index) : current.length < maximum && (gameId!=="collect" || totalUnits(round?.units||[],current)+(round?.units?.[index]||1)<=100) ? [...current, index] : current;
      tone(next.length > current.length ? 500 : 300, 0.07);
      return next;
    });
  }

  function playRhythm() {
    if (!round || rhythmPlaying || stage === "complete") return;
    if(stage==="answer")setHintLevel(v=>Math.min(3,v+1));
    voiceAudioRef.current?.pause();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if(soundEnabled){try{audioRef.current=audioRef.current||new AudioContext();void audioRef.current.resume().catch(()=>undefined);}catch{}}
    setStage("action");
    setRhythmPlaying(true);
    setBeat(0);
    setFeedback("听一听鼓声……");
    const offsets=rhythmOffsets(round.expected,round.rangeMax>8);
    offsets.forEach((offset,index)=>{
      timerRefs.current.push(window.setTimeout(()=>{
        tone(220,0.15,"triangle");setBeat(index+1);
      },offset+400));
    });
    timerRefs.current.push(window.setTimeout(()=>{
      setRhythmPlaying(false);setStage("answer");
      setFeedback("听完啦！有几下鼓声？");speak("有几下鼓声？");
    },(offsets.at(-1)||0)+950));
  }

  function skipRound() {
    if (!round || stage === "complete" || roundDone.current) return;
    roundDone.current=true; updateDifficulty(false);
    timerRefs.current.forEach(timer=>window.clearTimeout(timer)); timerRefs.current=[];setRhythmPlaying(false);
    setStage("complete");
    setFeedback("我们先休息一下，下一次再来探索。");
    void recordRound(null, tapped.length + picked.length, true, responseTimesRef.current);
  }

  function nextRound() {
    if(stage!=="complete")return;
    beginRound(task, roundIndex + 1, sessionId);
  }
  function finishPractice(){
    if (lessonPhase) setCompletedGames(previous => [...new Set([...previous, lessonPhase])]);
    setScreen("finish");
    tone(740, 0.2);
    speak("今天的探险完成啦！");
  }

  function goHome() {
    timerRefs.current.forEach((timer) => window.clearTimeout(timer));
    timerRefs.current = [];
    voiceAudioRef.current?.pause();
    if (voiceAudioRef.current) voiceAudioRef.current.currentTime = 0;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setScreen(lessonPhase && lessonId ? "classroom" : "home");
    if (lessonPhase && lessonId) window.setTimeout(()=>document.getElementById(lessonPhase==="h"?"homework":lessonPhase==="a"?"phase-2":"phase-4")?.scrollIntoView({block:"start"}),50);
    setRound(null);
    setRhythmPlaying(false);
  }

  function selectLesson(id: string) {
    setLessonId(id); setLessonPhase(null); setCompletedGames([]); setScreen("classroom"); window.scrollTo(0,0);
    window.history.replaceState(null,"", "/keai?lesson="+id);
  }
  function startLessonGame(g: LessonGame, phase: "a"|"b"|"h") {
    if (!lessonId) return;
    window.scrollTo(0,0);
    beginTask({...g,id:"kl"+lessonId+"-"+phase,durationMinutes:phase==="h"?3:8,caregiverTip:GAME_TIPS[g.gameId]}, {id:lessonId,phase});
  }
  function exitClassroom(){setLessonId(null);setLessonPhase(null);setScreen("home");window.history.replaceState(null,"","/keai");}
  const activeLesson = LESSONS.find(item=>item.id===lessonId);
  function fullscreen() {
    const element = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    if (element.requestFullscreen) void element.requestFullscreen().catch(() => undefined);
    else element.webkitRequestFullscreen?.();
  }

  const game = GAME_META.find((item) => item.id === gameId) || GAME_META[0];
  const roundMaterial = round?.materialId ? MATERIALS[round.materialId] : MATERIALS.apple;
  const freePlayRange = tier;
  const grouped=Boolean(round && round.rangeMax>10);
  const unitList=round?.units||[];
  const quantity=totalUnits(unitList,picked);
  const tappedQuantity=totalUnits(unitList,tapped);
  const materialGroup=(n:number,emoji:string)=>n===10?<span className={styles.tenPack}><span>{Array.from({length:10},(_,i)=><i key={i}>{emoji}</i>)}</span><small>十个一组</small></span>:emoji;
  const displayGroups=(n:number)=> <div className={styles.groupDisplay}>{units(n,grouped).map((u,i)=><div key={i}>{materialGroup(u,roundMaterial.emoji)}</div>)}</div>;
  const hint = wrongAnswers.length
    ? gameId === "path" ? round?.direction === "backward" ? "从小兔子站着的数字开始，向后退一格。" : "从小兔子站着的数字开始，向前走一格。" :
      gameId === "detect" ? "从左往右读一遍，想想中间应该接哪个数字。" :
      gameId === "count" ? "每个物品只点一次，可以换个方向慢慢数。" :
      gameId === "collect" ? "把篮子里的小物件重新摆开，再一个一个点数。" :
      gameId === "frames" && round?.frameMode === "hidden" ? "先记住原来一共有几个，再看看露出来几个；不用着急。" :
      gameId === "frames" ? "每个格子放一个积木，填好以后再数一遍。" :
      gameId==="compare"?"试着把两边的水果一一配对。":gameId==="bonds"?"从总数里拿走已经看见的部分。":gameId==="pattern"?"看看前面重复了几种颜色，按同样的顺序接下去。":gameId==="shape"?"沿着图形的边缘数一数。":gameId==="measure"?"数一数一共有几块相同的小积木。":gameId==="classify"?"先说说它有什么特点，再选分类。":gameId==="balance"?"两边要一样多，先看左边，再看右边。":gameId==="area"?"先数行数，再数每行的格子。":
      "可以再听一次鼓声，不用着急。"
    : "";

  return (
    <div className={styles.root} data-keai-layout="home">
      <div className={styles.ambientOne} />
      <div className={styles.ambientTwo} />
      <header className={styles.topbar}>
        <a className={styles.brand} href="/keai/" aria-label="小小数字探险家首页">
          <span className={styles.brandMark}>✿</span>
          <span><strong>小小数字探险家</strong><small>LITTLE NUMBER LAB</small></span>
        </a>
        <div className={styles.topActions}>
          <button className={styles.soundButton} onClick={() => {
            if (soundEnabled) {
              if ("speechSynthesis" in window) window.speechSynthesis.cancel();
              voiceAudioRef.current?.pause();
              if (voiceAudioRef.current) voiceAudioRef.current.currentTime = 0;
            }
            setSoundEnabled((value) => !value);
          }} aria-pressed={soundEnabled}>
            {soundEnabled ? "🔊 声音开" : "🔇 声音关"}
          </button>
          {screen === "home" && <button className={styles.adultLink + " " + classroomStyles.courseNav} onClick={()=>document.getElementById("lessons")?.scrollIntoView({behavior:"smooth",block:"start"})}>课程课堂 ↓</button>}
          <button className={styles.adultLink} onClick={() => { window.location.href = "/keai/dashboard"; }}>大人入口 ↗</button>
          <span className={styles.totalClock} aria-label="本轮护眼计时">⏱ {formatPracticeTime(practiceMs)}</span>
          <button className={styles.fullscreenButton} onClick={fullscreen} aria-label="全屏">⛶</button>
        </div>
      </header>

      {screen === "home" && (
        <section className={styles.home}>
          <section className={styles.hero}>
            <div className={styles.heroCopy}>
              <span className={styles.eyebrow}>HELLO, LITTLE EXPLORER</span>
              <h1>今天，去数字世界<br /><em>探险吧！</em></h1>
              <p>点一点、找一找、听一听。<br />每一次发现，都是数学的小进步。</p>
              <button className={styles.startButton} onClick={() => beginTask(plan.tasks[0] || DEFAULT_PLAN.tasks[0])}>
                开始今天的探险 <span>→</span>
              </button>
              <div className={styles.heroNote}><span>✦</span> 慢慢来，每一步都算数 <a href="#lessons" className={classroomStyles.mobileCourse}>课程课堂 ↓</a></div>
            </div>
            <div className={styles.heroScene} aria-hidden="true">
              <div className={styles.cloud + " " + styles.cloudA} />
              <div className={styles.cloud + " " + styles.cloudB} />
              <div className={styles.sun}>☼</div>
              <div className={styles.numberFloat + " " + styles.numberOne}>1</div>
              <div className={styles.numberFloat + " " + styles.numberTwo}>2</div>
              <div className={styles.numberFloat + " " + styles.numberThree}>3</div>
              <div className={styles.island}>
                <div className={styles.islandHill} />
                <div className={styles.bunny}>🐰</div>
                <div className={styles.flower}>🌼</div>
                <div className={styles.tinyTree}>🌳</div>
                <div className={styles.islandSign}>数字岛</div>
              </div>
              <div className={styles.sparkle + " " + styles.sparkleA}>✦</div>
              <div className={styles.sparkle + " " + styles.sparkleB}>✧</div>
            </div>
          </section>

          {selector}
          <section className={styles.dailySection}>
            <div className={styles.sectionHeading}>
              <div><span className={styles.eyebrow}>A LITTLE PLAN FOR TODAY</span><h2>今天的三个小任务</h2></div>
              <span className={styles.stagePill}>{tier===10?"10 以内":"100 以内"} · {adaptive?"自适应":"固定难度"}</span>
            </div>
            <div className={styles.missionGrid}>
              {plan.tasks.map((item, index) => {
                const meta = GAME_META.find((entry) => entry.id === item.gameId) || GAME_META[0];
                return (
                  <button key={item.id} className={styles.missionCard} onClick={() => beginTask(item)}>
                    <span className={styles.missionNumber}>0{index + 1}</span>
                    <span className={styles.missionIcon}>{meta.icon}</span>
                    <strong>{item.title}</strong>
                    <small>{item.goal}</small>
                    <span className={styles.missionDuration}>约 {item.durationMinutes} 分钟 <b>开始 →</b></span>
                  </button>
                );
              })}
            </div>
            <p className={styles.dailyNote}>☁ {adaptive?"每类游戏独立进阶，连续4题独立正确升级。":"在选择的数字范围内练习。"} 复习任务保留原测评范围。</p>
          </section>

          <section className={styles.gameSection}>
            <div className={styles.sectionHeading}>
              <div><span className={styles.eyebrow}>CHOOSE YOUR ADVENTURE</span><h2>还想玩点什么？</h2></div>
              <span className={styles.sideNote}>十四种数学小冒险</span>
            </div>
            <div className={styles.gameGrid}>
              {GAME_META.map((item) => (
                <button key={item.id} className={styles.gameCard + " " + styles[item.color]} onClick={() => beginTask({
                  id: "free-" + item.id, gameId: item.id, title: item.title, goal: item.sub,
                  durationMinutes: 3, rangeMax: freePlayRange, caregiverTip: GAME_TIPS[item.id],
                  direction: item.id === "path" ? "forward" : undefined,
                })}>
                  <span className={styles.gameIcon}>{item.icon}</span>
                  <span className={styles.gameText}><strong>{item.title}</strong><small>{item.sub}</small></span>
                  <span className={styles.gameArrow}>↗</span>
                </button>
              ))}
            </div>
          </section>
          <section className={styles.gameSection} id="lessons">
            <div className={styles.sectionHeading}>
              <div><h2>一课一课去探险</h2><p className={classroomStyles.sectionIntro}>45分钟老师课堂 · 实物探索、数字游戏与家庭陪练</p></div>
              <a className={classroomStyles.directoryLink} href="/keai/curriculum">全部课程目录 ↗</a>
            </div>
            <div className={classroomStyles.lessonGrid}>{LESSONS.map((lesson,index)=><button key={lesson.id} className={classroomStyles.lessonButton} onClick={()=>selectLesson(lesson.id)}><span className={classroomStyles.lessonBadge} data-tone={index%4}>{lesson.icon}</span><span className={classroomStyles.lessonText}><small>第 {Number(lesson.id)} 课 · 45 分钟</small><strong>{lesson.title}</strong><small>{lesson.objective}</small></span><span className={styles.gameArrow}>↗</span></button>)}</div>
          </section>
          <footer className={styles.homeFooter}>Little Number Lab · 和数字做朋友</footer>
        </section>
      )}

      {activeLesson && <div hidden={screen !== "classroom"}>{selector}<KeaiClassroom key={activeLesson.id} lesson={activeLesson} onBack={exitClassroom} onGame={startLessonGame} completedGames={completedGames}/></div>}

      {screen === "play" && round && (
        <section className={styles.playArea}>
          <div className={styles.playTop}>
            <button className={styles.backButton} onClick={goHome}>{lessonPhase ? "← 返回本课" : "← 回到乐园"}</button>
            <div className={styles.progressWrap}>
              <span>第 {roundIndex} 题 · <span data-testid="practice-time">{formatPracticeTime(practiceMs)}</span></span>
              <div className={styles.progressTrack}><i style={{ width: Math.min(100,(roundIndex - 1) / 10 * 100) + "%" }} /></div>
            </div>
            <span className={styles.playGameTag}>{game.icon} {game.title} · {round.rangeMax}以内</span>
          </div>

          <section className={styles.playCard}>
            <div className={styles.playCardTop}>
              <span className={styles.playEyebrow}>LET'S EXPLORE</span>
              <span className={styles.softBadge}>{round.rangeMax}以内 · 慢慢来</span>
            </div>
            <h1 className={styles.prompt}>
              {gameId === "count" ? stage === "action" ? `点一点每个${roundMaterial.name}` : `一共有几个${roundMaterial.name}？` :
                gameId === "collect" ? "请给小兔子拿出" :
                gameId === "path" ? "小兔子再走一步，会到哪里？" :
                gameId === "detect" ? "哪个数字躲起来了？" :
                gameId === "compare" ? "哪一边的水果更多？" :
                gameId === "bonds" ? "另一部分有几个？" :
                gameId === "pattern" ? "下一节车厢应该是什么颜色？" :
                gameId === "shape" ? "这个图形有几条边？" :
                gameId === "measure" ? "这段小火车有多长？" :
                gameId === "classify" ? "这个物品应该放进哪个分类篮？" :
                gameId === "balance" ? "还需要几个，天平才能平衡？" :
                gameId === "area" ? "铺满地面一共需要几块砖？" :
                gameId === "frames" ? round.frameMode === "hidden" ? "原来一共有" : "把积木放进格子里" :
                stage === "action" ? "听一听，有几下鼓声？" : "你听到了几下？"}
              {gameId === "collect" && <strong className={styles.targetNumber}>{round.expected}</strong>}
              {gameId === "frames" && <strong className={styles.targetNumber}>{round.frameMode === "hidden" ? round.totalCount : round.expected}</strong>}
              {gameId === "collect" && <span>个{roundMaterial.name}</span>}
              {gameId === "frames" && <span>{round.frameMode === "hidden" ? "个积木，看看露出来的" : "个积木"}</span>}
            </h1>

            {stage === "complete" ? (
              <div className={styles.successPanel}>
                <div className={styles.successArt}>🌟</div>
                <h2>{feedback.includes("休息") ? "休息一下也很好" : "发现啦！真棒！"}</h2>
                <p>{feedback}</p>
                {gameId === "frames" && round.frameMode === "hidden" && (
                  <div className={styles.frameReveal}>
                    {round.rangeMax>5?displayGroups(round.totalCount||0):<div className={styles.tenFrame + " " + styles.fiveFrame}>
                      {Array.from({ length: 5 }, (_, index) => (
                        <div key={index} className={styles.frameCell + (index < (round.totalCount || 0) ? " " + styles.frameFilled : "")}>
                          {index < (round.totalCount || 0) ? roundMaterial.emoji : ""}
                        </div>
                      ))}
                    </div>}
                    <small>原来一共有 {round.totalCount} 个：看见 {round.visibleCount} 个，还有 {round.expected} 个藏着。</small>
                  </div>
                )}
                <div className={styles.successStars}>✦  ✧  ✦</div>
                <div className={styles.continuousActions}><button className={styles.startButton} onClick={nextRound}>再来一个小挑战 →</button><button className={styles.endPractice} onClick={finishPractice}>完成今天的小冒险</button></div>
                <small>{syncState === "saved" ? "学习记录已保存" : syncState === "offline" ? "已保存到本机，网络恢复后会自动补交" : syncState==="error" ? "本题记录未能保存，请通知大人" : "正在保存学习记录"}</small>
              </div>
            ) : (
              <>
                {gameId === "count" && (
                  <div className={styles.appleStage}>
                    <div className={styles.objectRow + (grouped?" "+styles.groupedObjects:"")} data-arrangement={round.arrangement || "row"} data-material={round.materialId || "apple"}>
                      {Array.from({ length: round.objects }, (_, index) => (
                        <button key={index} className={styles.appleObject + (tapped.includes(index) ? " " + styles.tappedObject : "")} onClick={() => tapObject(index)} aria-label={"点第" + (index + 1) + (unitList[index]===10?"组（十个）":"个") + roundMaterial.name} disabled={tapped.includes(index)}>
                          {materialGroup(unitList[index]||1,roundMaterial.emoji)}{tapped.includes(index) && <b>✓</b>}
                        </button>
                      ))}
                    </div>
                    <div className={styles.tapCounter}><span>已经点了</span><strong>{tappedQuantity}</strong><span>个</span></div>
                    {stage === "answer" && <div className={styles.answerChoices}>{(round.options||[]).map((answer) => <button key={answer} onClick={() => chooseAnswer(answer, tapped.length)}>{answer}</button>)}</div>}
                  </div>
                )}

                {gameId === "collect" && (
                  <div className={styles.shopStage}>
                    <div className={styles.supplyRow + (grouped?" "+styles.groupedObjects:"")} data-arrangement={round.arrangement || "row"} data-material={round.materialId || "strawberry"}>
                      {Array.from({ length: round.objects }, (_, index) => (
                        <button key={index} className={styles.fruitObject + (picked.includes(index) ? " " + styles.fruitPicked : "")} onClick={() => togglePicked(index, round.objects)} disabled={stage !== "action" || (quantity+(unitList[index]||1)>100 && !picked.includes(index))} aria-label={"选择第" + (index + 1) + (unitList[index]===10?"组（十个）":"个") + roundMaterial.name}>
                          {materialGroup(unitList[index]||1,roundMaterial.emoji)}
                        </button>
                      ))}
                    </div>
                    <div className={styles.basketArea}>
                      <div className={styles.basketEmoji}>🧺</div>
                      <div className={styles.basketItems}>{picked.map((item) => <div key={item}>{materialGroup(unitList[item]||1,roundMaterial.emoji)}</div>)}</div>
                      <div className={styles.basketCount}>篮子里有 <strong>{quantity}</strong> 个</div>
                    </div>
                    <button className={styles.checkButton} onClick={checkCollection}>装好了！</button>
                  </div>
                )}

                {gameId === "path" && (
                  <div className={styles.pathStage}>
                    <div className={styles.pathDirection}>
                      {round.direction === "backward"
                        ? "🐇 小兔子向后退一步"
                        : "🐇 从起点出发，接着往前数"}
                    </div>
                    <div className={styles.numberPath}>
                      {Array.from({ length: Math.min(9,round.rangeMax) }, (_, index) => Math.max(1, Math.min((picked.at(-1)||round.start||1)-4,round.rangeMax-8))+index).map((number) => {
                        const current = picked.length ? picked[picked.length - 1] : (round.start || 1);
                        const isCurrent = number === current;
                        const isVisited = number === round.start || picked.includes(number);
                        const isBehind = round.direction === "backward" ? number >= current : number <= current;
                        return (
                          <button
                            type="button"
                            key={number}
                            className={styles.pathCell + (isCurrent ? " " + styles.pathCurrent : isVisited ? " " + styles.pathVisited : "")}
                            onClick={() => choosePathStep(number)}
                            disabled={isBehind}
                            aria-label={"数字 " + number}
                          >
                            {isCurrent && <span className={styles.pathBunny}>🐇</span>}
                            <b>{number}</b>
                          </button>
                        );
                      })}
                    </div>
                    <div className={styles.answerPrompt}>
                      {round.direction === "backward"
                        ? "小兔子现在站在 " + (round.start || 1) + "，向后退一格。"
                        : picked.length === 0
                          ? "从 " + (round.start || 1) + " 开始，按顺序点出后面的 " + (round.pathSteps?.length || 1) + " 个数字。"
                          : "已经走到 " + picked[picked.length - 1] + "，再向前走一步。"}
                    </div>
                  </div>
                )}

                {gameId === "detect" && (
                  <div className={styles.detectStage}>
                    <div className={styles.sequenceRow}>
                      {round.sequence?.map((number, index) => (
                        <div key={index} className={styles.sequenceCell + (index === round.hiddenIndex ? " " + styles.hiddenCell : "")}>
                          {index === round.hiddenIndex ? "?" : number}
                        </div>
                      ))}
                    </div>
                    <p>看看前后两个数字，谁躲起来啦？</p>
                    <div className={styles.answerChoices}>
                      {(round.options||[]).map((answer) => <button key={answer} onClick={() => chooseAnswer(answer)}>{answer}</button>)}
                    </div>
                  </div>
                )}

                {gameId === "frames" && (
                  <div className={styles.framesStage}>
                    {round.frameMode === "hidden" ? (
                      <>
                        <div className={styles.frameQuestion}>看看露出来的积木，云朵后面还藏着几个？</div>
                        {round.rangeMax>5?<div data-testid="five-frame-hidden">{displayGroups(round.visibleCount||0)}<p>☁️ 还有一些藏起来了</p></div>:<div className={styles.tenFrame + " " + styles.fiveFrame + " " + styles.hiddenFrame} data-testid="five-frame-hidden">
                          {Array.from({ length: 5 }, (_, index) => (
                            <div key={index} className={styles.frameCell + (index < (round.visibleCount || 0) ? " " + styles.frameFilled : "")}>
                              {index < (round.visibleCount || 0) ? roundMaterial.emoji : ""}
                            </div>
                          ))}
                          <div className={styles.frameCurtain} style={{ gridColumn: `${(round.visibleCount || 0) + 1} / 6` }} aria-hidden="true"><span>☁️</span></div>
                        </div>}
                        <div className={styles.answerChoices}>
                          {(round.options||[]).map((answer) => <button key={answer} onClick={() => chooseAnswer(answer)}>{answer}</button>)}
                        </div>
                      </>
                    ) : (
                      <>
                        {round.rangeMax>10&&<button className={styles.checkButton} onClick={()=>setPicked(current=>{const next=Array.from({length:round.objects},(_,i)=>i).filter(i=>!current.includes(i)).slice(0,10);return [...current,...next]})}>放一组（10个）</button>}
                        <div className={round.rangeMax>5?styles.extendedFrame:styles.tenFrame + " " + styles.fiveFrame} data-testid="five-frame-build">
                          {Array.from({ length: Math.max(5,round.objects) }, (_, index) => (
                            <button key={index} className={styles.frameCell + (picked.includes(index) ? " " + styles.frameFilled : "")} onClick={() => togglePicked(index, round.objects)} aria-label={"第" + (index + 1) + "格"} disabled={index>=round.objects}>
                              {picked.includes(index) ? roundMaterial.emoji : ""}
                            </button>
                          ))}
                        </div>
                        <div className={styles.frameCount}>已经放好 <strong>{picked.length}</strong> 个积木</div>
                        <button className={styles.checkButton} onClick={checkFrame}>放好了！</button>
                      </>
                    )}
                  </div>
                )}

                {gameId==="pattern" && round.sequence && <div className={styles.patternStage}>
                  <div className={styles.patternRow}>{round.sequence.map((v,i)=><span key={i} className={styles.patternTile} data-symbol={v}>{i===round.hiddenIndex?"?":(["","🔴","🟡","🔵","🟢","🟣","🟠"][v])}</span>)}</div>
                  <p>观察颜色的排列，接上正确的一节车厢。</p>
                  <div className={styles.answerChoices}>{(round.options||[]).map(v=><button key={v} aria-label={"选择颜色 "+v} onClick={()=>chooseAnswer(v)}>{["","🔴","🟡","🔵","🟢","🟣","🟠"][v]}</button>)}</div>
                </div>}
                {gameId==="shape" && <div className={styles.shapeStage}>
                  <div className={styles.shapeGlyph} data-sides={round.expected}>{({3:"▲",4:"■",5:"⬟",6:"⬢"} as Record<number,string>)[round.expected]}</div>
                  <p>沿着边缘走一圈，数一数有几条边。</p>
                  <div className={styles.answerChoices}>{(round.options||[]).map(v=><button key={v} onClick={()=>chooseAnswer(v)}>{v} 条边</button>)}</div>
                </div>}
                {gameId==="classify" && <div className={styles.classifyStage}>
                  <div className={styles.classifyObject}>{round.items?.[0]}</div>
                  <p>它属于哪一类？</p>
                  <div className={styles.answerChoices}>{(round.options||[]).map(v=><button key={v} onClick={()=>chooseAnswer(v)}>{(["","🍎 水果","🐾 动物","🚗 交通工具","🏠 家居用品"][v])}</button>)}</div>
                </div>}
                {gameId==="balance" && round.pair && <div className={styles.balanceStage}>
                  <div className={styles.balanceBeam}><span>⚖️</span></div>
                  <div className={styles.balancePans}>
                    <div><strong>左边</strong>{displayGroups(round.pair[0])}<b>{round.pair[0]}</b></div>
                    <div><strong>右边</strong>{displayGroups(round.pair[1])}<b>{round.pair[1]} + ?</b></div>
                  </div>
                  <div className={styles.answerChoices}>{(round.options||[]).map(v=><button key={v} onClick={()=>chooseAnswer(v)}>{v}</button>)}</div>
                </div>}
                {gameId==="area" && round.pair && <div className={styles.areaStage}>
                  <p>{round.pair[0]} 行，每行 {round.pair[1]} 块</p>
                  <div className={styles.areaGrid} style={{gridTemplateColumns:"repeat("+round.pair[1]+", minmax(22px,42px))"}}>{Array.from({length:round.expected},(_,i)=><i key={i}/>)}</div>
                  <div className={styles.answerChoices}>{(round.options||[]).map(v=><button key={v} onClick={()=>chooseAnswer(v)}>{v} 块</button>)}</div>
                </div>}
                {gameId==="measure" && <div className={styles.measureStage}>
                  <div className={styles.measurePrompt}>每一块积木都是同样长的小单位</div>
                  <div className={styles.measureBar} style={{"--measure-count":round.expected} as React.CSSProperties}>{Array.from({length:round.expected},(_,i)=><i key={i}/>)}</div>
                  <div className={styles.answerChoices}>{(round.options||[]).map(v=><button key={v} onClick={()=>chooseAnswer(v)}>{v} 格</button>)}</div>
                </div>}
                {gameId==="compare" && round.pair && <div className={styles.mathPair}>
                  {round.pair.map((n,i)=><button key={i} aria-label={n===Math.max(...round.pair!)?"更多":"更少"} onClick={()=>chooseAnswer(n)}>{displayGroups(n)}<small>{i===0?"左边":"右边"}</small></button>)}
                </div>}
                {gameId==="bonds" && round.pair && <div className={styles.bondStage}>
                  <div className={styles.bondTotal}><strong>一共 {round.pair[0]} 个</strong>{displayGroups(round.pair[0])}</div>
                  <div className={styles.bondBranches}><div>{displayGroups(round.pair[1])}<strong>{round.pair[1]}</strong></div><div><strong>？</strong><small>另一部分</small></div></div>
                  <div className={styles.answerChoices}>{(round.options||[]).map(n=><button key={n} onClick={()=>chooseAnswer(n)}>{n}</button>)}</div>
                </div>}
                {gameId === "rhythm" && (
                  <div className={styles.rhythmStage}>
                    <div className={styles.drum} data-playing={rhythmPlaying} key={beat}>{rhythmPlaying ? "🥁" : "🎵"}</div>
                    {round.rangeMax<=3?<div className={styles.beatDots}>{Array.from({length:3},(_,index)=><i key={index} className={index<beat?styles.beatOn:""}/>)}</div>:<p>{round.rangeMax>8?"听听每一小组鼓声，再合起来数。":"可以跟着鼓声轻轻拍手。"}</p>}
                    {stage === "action" && <button className={styles.listenButton} onClick={playRhythm} disabled={rhythmPlaying}>{rhythmPlaying ? "正在演奏……" : "▶ 听鼓声"}</button>}
                    {stage === "answer" && <><button className={styles.listenButton} onClick={playRhythm}>再听一次</button><div className={styles.answerChoices}>{(round.options||[]).map((answer) => <button key={answer} onClick={() => chooseAnswer(answer)}>{answer}</button>)}</div></>}
                  </div>
                )}

                {hint && <div className={styles.hintPanel}><span>💡 小提示</span><p>{hint}</p><button onClick={() => { if (gameId === "rhythm") playRhythm(); else { speak(hint); tone(460, 0.08); } }}>再听 / 再看一次</button></div>}
                {feedback && !hint && <p className={styles.feedback}>{feedback}</p>}
                <div className={styles.playActions}>
                  <button className={styles.skipButton} onClick={skipRound}>先跳过，休息一下</button>
                  <span>每一步都值得鼓励 ✿</span>
                </div>
              </>
            )}
          </section>
        </section>
      )}

      {(eyeReminder||resting)&&<div className={styles.eyeNotice} role="status" aria-live="polite"><div><strong>{resting?"🌿 休息一下":"🌿 已经探险30分钟啦！"}</strong><p>{resting?"看看远处，活动活动。准备好了再继续。":"让小眼睛休息一下，看看远处吧。你的游戏会留在这里。"}</p></div><div className={styles.continuousActions}>{!resting&&<button className={styles.endPractice} onClick={()=>setResting(true)}>休息一下</button>}<button className={styles.startButton} onClick={resumePractice}>{resting?"休息好了，继续":"继续探险"}</button></div></div>}
      {screen === "finish" && (
        <section className={styles.finishArea}>
          <div className={styles.finishCard}>
            <div className={styles.finishIllustration}>🏝️✨🐰</div>
            <span className={styles.eyebrow}>A LOVELY LITTLE JOURNEY</span>
            <h1>今天的探险完成啦！</h1>
            <p>你认真观察、动手尝试，还发现了新的数字秘密。</p>
            <div className={styles.finishStars}>⭐ ⭐ ⭐</div><p>本次已练习 {roundIndex} 题，随时都可以继续。</p>
            <button className={styles.startButton} onClick={goHome}>{lessonPhase ? "返回本课，继续课堂 →" : "回到数字乐园 →"}</button>
            <small>想继续玩的时候，我们再出发。</small>
          </div>
        </section>
      )}
    </div>
  );
}
