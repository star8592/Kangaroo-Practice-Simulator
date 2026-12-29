"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./dashboard.module.css";
import { LESSONS, lessonSessionLabel } from "./lesson-content";
import KeaiLessonStats, { type GameStats } from "./KeaiLessonStats";

type Role = "caregiver" | "parent" | "teacher";
type Skill = {
  gameId: string; gameTitle: string; skillId: string; skillLabel: string;
  rounds: number; independent: number; assisted: number; skipped: number; maxRange?: number; practiceDays?: number;
  independentRate: number | null; errorCount: number; lastPlayedAt: number | null;
};
type Recent = {
  id: string; gameId: string; gameTitle: string; skillLabel?: string; expected?: number;
  answer?: number | null; correct: boolean; independent?: boolean; assisted?: boolean;
  skipped: boolean; attempts?: number; hintLevel?: number; durationMs?: number; rangeMax?: number; direction?: string | null; sequenceLength?: number;
  errorType?: string | null; errorLabel?: string | null; createdAt: number;
  responseTimesMs?: number[];
  sessionId?: string; materialId?: string | null; arrangement?: string | null;
  frameMode?: string | null; totalCount?: number | null; visibleCount?: number | null;
  reviewOfSessionId?: string | null; reviewDayOffset?: number | null; actualDelayDays?: number | null;
};
type Task = {
  id: string; gameId: string; title: string; goal: string; durationMinutes: number;
  rangeMax: number; caregiverTip: string; order: number;
  materialId?: string; arrangement?: string; frameMode?: string;
  reviewOfSessionId?: string; reviewDayOffset?: number;
};
type Retention = {
  pending: number; attempts: number; completed: number; retained: number;
  assisted: number; skipped: number; late: number; onSchedule: number; independentRate: number | null;
};
type Dashboard = {
  role: Role; childLabel: string; asOf: number;
  summary: {
    totalRounds: number; todayRounds?: number; weekRounds?: number;
    independentRounds?: number; assistedRounds?: number; skippedRounds?: number;
    independentRate?: number | null; todayGames?: number; todayGameIds?: string[]; todayReviewKeys?: string[];
  };
  dailyPlan: { stage: string; tasks: Task[]; note: string };
  recent: Recent[];
  lessonGameStats?: GameStats[];
  activityGameStats?: GameStats[] | null;
  skills?: Skill[];
  trend?: Array<{ date: string; rounds: number; independent: number }>;
  errors?: Array<{ id: string; label: string; count: number }>;
  evidence?: Recent[];
  retention?: Retention;
  retentionEvidence?: Recent[];
  settings?: { rangeLimit: "auto" | "3" | "4" | "5" | "10"; pathDirection: "backward" | "forward" };
};

const ROLE_LABEL: Record<Role, string> = {
  caregiver: "阿姨 · 日常陪练",
  parent: "家长 · 成长观察",
  teacher: "老师 · 教学分析",
};
const ROLE_HINT: Record<Role, string> = {
  caregiver: "查看今天玩什么、怎样陪伴，以及今天完成了哪些活动。",
  parent: "了解近期学习进展、能力变化和家庭陪伴建议。",
  teacher: "查看任务级证据、错误类型、提示依赖与阶段调整依据。",
};
const EMPTY_LABEL = "尚未建立基线";

function percent(value: number | null) {
  return value === null ? "待观察" : Math.round(value * 100) + "%";
}
function timeLabel(value: number) {
  return new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai" }).format(value);
}
function duration(value: number) {
  if (!value) return "—";
  return value < 60_000 ? Math.max(1, Math.round(value / 1000)) + "秒" : Math.round(value / 60_000) + "分钟";
}
function responseTrace(values?: number[]) {
  if (!values?.length) return "—";
  return values.map((value, index) => {
    const interval = index === 0 ? value : Math.max(0, value - (values[index - 1] ?? 0));
    return (index === 0 ? "" : "+") + (interval / 1000).toFixed(1) + "秒";
  }).join(" → ");
}
function materialLabel(value?: string | null) {
  const labels: Record<string, string> = { apple: "苹果", duck: "小鸭子", flower: "小花", star: "星星", strawberry: "草莓", orange: "橘子", banana: "香蕉", pear: "梨子", grape: "葡萄", toy: "小玩具", block: "积木", shell: "贝壳" };
  return value ? labels[value] || value : "—";
}
function arrangementLabel(value?: string | null) {
  const labels: Record<string, string> = { row: "横排", cluster: "成组", scattered: "散放", circle: "环形", vertical: "竖排", "five-frame-standard": "五格阵摆放", "five-frame-hidden": "五格阵遮挡" };
  return value ? labels[value] || value : "—";
}

export default function KeaiDashboard() {
  const [role, setRole] = useState<Role>("caregiver");
  const [data, setData] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [rangeLimit, setRangeLimit] = useState<"auto" | "3" | "4" | "5" | "10">("auto");
  const [pathDirection, setPathDirection] = useState<"backward" | "forward">("forward");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [allowedRoles, setAllowedRoles] = useState<Role[]>([]);
  const [accessType, setAccessType] = useState("none");
  const [accessToken, setAccessToken] = useState("");
  const [accessMessage, setAccessMessage] = useState("");
  const [accessBusy, setAccessBusy] = useState(false);
  const [shareRole, setShareRole] = useState<"caregiver" | "teacher">("caregiver");
  const [shareToken, setShareToken] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [shareBusy, setShareBusy] = useState(false);

  const loadDashboard = useCallback(async (nextRole: Role) => {
    const response = await fetch("/api/keai/dashboard?role=" + nextRole, { cache: "no-store" });
    if (!response.ok) {
      setData(null);
      if (response.status === 403) setAccessMessage("当前授权不包含这个查看视角。");
      return;
    }
    const value = await response.json() as Dashboard;
    setData(value);
    if (value.settings) { setRangeLimit(value.settings.rangeLimit); setPathDirection(value.settings.pathDirection); }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/keai/access/status", { cache: "no-store" });
        const status = response.ok
          ? await response.json() as { roles?: Role[]; accessType?: string }
          : { roles: [], accessType: "none" };
        if (!active) return;
        const roles = (status.roles || []).filter((item) => ["caregiver", "parent", "teacher"].includes(item));
        setAllowedRoles(roles);
        setAccessType(status.accessType || "none");
        const initial: Role = roles.includes("parent") ? "parent"
          : roles.includes("caregiver") ? "caregiver"
          : roles.includes("teacher") ? "teacher" : "caregiver";
        setRole(initial);
        if (roles.includes(initial)) await loadDashboard(initial);
      } catch {
        if (active) setAccessMessage("无法确认当前授权，请刷新后重试。");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [loadDashboard]);

  async function redeemAccess() {
    setAccessBusy(true);
    setAccessMessage("");
    try {
      const response = await fetch("/api/keai/access/redeem", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: accessToken }),
      });
      const value = await response.json() as { error?: string; role?: Role };
      if (!response.ok || !value.role) { setAccessMessage(value.error || "授权验证失败"); return; }
      setAccessToken("");
      const statusResponse = await fetch("/api/keai/access/status", { cache: "no-store" });
      const status = await statusResponse.json() as { roles?: Role[]; accessType?: string };
      const roles = status.roles || [value.role];
      setAllowedRoles(roles);
      setAccessType(status.accessType || "shared");
      setRole(value.role);
      setAccessMessage("授权成功。当前可查看：" + (value.role === "caregiver" ? "阿姨陪练视图" : "老师教学视图"));
      await loadDashboard(value.role);
    } catch {
      setAccessMessage("网络异常，授权未完成。");
    } finally {
      setAccessBusy(false);
    }
  }

  async function createShare(nextRole: "caregiver" | "teacher") {
    setShareBusy(true);
    setShareMessage("");
    setShareToken("");
    try {
      const response = await fetch("/api/keai/access/invite", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const value = await response.json() as { error?: string; token?: string };
      if (!response.ok || !value.token) { setShareMessage(value.error || "授权码生成失败"); return; }
      setShareRole(nextRole);
      setShareToken(value.token);
      setShareMessage("授权码7天有效，只分享给对应的陪练人员；家长可随时撤销全部旧授权。");
    } catch {
      setShareMessage("网络异常，授权码未生成。");
    } finally {
      setShareBusy(false);
    }
  }

  async function revokeShares() {
    setShareBusy(true);
    setShareMessage("");
    try {
      const response = await fetch("/api/keai/access/revoke", { method: "POST" });
      const value = await response.json() as { error?: string; message?: string };
      if (!response.ok) { setShareMessage(value.error || "撤销失败"); return; }
      setShareToken("");
      setShareMessage(value.message || "旧授权已撤销。");
      const statusResponse = await fetch("/api/keai/access/status", { cache: "no-store" });
      const status = await statusResponse.json() as { roles?: Role[] };
      const roles = status.roles || [];
      setAllowedRoles(roles);
      if (!roles.includes(role)) {
        const nextRole: Role = roles.includes("parent") ? "parent" : "caregiver";
        setRole(nextRole);
        if (roles.includes(nextRole)) await loadDashboard(nextRole);
      }
    } catch {
      setShareMessage("网络异常，撤销未完成。");
    } finally {
      setShareBusy(false);
    }
  }

  async function copyShareToken() {
    try {
      await navigator.clipboard.writeText(shareToken);
      setShareMessage("授权码已复制，请通过可信渠道发送给对应人员。");
    } catch {
      setShareMessage("请手动复制下方授权码，并通过可信渠道发送。");
    }
  }

  async function saveTeachingSettings() {
    setSettingsBusy(true);
    setSettingsMessage("");
    try {
      const response = await fetch("/api/keai/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rangeLimit, pathDirection }),
      });
      const value = await response.json() as { error?: string };
      if (!response.ok) { setSettingsMessage(value.error || "保存失败"); return; }
      setSettingsMessage("教学设置已保存；孩子端下次打开任务时生效。");
      await loadDashboard(role);
    } catch {
      setSettingsMessage("网络异常，设置未保存。");
    } finally {
      setSettingsBusy(false);
    }
  }

  const tasks = data?.dailyPlan.tasks || [];
  const todayDone = new Set(data?.summary.todayGameIds || []);
  const todayReviewDone = new Set(data?.summary.todayReviewKeys || []);

  return (
    <div className={styles.root} data-keai-layout="dashboard">
      <header className={styles.header}>
        <a href="/keai/" className={styles.brand}><span>✿</span><strong>可爱数学成长中心</strong><small>LITTLE NUMBER LAB</small></a>
        <div className={styles.headerActions}>
          <a href="/keai/curriculum" className={styles.backLink}>课程地图</a>
          <div className={styles.viewSwitch} aria-label="切换查看视角">
            {allowedRoles.map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={role === view}
                className={role === view ? styles.viewActive : ""}
                onClick={() => { setRole(view); void loadDashboard(view); }}
              >
                {view === "caregiver" ? "阿姨" : view === "parent" ? "家长" : "老师"}
              </button>
            ))}
          </div>
        </div>
      </header>

      {loading ? <section className={styles.loading}>正在打开学习档案……</section> : !data ? (
        <section className={styles.loginWrap}>
          <div className={styles.loginCard}>
            <div className={styles.loginIcon}>✿</div>
            <span className={styles.eyebrow}>PRIVATE LEARNING RECORD</span>
            <h1>打开可爱的学习档案</h1>
            <p>{accessType === "guest"
              ? "当前是临时体验档案。若要查看可爱的正式学习记录，请登录家长账号，或输入家长分享给你的陪练/教师授权码。"
              : "请先登录家长账号，或输入家长分享给你的陪练/教师授权码。"}</p>
            <form onSubmit={(event) => { event.preventDefault(); void redeemAccess(); }}>
              <label htmlFor="keai-share-token">陪练 / 教师授权码</label>
              <textarea id="keai-share-token" value={accessToken} onChange={(event) => setAccessToken(event.target.value)} placeholder="粘贴家长分享的授权码" rows={3} />
              <button type="submit" disabled={accessBusy || accessToken.trim().length < 40}>{accessBusy ? "验证中……" : "验证并打开档案"}</button>
              {accessMessage && <p className={styles.error}>{accessMessage}</p>}
            </form>
            <div className={styles.loginFoot}><a href="/login?next=%2Fkeai%2Fdashboard">家长登录</a> · <a href="/keai">返回孩子端</a></div>
          </div>
        </section>
      ) : (
        <section className={styles.main}>
          {accessType === "guest" && (
            <section className={styles.accessPanel}>
              <strong>临时体验档案</strong>
              <span>当前记录只属于此临时会话，不会显示可爱的家庭学习数据。输入家长分享的陪练或教师授权码即可切换到相应档案。</span>
              <form onSubmit={(event) => { event.preventDefault(); void redeemAccess(); }}>
                <input value={accessToken} onChange={(event) => setAccessToken(event.target.value)} aria-label="陪练或教师授权码" placeholder="粘贴家长分享的陪练或教师授权码" />
                <button type="submit" disabled={accessBusy || accessToken.trim().length < 40}>{accessBusy ? "验证中……" : "验证授权"}</button>
              </form>
              {accessMessage && <small>{accessMessage}</small>}
            </section>
          )}
          <section className={styles.hero}>
            <div>
              <span className={styles.eyebrow}>KEAI'S LEARNING JOURNEY</span>
              <h1>可爱的数学成长档案</h1>
              <p>{ROLE_HINT[role]}</p>
            </div>
            <div className={styles.dashboardHeroActions}><span className={styles.rolePill}>{ROLE_LABEL[role]}</span><a className={styles.statsShortcut} href="#lesson-statistics">每课游戏统计 ↓</a></div>
          </section>



          {role === "caregiver" && (
            <>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><h2>每课家庭陪练</h2><p>选择老师本次实际讲过的课程，而不是按年龄自动往后练。</p></div></div>
                <div className={styles.taskGrid}>{LESSONS.map(lesson=><article key={lesson.id} className={styles.taskCard}><h3>{lesson.icon} 第{Number(lesson.id)}课 · {lesson.title}</h3><p>{lesson.homework[0]}</p><a href={"/keai?lesson="+lesson.id+"&view=homework"}>查看本课全部作业与游戏</a></article>)}</div>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>TODAY'S LITTLE PLAN</span><h2>今天的陪练任务</h2></div><span className={styles.stage}>{data.dailyPlan.stage}</span></div>
                <div className={styles.taskGrid}>
                  {tasks.map((task) => (
                    <article className={styles.taskCard} key={task.id}>
                      <div className={styles.taskTop}><span>0{task.order}</span><b>{task.durationMinutes} 分钟</b></div>
                      <h3>{task.title}</h3>
                      {task.reviewDayOffset && <div className={styles.reviewBadge}>小小回忆 · 第{task.reviewDayOffset}天</div>}
                      <p>{task.goal}</p>
                      <div className={styles.tip}><strong>陪练小提示</strong><span>{task.caregiverTip}</span></div>
                      <div className={styles.taskStatus}>{(task.reviewOfSessionId && task.reviewDayOffset
                        ? todayReviewDone.has(`${task.reviewOfSessionId}:${task.reviewDayOffset}`)
                        : todayDone.has(task.gameId)) ? "✓ 今天已有完成记录" : "○ 等待今天探索"}</div>
                      <a href="/keai/">去玩这个游戏 →</a>
                    </article>
                  ))}
                </div>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>TODAY AT A GLANCE</span><h2>今天的活动</h2></div></div>
                <div className={styles.metricGrid}>
                  <article><span>今天的游戏回合</span><strong>{data.summary.todayRounds ?? 0}</strong></article>
                  <article><span>今天涉及的游戏</span><strong>{data.summary.todayGames ?? 0} <small>/ 6</small></strong></article>
                  <article><span>累计练习回合</span><strong>{data.summary.totalRounds}</strong></article>
                </div>
                <div className={styles.recentCard}>
                  <h3>最近的游戏记录</h3>
                  {data.recent.length ? data.recent.map((item) => <div className={styles.recentRow} key={item.id}><span>{item.gameTitle}</span><span>{item.skipped ? "已跳过" : item.correct ? item.independent ? "独立完成" : "提示后完成" : "未完成"}</span><small>{timeLabel(item.createdAt)}</small></div>) : <p className={styles.empty}>还没有游戏记录。今天陪可爱玩第一个小游戏吧。</p>}
                </div>
              </section>
            </>
          )}

          {role === "parent" && (
            <>
              <section className={styles.metricGrid}>
                <article><span>累计练习回合</span><strong>{data.summary.totalRounds}</strong></article>
                <article><span>最近七天练习</span><strong>{data.summary.weekRounds ?? 0}</strong></article>
                <article><span>独立完成次数</span><strong>{data.summary.independentRounds ?? 0}</strong></article>
                <article><span>首次独立完成占比</span><strong>{percent(data.summary.independentRate ?? null)}</strong></article>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>FAMILY ACCESS</span><h2>家庭协作授权</h2></div></div>
                <div className={styles.accessPanel}>
                  <span>阿姨只看每日任务和陪练提示；老师可看详细能力证据并调整教学设置。授权码7天有效，家长可随时撤销此前分享的全部授权。</span>
                  <div className={styles.accessActions}>
                    <button type="button" disabled={shareBusy} onClick={() => void createShare("caregiver")}>生成阿姨陪练授权码</button>
                    <button type="button" disabled={shareBusy} onClick={() => void createShare("teacher")}>生成老师教学授权码</button>
                    <button type="button" className={styles.revokeButton} disabled={shareBusy} onClick={() => void revokeShares()}>撤销旧授权</button>
                  </div>
                  {shareToken && (
                    <div className={styles.shareToken}>
                      <strong>{shareRole === "caregiver" ? "阿姨陪练授权码" : "老师教学授权码"}</strong>
                      <textarea readOnly value={shareToken} rows={3} aria-label="生成的授权码" />
                      <button type="button" onClick={() => void copyShareToken()}>复制授权码</button>
                    </div>
                  )}
                  {shareMessage && <small>{shareMessage}</small>}
                </div>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>SKILL DEVELOPMENT</span><h2>正在发展的数学能力</h2></div></div>
                <div className={styles.skillGrid}>
                  {(data.skills || []).map((skill) => (
                    <article className={styles.skillCard} key={skill.skillId}>
                      <div className={styles.skillHead}><strong>{skill.skillLabel}</strong><span>{skill.rounds ? percent(skill.independentRate) : EMPTY_LABEL}</span></div>
                      <div className={styles.bar}><i style={{ width: (skill.independentRate === null ? 0 : skill.independentRate * 100) + "%" }} /></div>
                      <p>{skill.rounds ? "记录 " + skill.rounds + " 回合 · 独立 " + skill.independent + " 次 · 提示后 " + skill.assisted + " 次" : "还没有足够的练习记录，先通过游戏建立观察基线。"}</p>
                    </article>
                  ))}
                </div>
                <p className={styles.note}>这里的比例只反映当前记录中的独立完成情况，不是标准化能力分数，也不用于与其他孩子排名。</p>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>DELAYED RETENTION</span><h2>隔日保持与迁移</h2></div></div>
                <div className={styles.metricGrid}>
                  <article><span>待复测任务</span><strong>{data.retention?.pending ?? 0}</strong></article>
                  <article><span>已完成复测</span><strong>{data.retention?.completed ?? 0}</strong></article>
                  <article><span>独立保持次数</span><strong>{data.retention?.retained ?? 0}</strong></article>
                  <article><span>独立保持率</span><strong>{percent(data.retention?.independentRate ?? null)}</strong></article>
                </div>
                <p className={styles.note}>系统会在初次练习后第2天、第3天换一种物品和摆法进行轻量回忆。提示后完成会单独记录，不等同于独立保持；没有复测记录时显示“待观察”。</p>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>LAST 7 DAYS</span><h2>每周练习节奏</h2></div></div>
                <div className={styles.trend}>
                  {(data.trend || []).map((item) => <div className={styles.trendDay} key={item.date}><div className={styles.trendBars}><i style={{ height: Math.max(4, item.rounds * 14) + "px" }} /><b style={{ height: Math.max(4, item.independent * 14) + "px" }} /></div><small>{item.date}</small><span>{item.rounds} 回合</span></div>)}
                </div>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>FAMILY NOTES</span><h2>家庭陪伴建议</h2></div></div>
                <div className={styles.adviceGrid}>
                  <article><span>01</span><strong>每天短一点</strong><p>每次3～5分钟即可，孩子愿意继续时再多玩一轮，不需要完成所有任务。</p></article>
                  <article><span>02</span><strong>让她自己验证</strong><p>数错时把物品重新摆开，请她一个一个点数，不要直接报出答案。</p></article>
                  <article><span>03</span><strong>看理解，不看速度</strong><p>重点观察她是否独立完成、换一种物品是否仍能完成，以及隔几天能否保持。</p></article>
                </div>
              </section>
            </>
          )}

          {role === "teacher" && (
            <>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>TEACHING CONTROLS</span><h2>下一阶段教学设置</h2></div></div>
                <div className={styles.settingsPanel}>
                  <label>训练数字范围
                    <select value={rangeLimit} onChange={(event) => setRangeLimit(event.target.value as "auto" | "3" | "4" | "5" | "10")}>
                      <option value="auto">自动调整（1–4 → 1–5 → 1–10）</option>
                      <option value="3">固定 1～3（当前训练起点）</option>
                      <option value="4">固定 1～4（当前基线）</option>
                      <option value="5">固定 1～5</option>
                      <option value="10">老师指定 1～10</option>
                    </select>
                  </label>
                  <label>数字小路方向
                    <select value={pathDirection} onChange={(event) => setPathDirection(event.target.value as "backward" | "forward")}>
                      <option value="forward">顺数优先（当前）</option>
                      <option value="backward">小范围倒数（3以内，仅教师观察）</option>
                    </select>
                  </label>
                  <button onClick={saveTeachingSettings} disabled={settingsBusy}>{settingsBusy ? "保存中……" : "保存教学设置"}</button>
                  {settingsMessage && <p>{settingsMessage}</p>}
                </div>
              </section>
              <section className={styles.metricGrid}>
                <article><span>总练习回合</span><strong>{data.summary.totalRounds}</strong></article>
                <article><span>首次独立完成</span><strong>{data.summary.independentRounds ?? 0}</strong></article>
                <article><span>提示后完成</span><strong>{data.summary.assistedRounds ?? 0}</strong></article>
                <article><span>主动跳过</span><strong>{data.summary.skippedRounds ?? 0}</strong></article>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>SKILL PROFILE</span><h2>能力观察画像</h2></div><span className={styles.stage}>小样本持续观察</span></div>
                <div className={styles.skillGrid}>
                  {(data.skills || []).map((skill) => (
                    <article className={styles.skillCard} key={skill.skillId}>
                      <div className={styles.skillHead}><strong>{skill.skillLabel}</strong><span>{skill.rounds ? percent(skill.independentRate) : EMPTY_LABEL}</span></div>
                      <div className={styles.bar}><i style={{ width: (skill.independentRate === null ? 0 : skill.independentRate * 100) + "%" }} /></div>
                      <p>{"回合 " + skill.rounds + " · 独立 " + skill.independent + " · 提示 " + skill.assisted + " · 错误/跳过 " + skill.errorCount + (skill.maxRange ? " · 范围1–" + skill.maxRange : "") + (skill.practiceDays ? " · " + skill.practiceDays + "天" : "")}</p>
                      <small>{skill.lastPlayedAt ? "最近练习 " + timeLabel(skill.lastPlayedAt) : "尚无练习记录"}</small>
                    </article>
                  ))}
                </div>
                <p className={styles.note}>基线观察覆盖1–4，日常训练从1–3开始。进阶需同时满足：至少6个有效回合、覆盖3个日期、首次独立完成率达到80%、至少2种材料和2种排列；并在第2或第3天换材料、换摆法后独立复测通过。点数与按数取物两项都提供证据后才扩展。顺数和数量关系稳定前，不安排大范围倒数。</p>
              </section>
              <section className={styles.sectionGrid}>
                <article className={styles.panel}>
                  <span className={styles.eyebrow}>ERROR PATTERNS</span><h2>错误类型分布</h2>
                  {(data.errors || []).length ? (data.errors || []).map((item) => <div className={styles.errorRow} key={item.id}><span>{item.label}</span><strong>{item.count}</strong></div>) : <p className={styles.empty}>还没有足够的错误证据。错误不代表失败，只帮助我们决定下一步怎样教。</p>}
                </article>
                <article className={styles.panel}>
                  <span className={styles.eyebrow}>WEEKLY PULSE</span><h2>近七天练习</h2>
                  <div className={styles.trend}>
                    {(data.trend || []).map((item) => <div className={styles.trendDay} key={item.date}><div className={styles.trendBars}><i style={{ height: Math.max(4, item.rounds * 14) + "px" }} /><b style={{ height: Math.max(4, item.independent * 14) + "px" }} /></div><small>{item.date}</small><span>{item.rounds}</span></div>)}
                  </div>
                </article>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>DELAYED RETENTION EVIDENCE</span><h2>延迟保持与迁移证据</h2></div><span className={styles.stage}>第2天 / 第3天</span></div>
                <div className={styles.metricGrid}>
                  <article><span>待复测</span><strong>{data.retention?.pending ?? 0}</strong></article>
                  <article><span>复测尝试</span><strong>{data.retention?.attempts ?? 0}</strong></article>
                  <article><span>独立保持</span><strong>{data.retention?.retained ?? 0}</strong></article>
                  <article><span>提示后完成</span><strong>{data.retention?.assisted ?? 0}</strong></article>
                  <article><span>超期复测</span><strong>{data.retention?.late ?? 0}</strong></article>
                </div>
                <div className={styles.tableWrap}>
                  <table>
                    <thead><tr><th>时间</th><th>复测阶段</th><th>能力任务</th><th>新材料 / 新排列</th><th>结果</th><th>尝试</th><th>提示</th></tr></thead>
                    <tbody>
                      {(data.retentionEvidence || []).map((item) => <tr key={item.id}>
                        <td>{timeLabel(item.createdAt)}</td><td>第{item.reviewDayOffset ?? "—"}天复测<small>实际间隔 {item.actualDelayDays ?? "—"} 天</small></td><td>{item.gameTitle}<small>{item.skillLabel}</small>{lessonSessionLabel(item.sessionId)&&<small>{lessonSessionLabel(item.sessionId)}</small>}</td>
                        <td>{materialLabel(item.materialId)} / {arrangementLabel(item.arrangement)}</td>
                        <td>{item.skipped ? "跳过" : item.independent ? "独立保持" : item.assisted ? "提示后完成" : "未保持"}</td>
                        <td>{item.attempts ?? "—"}</td><td>{item.hintLevel ?? "—"}</td>
                      </tr>)}
                    </tbody>
                  </table>
                  {!(data.retentionEvidence || []).length && <p className={styles.empty}>尚无隔日复测记录。系统会在完成新的点数或按数取物练习后，自动安排第2天和第3天的换材料回忆任务。</p>}
                </div>
              </section>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>TASK-LEVEL EVIDENCE</span><h2>最近任务记录</h2></div></div>
                <div className={styles.tableWrap}>
                  <table>
                    <thead><tr><th>时间</th><th>游戏 / 能力</th><th>目标 / 作答</th><th>数域 / 方向</th><th>材料 / 排列</th><th>结构 / 复测</th><th>步骤</th><th>结果</th><th>尝试</th><th>提示</th><th>用时</th><th title="首答耗时；之后为每次重试间隔">作答节奏</th><th>诊断</th></tr></thead>
                    <tbody>
                      {(data.evidence || []).map((item) => <tr key={item.id}>
                        <td>{timeLabel(item.createdAt)}</td><td><strong>{item.gameTitle}</strong><small>{item.skillLabel}</small>{lessonSessionLabel(item.sessionId)&&<small>{lessonSessionLabel(item.sessionId)}</small>}</td>
                        <td>{item.expected ?? "—"} / {item.answer ?? "—"}</td><td>{item.rangeMax ? "1–" + item.rangeMax : "—"}{item.direction ? " · " + (item.direction === "forward" ? "顺数" : "倒数") : ""}</td>
                        <td>{materialLabel(item.materialId)} / {arrangementLabel(item.arrangement)}</td>
                        <td>{item.frameMode === "hidden" ? "五格阵遮挡" : item.reviewDayOffset ? "第" + item.reviewDayOffset + "天复测" : "常规"}</td>
                        <td>{item.gameId === "path" ? (item.sequenceLength ?? 1) + "步" : "—"}</td>
                        <td>{item.skipped ? "跳过" : item.independent ? "独立" : item.assisted ? "提示后" : "未完成"}</td>
                        <td>{item.attempts ?? "—"}</td><td>{item.hintLevel ?? "—"}</td>
                        <td>{item.durationMs === undefined ? "—" : duration(item.durationMs)}</td><td>{responseTrace(item.responseTimesMs)}</td><td>{item.errorLabel || "—"}</td>
                      </tr>)}
                    </tbody>
                  </table>
                  {!(data.evidence || []).length && <p className={styles.empty}>尚无学习事件。请先从孩子端完成一次游戏。</p>}
                </div>
              </section>
            </>
          )}
          <KeaiLessonStats rows={data.lessonGameStats || []} allGames={data.activityGameStats || []} role={role} />
          <footer className={styles.footer}>K-A01 · Little Number Lab · 学习数据只用于可爱的教学观察与课程调整</footer>
        </section>
      )}
    </div>
  );
}
