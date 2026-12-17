"use client";

import { useEffect, useState } from "react";
import styles from "./dashboard.module.css";

type Role = "caregiver" | "parent" | "teacher";
type Skill = {
  gameId: string; gameTitle: string; skillId: string; skillLabel: string;
  rounds: number; independent: number; assisted: number; skipped: number;
  independentRate: number | null; errorCount: number; lastPlayedAt: number | null;
};
type Recent = {
  id: string; gameId: string; gameTitle: string; skillLabel?: string; expected?: number;
  answer?: number | null; correct: boolean; independent?: boolean; assisted?: boolean;
  skipped: boolean; attempts?: number; hintLevel?: number; durationMs?: number;
  errorType?: string | null; errorLabel?: string | null; createdAt: number;
};
type Task = {
  id: string; gameId: string; title: string; goal: string; durationMinutes: number;
  rangeMax: number; caregiverTip: string; order: number;
};
type Dashboard = {
  role: Role; childLabel: string; asOf: number;
  summary: {
    totalRounds: number; todayRounds?: number; weekRounds?: number;
    independentRounds?: number; assistedRounds?: number; skippedRounds?: number;
    independentRate?: number | null; todayGames?: number; todayGameIds?: string[];
  };
  dailyPlan: { stage: string; tasks: Task[]; note: string };
  recent: Recent[];
  skills?: Skill[];
  trend?: Array<{ date: string; rounds: number; independent: number }>;
  errors?: Array<{ id: string; label: string; count: number }>;
  evidence?: Recent[];
  settings?: { rangeLimit: "auto" | "5" | "10"; pathDirection: "backward" | "forward" | "mixed" };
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

export default function KeaiDashboard() {
  const [role, setRole] = useState<Role | null>(null);
  const [data, setData] = useState<Dashboard | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [rangeLimit, setRangeLimit] = useState<"auto" | "5" | "10">("auto");
  const [pathDirection, setPathDirection] = useState<"backward" | "forward" | "mixed">("backward");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");

  async function loadDashboard() {
    const response = await fetch("/api/keai/dashboard", { cache: "no-store" });
    if (!response.ok) {
      setRole(null);
      setData(null);
      return;
    }
    const value = await response.json() as Dashboard;
    setRole(value.role);
    setData(value);
    if (value.settings) { setRangeLimit(value.settings.rangeLimit); setPathDirection(value.settings.pathDirection); }
  }

  useEffect(() => {
    fetch("/api/keai/access", { cache: "no-store" })
      .then((response) => response.json())
      .then(async (value: { authenticated?: boolean; role?: Role }) => {
        if (value.authenticated && value.role) await loadDashboard();
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/keai/access", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Keai-Client": "little-number-lab" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const value = await response.json() as { error?: string; role?: Role };
      if (!response.ok || !value.role) {
        setError(value.error || "访问码验证失败");
        return;
      }
      setCode("");
      await loadDashboard();
    } catch {
      setError("暂时无法连接，请检查网络后重试。");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/keai/access", { method: "DELETE", headers: { "X-Keai-Client": "little-number-lab" } }).catch(() => undefined);
    setRole(null);
    setData(null);
  }

  async function saveTeachingSettings() {
    setSettingsBusy(true);
    setSettingsMessage("");
    try {
      const response = await fetch("/api/keai/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Keai-Client": "little-number-lab" },
        body: JSON.stringify({ rangeLimit, pathDirection }),
      });
      const value = await response.json() as { error?: string };
      if (!response.ok) { setSettingsMessage(value.error || "保存失败"); return; }
      setSettingsMessage("教学设置已保存；孩子端下次打开任务时生效。");
      await loadDashboard();
    } catch {
      setSettingsMessage("网络异常，设置未保存。");
    } finally {
      setSettingsBusy(false);
    }
  }

  const tasks = data?.dailyPlan.tasks || [];
  const todayDone = new Set(data?.summary.todayGameIds || []);

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <a href="/keai/" className={styles.brand}><span>✿</span><strong>可爱数学成长中心</strong><small>LITTLE NUMBER LAB</small></a>
        <div className={styles.headerActions}>
          <a href="/keai/" className={styles.backLink}>← 返回孩子端</a>
          {role && <button onClick={logout}>退出</button>}
        </div>
      </header>

      {loading ? <section className={styles.loading}>正在打开学习档案……</section> : !role || !data ? (
        <section className={styles.loginWrap}>
          <section className={styles.loginCard}>
            <span className={styles.loginIcon}>🔐</span>
            <span className={styles.eyebrow}>FAMILY & TEACHER SPACE</span>
            <h1>可爱的学习档案</h1>
            <p>请输入分配给你的专属访问码。不同角色会看到不同的学习信息。</p>
            <form onSubmit={login}>
              <label htmlFor="keai-access-code">专属访问码</label>
              <input id="keai-access-code" type="password" value={code} onChange={(event) => setCode(event.target.value)} placeholder="请输入访问码" autoComplete="off" />
              {error && <div className={styles.error}>{error}</div>}
              <button disabled={busy || !code.trim()}>{busy ? "正在验证……" : "进入学习档案 →"}</button>
            </form>
            <div className={styles.loginFoot}>访问码由项目负责人分别交给阿姨、家长和老师。</div>
          </section>
        </section>
      ) : (
        <section className={styles.main}>
          <section className={styles.hero}>
            <div>
              <span className={styles.eyebrow}>KEAI'S LEARNING JOURNEY</span>
              <h1>可爱的数学成长档案</h1>
              <p>{ROLE_HINT[role]}</p>
            </div>
            <div className={styles.rolePill}>{ROLE_LABEL[role]}</div>
          </section>

          {role === "caregiver" && (
            <>
              <section className={styles.section}>
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>TODAY'S LITTLE PLAN</span><h2>今天的陪练任务</h2></div><span className={styles.stage}>{data.dailyPlan.stage}</span></div>
                <div className={styles.taskGrid}>
                  {tasks.map((task) => (
                    <article className={styles.taskCard} key={task.id}>
                      <div className={styles.taskTop}><span>0{task.order}</span><b>{task.durationMinutes} 分钟</b></div>
                      <h3>{task.title}</h3>
                      <p>{task.goal}</p>
                      <div className={styles.tip}><strong>陪练小提示</strong><span>{task.caregiverTip}</span></div>
                      <div className={styles.taskStatus}>{todayDone.has(task.gameId) ? "✓ 今天已有完成记录" : "○ 等待今天探索"}</div>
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
                    <select value={rangeLimit} onChange={(event) => setRangeLimit(event.target.value as "auto" | "5" | "10")}>
                      <option value="auto">自动调整（根据独立掌握情况）</option>
                      <option value="5">先固定在 1～5</option>
                      <option value="10">老师指定 1～10</option>
                    </select>
                  </label>
                  <label>数字小路方向
                    <select value={pathDirection} onChange={(event) => setPathDirection(event.target.value as "backward" | "forward" | "mixed")}>
                      <option value="backward">倒数优先</option>
                      <option value="forward">顺数优先</option>
                      <option value="mixed">顺数与倒数混合</option>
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
                      <p>{"回合 " + skill.rounds + " · 独立 " + skill.independent + " · 提示 " + skill.assisted + " · 错误/跳过 " + skill.errorCount}</p>
                      <small>{skill.lastPlayedAt ? "最近练习 " + timeLabel(skill.lastPlayedAt) : "尚无练习记录"}</small>
                    </article>
                  ))}
                </div>
                <p className={styles.note}>至少积累多个日期、多个游戏情境的证据后，再判断是否掌握；单次正确不作为升级依据。</p>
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
                <div className={styles.sectionTitle}><div><span className={styles.eyebrow}>TASK-LEVEL EVIDENCE</span><h2>最近任务记录</h2></div></div>
                <div className={styles.tableWrap}>
                  <table>
                    <thead><tr><th>时间</th><th>游戏 / 能力</th><th>目标 / 作答</th><th>结果</th><th>尝试</th><th>提示</th><th>用时</th><th>诊断</th></tr></thead>
                    <tbody>
                      {(data.evidence || []).map((item) => <tr key={item.id}>
                        <td>{timeLabel(item.createdAt)}</td><td><strong>{item.gameTitle}</strong><small>{item.skillLabel}</small></td>
                        <td>{item.expected ?? "—"} / {item.answer ?? "—"}</td>
                        <td>{item.skipped ? "跳过" : item.independent ? "独立" : item.assisted ? "提示后" : "未完成"}</td>
                        <td>{item.attempts ?? "—"}</td><td>{item.hintLevel ?? "—"}</td><td>{item.durationMs === undefined ? "—" : duration(item.durationMs)}</td><td>{item.errorLabel || "—"}</td>
                      </tr>)}
                    </tbody>
                  </table>
                  {!(data.evidence || []).length && <p className={styles.empty}>尚无学习事件。请先从孩子端完成一次游戏。</p>}
                </div>
              </section>
            </>
          )}
          <footer className={styles.footer}>K-A01 · Little Number Lab · 学习数据只用于可爱的教学观察与课程调整</footer>
        </section>
      )}
    </div>
  );
}
