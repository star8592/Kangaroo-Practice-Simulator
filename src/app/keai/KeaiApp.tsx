"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./keai.module.css";

type GameId = "count" | "collect" | "path" | "detect" | "frames" | "rhythm";
type PlanTask = {
  id: string;
  gameId: GameId;
  title: string;
  goal: string;
  durationMinutes: number;
  rangeMax: number;
  direction?: "backward" | "forward";
  caregiverTip: string;
  order?: number;
};
type Plan = { stage: string; tasks: PlanTask[]; note: string };
type Round = {
  expected: number;
  rangeMax: number;
  objects: number;
  start?: number;
  direction?: "backward" | "forward";
  sequence?: number[];
  hiddenIndex?: number;
};
type Stage = "action" | "answer" | "complete";
function clockNow() { return Date.now(); }

const GAME_META: Array<{ id: GameId; icon: string; title: string; sub: string; color: string }> = [
  { id: "count", icon: "🍎", title: "点点数数", sub: "每个苹果，只数一次", color: "peach" },
  { id: "collect", icon: "🧺", title: "小小商店", sub: "按数量完成小订单", color: "mint" },
  { id: "path", icon: "🐇", title: "数字小路", sub: "向前走，也向后退", color: "blue" },
  { id: "detect", icon: "🔎", title: "数字侦探", sub: "找出藏起来的数字", color: "lilac" },
  { id: "frames", icon: "🧩", title: "数字积木", sub: "把数量放进格子里", color: "yellow" },
  { id: "rhythm", icon: "🥁", title: "节奏乐队", sub: "听一听，有几下？", color: "pink" },
];

const GAME_TIPS: Record<GameId, string> = {
  count: "让孩子自己点物品，不要替她报数；数完再问一共有几个。",
  collect: "拿错时先请她重新摆一排，再慢慢点数验证。",
  path: "从熟悉的数字开始，边走边数；不追求速度。",
  detect: "先从左到右读一遍，再看看哪个位置空了。",
  frames: "把每个格子看作一个位置，填好后再数一数。",
  rhythm: "听完再选，不需要抢答；可以请孩子轻轻跟着拍手。",
};

const DEFAULT_PLAN: Plan = {
  stage: "数感起步 · 1～5",
  note: "每天短时练习即可。完成质量比题量和速度更重要。",
  tasks: [
    { id: "count", gameId: "count", title: "苹果点点名", goal: "每个苹果只数一次，最后说出一共有几个。", durationMinutes: 3, rangeMax: 5, caregiverTip: GAME_TIPS.count },
    { id: "collect", gameId: "collect", title: "水果小订单", goal: "听到数量后，拿出一样多的水果。", durationMinutes: 3, rangeMax: 5, caregiverTip: GAME_TIPS.collect },
    { id: "path", gameId: "path", title: "小兔子倒着走", goal: "从熟悉的数字开始，向后退一步。", durationMinutes: 3, rangeMax: 5, direction: "backward", caregiverTip: GAME_TIPS.path },
  ],
};

function randomInt(min: number, max: number) {
  return min + Math.floor(Math.random() * (max - min + 1));
}
function shuffled<T>(values: T[]) {
  return [...values].sort(() => Math.random() - 0.5);
}
function answerChoices(answer: number, max: number) {
  const distractors = shuffled([...new Set([answer - 1, answer + 1, answer - 2, answer + 2].filter((n) => n >= 0 && n <= max))]).slice(0, 2);
  return shuffled([answer, ...distractors]);
}
function makeRound(gameId: GameId, rangeMax: number, direction?: "backward" | "forward"): Round {
  if (gameId === "count") {
    const expected = randomInt(1, Math.min(10, rangeMax));
    return { expected, rangeMax, objects: expected };
  }
  if (gameId === "collect") {
    const expected = randomInt(2, Math.min(10, rangeMax));
    return { expected, rangeMax, objects: 12 };
  }
  if (gameId === "path") {
    const dir = direction || (Math.random() < 0.72 ? "backward" : "forward");
    const start = dir === "backward" ? randomInt(2, Math.max(3, rangeMax)) : randomInt(1, Math.max(2, rangeMax - 1));
    return { expected: dir === "backward" ? start - 1 : start + 1, rangeMax, objects: 0, start, direction: dir };
  }
  if (gameId === "detect") {
    const length = Math.min(5, rangeMax);
    const start = randomInt(1, Math.max(1, rangeMax - length + 1));
    const sequence = Array.from({ length }, (_, index) => start + index);
    const hiddenIndex = randomInt(1, Math.max(1, length - 2));
    return { expected: sequence[hiddenIndex], rangeMax, objects: 0, sequence, hiddenIndex };
  }
  if (gameId === "frames") {
    return { expected: randomInt(1, Math.min(10, rangeMax)), rangeMax, objects: 10 };
  }
  return { expected: randomInt(1, Math.min(5, rangeMax)), rangeMax, objects: 0 };
}

function queueEvent(event: Record<string, unknown>) {
  try {
    const current = JSON.parse(localStorage.getItem("keai.pending.events") || "[]") as Record<string, unknown>[];
    localStorage.setItem("keai.pending.events", JSON.stringify([...current.slice(-40), event]));
  } catch {}
}
async function saveEvent(event: Record<string, unknown>) {
  try {
    const response = await fetch("/api/keai/events", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Keai-Client": "little-number-lab" },
      body: JSON.stringify(event),
      keepalive: true,
    });
    if (!response.ok) throw new Error("save failed");
    return true;
  } catch {
    queueEvent(event);
    return false;
  }
}
async function flushQueuedEvents() {
  try {
    const events = JSON.parse(localStorage.getItem("keai.pending.events") || "[]") as Record<string, unknown>[];
    if (!events.length) return;
    const remaining: Record<string, unknown>[] = [];
    for (const event of events) {
      try {
        const response = await fetch("/api/keai/events", { method: "POST", headers: { "Content-Type": "application/json", "X-Keai-Client": "little-number-lab" }, body: JSON.stringify(event) });
        if (!response.ok) remaining.push(event);
      } catch { remaining.push(event); }
    }
    localStorage.setItem("keai.pending.events", JSON.stringify(remaining));
  } catch {}
}

export default function KeaiApp() {
  const [plan, setPlan] = useState<Plan>(DEFAULT_PLAN);
  const [screen, setScreen] = useState<"home" | "play" | "finish">("home");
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
  const [syncState, setSyncState] = useState<"ready" | "saved" | "offline">("ready");
  const [accessReady, setAccessReady] = useState(false);
  const [accessRole, setAccessRole] = useState<string | null>(null);
  const [accessCode, setAccessCode] = useState("");
  const [accessError, setAccessError] = useState("");
  const [accessBusy, setAccessBusy] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const timerRefs = useRef<number[]>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/keai/access", { cache: "no-store" })
      .then((response) => response.ok ? response.json() as Promise<{ authenticated: boolean; role: string | null }> : null)
      .then((value) => { if (active && value?.authenticated && value.role) setAccessRole(value.role); })
      .catch(() => undefined)
      .finally(() => { if (active) setAccessReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!accessRole) return;
    let active = true;
    fetch("/api/keai/plan", { cache: "no-store" })
      .then((response) => response.ok ? response.json() as Promise<Plan> : null)
      .then((value) => { if (active && value?.tasks?.length) setPlan(value); })
      .catch(() => undefined);
    void flushQueuedEvents();
    const onOnline = () => { void flushQueuedEvents(); };
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
    };
  }, [accessRole]);

  useEffect(() => () => {
    timerRefs.current.forEach((timer) => window.clearTimeout(timer));
    audioRef.current?.close().catch(() => undefined);
  }, []);

  async function unlockPlay() {
    if (!accessCode.trim() || accessBusy) return;
    setAccessBusy(true);
    setAccessError("");
    try {
      const response = await fetch("/api/keai/access", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Keai-Client": "little-number-lab" },
        body: JSON.stringify({ code: accessCode.trim() }),
      });
      const value = await response.json() as { authenticated?: boolean; role?: string; error?: string };
      if (!response.ok || !value.authenticated || !value.role) {
        throw new Error(value.error || "访问码不正确");
      }
      setAccessRole(value.role);
      setAccessCode("");
    } catch {
      setAccessError("访问码不正确，或暂时无法连接学习档案。请大人检查后再试。");
    } finally {
      setAccessBusy(false);
    }
  }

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
    if (!soundEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "zh-CN";
      utterance.rate = 0.88;
      utterance.pitch = 1.04;
      window.speechSynthesis.speak(utterance);
    } catch {}
  }

  function beginRound(nextTask: PlanTask, nextIndex: number) {
    const nextRound = makeRound(nextTask.gameId, nextTask.rangeMax, nextTask.direction);
    setRound(nextRound);
    setRoundIndex(nextIndex);
    setStage(nextTask.gameId === "path" || nextTask.gameId === "detect" ? "answer" : "action");
    setPicked([]);
    setTapped([]);
    setWrongAnswers([]);
    setAttempts(1);
    setHintLevel(0);
    setFeedback("");
    setBeat(0);
    setRhythmPlaying(false);
    setStartedAt(clockNow());
  }

  function beginTask(nextTask: PlanTask) {
    tone(660, 0.12);
    const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "keai-" + clockNow();
    setSessionId(id);
    setTask(nextTask);
    setGameId(nextTask.gameId);
    beginRound(nextTask, 1);
    setScreen("play");
    speak(nextTask.goal);
  }

  async function recordRound(answer: number | null, interactionCount: number, skipped = false) {
    if (!round) return;
    const payload = {
      sessionId,
      gameId,
      expected: round.expected,
      answer,
      attempts,
      hintLevel,
      durationMs: Math.max(0, clockNow() - startedAt),
      interactionCount,
      wrongAnswers,
      skipped,
    };
    const saved = await saveEvent(payload);
    setSyncState(saved ? "saved" : "offline");
  }

  function complete(answer: number, interactionCount: number) {
    if (!round || stage === "complete") return;
    setStage("complete");
    setFeedback("找到了！你用自己的办法发现了答案。");
    tone(660, 0.12);
    window.setTimeout(() => tone(820, 0.18), 100);
    speak("找到了，真不错！");
    void recordRound(answer, interactionCount);
  }

  function retry(answer: number, message: string) {
    if (stage === "complete") return;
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

  function checkCollection() {
    if (!round || stage !== "action") return;
    if (picked.length === round.expected) complete(picked.length, picked.length);
    else retry(picked.length, picked.length < round.expected ? "篮子里好像还少几个，再数一数。" : "篮子里好像多了一些，拿回几个试试。");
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
      setFeedback("苹果都点过啦！现在想一想，一共有几个？");
      speak("苹果都点过啦，一共有几个？");
    }
  }

  function togglePicked(index: number, maximum: number) {
    if (stage !== "action") return;
    setPicked((current) => {
      const next = current.includes(index) ? current.filter((item) => item !== index) : current.length < maximum ? [...current, index] : current;
      tone(next.length > current.length ? 500 : 300, 0.07);
      return next;
    });
  }

  function playRhythm() {
    if (!round || rhythmPlaying || stage !== "action") return;
    setRhythmPlaying(true);
    setBeat(0);
    setFeedback("听一听鼓声……");
    speak("仔细听一听");
    const count = round.expected;
    for (let index = 0; index < count; index += 1) {
      const timer = window.setTimeout(() => {
        tone(350, 0.16, "triangle");
        setBeat(index + 1);
      }, index * 650 + 250);
      timerRefs.current.push(timer);
    }
    const finishTimer = window.setTimeout(() => {
      setRhythmPlaying(false);
      setStage("answer");
      setFeedback("听完啦！有几下鼓声？");
      speak("有几下鼓声？");
    }, count * 650 + 450);
    timerRefs.current.push(finishTimer);
  }

  function skipRound() {
    if (!round || stage === "complete") return;
    setStage("complete");
    setFeedback("我们先休息一下，下一次再来探索。");
    void recordRound(null, tapped.length + picked.length, true);
  }

  function nextRound() {
    if (roundIndex >= 3) {
      setScreen("finish");
      tone(740, 0.2);
      speak("今天的探险完成啦！");
      return;
    }
    beginRound(task, roundIndex + 1);
  }

  function goHome() {
    timerRefs.current.forEach((timer) => window.clearTimeout(timer));
    timerRefs.current = [];
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setScreen("home");
    setRound(null);
    setRhythmPlaying(false);
  }

  function fullscreen() {
    const element = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    if (element.requestFullscreen) void element.requestFullscreen().catch(() => undefined);
    else element.webkitRequestFullscreen?.();
  }

  const game = GAME_META.find((item) => item.id === gameId) || GAME_META[0];
  const hint = wrongAnswers.length
    ? gameId === "path" ? "从小兔子站着的数字开始，向后退一格。" :
      gameId === "detect" ? "从左往右读一遍，想想中间应该接哪个数字。" :
      gameId === "count" ? "每个苹果只点一次，可以从左边开始慢慢数。" :
      gameId === "collect" ? "把篮子里的水果排成一排，再一个一个点数。" :
      gameId === "frames" ? "每个格子放一个积木，填好以后再数一遍。" :
      "可以再听一次鼓声，不用着急。"
    : "";

  if (!accessReady) {
    return <section className={styles.unlockScreen}><div className={styles.unlockCard}><span className={styles.unlockIcon}>🌱</span><h1>正在打开数字乐园</h1><p>马上就好，我们先准备今天的小冒险。</p></div></section>;
  }

  if (!accessRole) {
    return (
      <section className={styles.unlockScreen}>
        <section className={styles.unlockCard}>
          <span className={styles.unlockIcon}>🔐</span>
          <span className={styles.unlockEyebrow}>A LITTLE ADULT CHECK-IN</span>
          <h1>请先由大人打开数字乐园</h1>
          <p>请阿姨、家长或老师输入专属访问码。解锁后，这台设备就能安全记录可爱的学习过程。</p>
          <form className={styles.unlockForm} onSubmit={(event) => { event.preventDefault(); void unlockPlay(); }}>
            <label htmlFor="keai-adult-code">成人访问码</label>
            <input id="keai-adult-code" className={styles.unlockInput} type="password" autoComplete="one-time-code" value={accessCode} onChange={(event) => setAccessCode(event.target.value)} placeholder="请输入专属访问码" />
            {accessError && <p className={styles.unlockError} role="alert">{accessError}</p>}
            <button className={styles.unlockButton} type="submit" disabled={accessBusy || !accessCode.trim()}>{accessBusy ? "正在解锁……" : "解锁游戏 →"}</button>
          </form>
          <a className={styles.unlockAdminLink} href="/keai/dashboard">大人管理入口</a>
        </section>
      </section>
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.ambientOne} />
      <div className={styles.ambientTwo} />
      <header className={styles.topbar}>
        <a className={styles.brand} href="/keai/" aria-label="小小数字探险家首页">
          <span className={styles.brandMark}>✿</span>
          <span><strong>小小数字探险家</strong><small>LITTLE NUMBER LAB</small></span>
        </a>
        <div className={styles.topActions}>
          <button className={styles.soundButton} onClick={() => { setSoundEnabled((value) => !value); if (!soundEnabled) tone(560, 0.1); }} aria-pressed={soundEnabled}>
            {soundEnabled ? "🔊 声音开" : "🔇 声音关"}
          </button>
          <button className={styles.adultLink} onClick={() => { window.location.href = "/keai/dashboard"; }}>大人入口 ↗</button>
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
              <div className={styles.heroNote}><span>✦</span> 慢慢来，每一步都算数</div>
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

          <section className={styles.dailySection}>
            <div className={styles.sectionHeading}>
              <div><span className={styles.eyebrow}>A LITTLE PLAN FOR TODAY</span><h2>今天的三个小任务</h2></div>
              <span className={styles.stagePill}>{plan.stage}</span>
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
            <p className={styles.dailyNote}>☁ {plan.note}</p>
          </section>

          <section className={styles.gameSection}>
            <div className={styles.sectionHeading}>
              <div><span className={styles.eyebrow}>CHOOSE YOUR ADVENTURE</span><h2>还想玩点什么？</h2></div>
              <span className={styles.sideNote}>六种数学小冒险</span>
            </div>
            <div className={styles.gameGrid}>
              {GAME_META.map((item) => (
                <button key={item.id} className={styles.gameCard + " " + styles[item.color]} onClick={() => beginTask({
                  id: "free-" + item.id, gameId: item.id, title: item.title, goal: item.sub,
                  durationMinutes: 3, rangeMax: item.id === "detect" ? 10 : 5, caregiverTip: GAME_TIPS[item.id],
                  direction: item.id === "path" ? "backward" : undefined,
                })}>
                  <span className={styles.gameIcon}>{item.icon}</span>
                  <span className={styles.gameText}><strong>{item.title}</strong><small>{item.sub}</small></span>
                  <span className={styles.gameArrow}>↗</span>
                </button>
              ))}
            </div>
          </section>
          <footer className={styles.homeFooter}>Little Number Lab · 和数字做朋友</footer>
        </section>
      )}

      {screen === "play" && round && (
        <section className={styles.playArea}>
          <div className={styles.playTop}>
            <button className={styles.backButton} onClick={goHome}>← 回到乐园</button>
            <div className={styles.progressWrap}>
              <span>小冒险 {roundIndex} / 3</span>
              <div className={styles.progressTrack}><i style={{ width: ((roundIndex - 1) / 3 * 100) + "%" }} /></div>
            </div>
            <span className={styles.playGameTag}>{game.icon} {game.title}</span>
          </div>

          <section className={styles.playCard}>
            <div className={styles.playCardTop}>
              <span className={styles.playEyebrow}>LET'S EXPLORE</span>
              <span className={styles.softBadge}>不着急，慢慢来</span>
            </div>
            <h1 className={styles.prompt}>
              {gameId === "count" ? stage === "action" ? "点一点每个苹果" : "一共有几个苹果？" :
                gameId === "collect" ? "请给小兔子拿出" :
                gameId === "path" ? "小兔子再走一步，会到哪里？" :
                gameId === "detect" ? "哪个数字躲起来了？" :
                gameId === "frames" ? "把积木放进格子里" :
                stage === "action" ? "听一听，有几下鼓声？" : "你听到了几下？"}
              {gameId === "collect" && <strong className={styles.targetNumber}>{round.expected}</strong>}
              {gameId === "frames" && <strong className={styles.targetNumber}>{round.expected}</strong>}
              {gameId === "collect" && <span>个水果</span>}
              {gameId === "frames" && <span>个积木</span>}
            </h1>

            {stage === "complete" ? (
              <div className={styles.successPanel}>
                <div className={styles.successArt}>🌟</div>
                <h2>{feedback.includes("休息") ? "休息一下也很好" : "发现啦！真棒！"}</h2>
                <p>{feedback}</p>
                <div className={styles.successStars}>✦  ✧  ✦</div>
                <button className={styles.startButton} onClick={nextRound}>{roundIndex >= 3 ? "完成今天的小冒险" : "再来一个小挑战 →"}</button>
                <small>{syncState === "saved" ? "学习记录已保存" : syncState === "offline" ? "网络恢复后会自动补交记录" : "正在保存学习记录"}</small>
              </div>
            ) : (
              <>
                {gameId === "count" && (
                  <div className={styles.appleStage}>
                    <div className={styles.objectRow}>
                      {Array.from({ length: round.objects }, (_, index) => (
                        <button key={index} className={styles.appleObject + (tapped.includes(index) ? " " + styles.tappedObject : "")} onClick={() => tapObject(index)} aria-label={"点第" + (index + 1) + "个苹果"} disabled={tapped.includes(index)}>
                          <span>🍎</span>{tapped.includes(index) && <b>{tapped.indexOf(index) + 1}</b>}
                        </button>
                      ))}
                    </div>
                    <div className={styles.tapCounter}><span>已经点了</span><strong>{tapped.length}</strong><span>个</span></div>
                    {stage === "answer" && <div className={styles.answerChoices}>{answerChoices(round.expected, round.rangeMax).map((answer) => <button key={answer} onClick={() => chooseAnswer(answer, tapped.length)}>{answer}</button>)}</div>}
                  </div>
                )}

                {gameId === "collect" && (
                  <div className={styles.shopStage}>
                    <div className={styles.supplyRow}>
                      {Array.from({ length: round.objects }, (_, index) => (
                        <button key={index} className={styles.fruitObject + (picked.includes(index) ? " " + styles.fruitPicked : "")} onClick={() => togglePicked(index, round.objects)} disabled={stage !== "action" || (picked.length >= round.expected && !picked.includes(index))} aria-label={"选择第" + (index + 1) + "个草莓"}>
                          🍓
                        </button>
                      ))}
                    </div>
                    <div className={styles.basketArea}>
                      <div className={styles.basketEmoji}>🧺</div>
                      <div className={styles.basketItems}>{picked.map((item) => <span key={item}>🍓</span>)}</div>
                      <div className={styles.basketCount}>篮子里有 <strong>{picked.length}</strong> 个</div>
                    </div>
                    <button className={styles.checkButton} onClick={checkCollection}>装好了！</button>
                  </div>
                )}

                {gameId === "path" && (
                  <div className={styles.pathStage}>
                    <div className={styles.pathDirection}>{round.direction === "backward" ? "🐇 小兔子向后退一步" : "🐇 小兔子向前走一步"}</div>
                    <div className={styles.numberPath}>
                      {Array.from({ length: round.rangeMax + 1 }, (_, number) => (
                        <div key={number} className={styles.pathCell + (number === round.start ? " " + styles.pathCurrent : "")}>
                          {number === round.start && <span className={styles.pathBunny}>🐇</span>}
                          <b>{number}</b>
                        </div>
                      ))}
                    </div>
                    <div className={styles.answerPrompt}>下一步会踩在哪个数字上？</div>
                    <div className={styles.answerChoices}>
                      {answerChoices(round.expected, round.rangeMax).map((answer) => <button key={answer} onClick={() => chooseAnswer(answer)}>{answer}</button>)}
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
                      {answerChoices(round.expected, round.rangeMax).map((answer) => <button key={answer} onClick={() => chooseAnswer(answer)}>{answer}</button>)}
                    </div>
                  </div>
                )}

                {gameId === "frames" && (
                  <div className={styles.framesStage}>
                    <div className={styles.tenFrame}>
                      {Array.from({ length: 10 }, (_, index) => (
                        <button key={index} className={styles.frameCell + (picked.includes(index) ? " " + styles.frameFilled : "")} onClick={() => togglePicked(index, 10)} aria-label={"第" + (index + 1) + "格"}>
                          {picked.includes(index) ? "✦" : ""}
                        </button>
                      ))}
                    </div>
                    <div className={styles.frameCount}>已经放好 <strong>{picked.length}</strong> 个积木</div>
                    <button className={styles.checkButton} onClick={checkFrame}>放好了！</button>
                  </div>
                )}

                {gameId === "rhythm" && (
                  <div className={styles.rhythmStage}>
                    <div className={styles.drum} data-playing={rhythmPlaying}>{rhythmPlaying ? "🥁" : "🎵"}</div>
                    <div className={styles.beatDots}>{Array.from({ length: Math.max(5, round.expected) }, (_, index) => <i key={index} className={index < beat ? styles.beatOn : ""} />)}</div>
                    {stage === "action" && <button className={styles.listenButton} onClick={playRhythm} disabled={rhythmPlaying}>{rhythmPlaying ? "正在演奏……" : "▶ 听鼓声"}</button>}
                    {stage === "answer" && <div className={styles.answerChoices}>{answerChoices(round.expected, 5).map((answer) => <button key={answer} onClick={() => chooseAnswer(answer)}>{answer}</button>)}</div>}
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

      {screen === "finish" && (
        <section className={styles.finishArea}>
          <div className={styles.finishCard}>
            <div className={styles.finishIllustration}>🏝️✨🐰</div>
            <span className={styles.eyebrow}>A LOVELY LITTLE JOURNEY</span>
            <h1>今天的探险完成啦！</h1>
            <p>你认真观察、动手尝试，还发现了新的数字秘密。</p>
            <div className={styles.finishStars}>⭐ ⭐ ⭐</div>
            <button className={styles.startButton} onClick={goHome}>回到数字乐园 →</button>
            <small>想继续玩的时候，我们再出发。</small>
          </div>
        </section>
      )}
    </div>
  );
}
