"use client";

import { useMemo, useState } from "react";
import research from "../../data/wuhan-market-map/project-research-index.json";
import styles from "./WuhanResearchIndex.module.css";

export default function WuhanResearchIndex() {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"campus" | "price" | "candidate" | "anomaly">("price");
  const match = (values: unknown[]) => values.join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const campuses = research.campusLeads.filter(r => match([r.brand,r.district,r.campus,r.address]));
  const prices = research.priceObservations.filter(r => match([r.brand,r.course,r.campus ?? ""]));
  const candidates = research.candidates.filter(r => match([r.name,r.segment]));
  const anomalies = research.regulatoryAnomalies.filter(r => match([r.entityName,r.district,r.address,r.officialRemark]));
  const total = tab === "campus" ? campuses.length : tab === "price" ? prices.length : tab === "candidate" ? candidates.length : anomalies.length;
  const groups = useMemo(() => Array.from(new Set(research.candidates.map(r=>r.segment))), []);
  return (
    <section className={styles.section} aria-label="项目研究总库">
      <header className={styles.head}><div><h2>跨项目研究总库</h2><p>统一汇聚机构、历史校区、课程报价、竞品线索；官方异常名录单独列示，不并入黑名单。</p></div><span>研究快照 {research.asOf}</span></header>
      <div className={styles.tabs}>
        {([["price","课程报价",research.priceObservations.length],["campus","校区线索",research.campusLeads.length],["candidate","竞品索引",research.candidates.length],["anomaly","官方异常名录",research.regulatoryAnomalies.length]] as const).map(([key,label,count])=><button key={key} type="button" aria-pressed={tab===key} onClick={()=>setTab(key)}>{label} · {count}</button>)}
      </div>
      <label className={styles.search}>研究索引筛选<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索品牌、校区、课程或异常原因"/></label>
      <p className={styles.hint}>符合筛选：{total} 条。公开报价不等于成交价；地址线索不等于当前营业校区。</p>
      <div className={styles.tableWrap}>
        {tab === "price" && <table><thead><tr><th>品牌／课程</th><th>公开报价</th><th>课次与时长</th><th>证据</th></tr></thead><tbody>{prices.map(r=><tr key={r.id}><td><strong>{r.brand}</strong><br/>{r.course}{r.campus && <small>{r.campus}</small>}</td><td><strong>¥{r.amount}/{r.unit}</strong>{"futureAmount" in r && r.futureAmount != null && <small>2027-01-01 起 ¥{r.futureAmount}/节</small>}</td><td>{"winterSessions" in r && r.winterSessions != null && <small>寒假 {r.winterSessions} 节；春季 {r.springSessions} 节；教材 ¥{r.materialsPerTerm}/季</small>}{r.durationMinutes ?? "时长未核实"}</td><td><a href={r.sourceUrl} target="_blank" rel="noreferrer">{r.priceKind}</a><small>{r.sourceDate} · 未核实实收</small></td></tr>)}</tbody></table>}
        {tab === "campus" && <table><thead><tr><th>品牌／校区</th><th>区域与地址线索</th><th>证据</th></tr></thead><tbody>{campuses.map(r=><tr key={r.id}><td><strong>{r.brand}</strong><br/>{r.campus}</td><td>{r.district}<small>{r.address}</small></td><td><a href={r.sourceUrl} target="_blank" rel="noreferrer">{r.evidenceType}</a><small>{r.sourceDate} · 经营状态待核</small></td></tr>)}</tbody></table>}
        {tab === "anomaly" && <table><thead><tr><th>机构／原始序号</th><th>地址</th><th>官方异常原因</th><th>来源</th></tr></thead><tbody>{anomalies.map(r=><tr key={r.id}><td><strong>{r.entityName}</strong><small>原始序号 {r.originalSerial}</small></td><td>{r.address}</td><td>{r.officialRemark}</td><td><a href={r.sourceUrl} target="_blank" rel="noreferrer">蔡甸区官方异常名录</a><small>{r.sourceDate}</small></td></tr>)}</tbody></table>}
        {tab === "candidate" && <div className={styles.groups}>{groups.map(g=>{const rows=candidates.filter(r=>r.segment===g);return rows.length>0 && <article key={g}><h3>{g} · {rows.length}</h3><div>{rows.map(r=><span key={r.name}>{r.name}</span>)}</div></article>})}</div>}
        {total===0 && <p className={styles.hint}>没有匹配的研究记录。</p>}
      </div>
      <p className={styles.hint}>研究索引不直接参与行政区风险率或真实市场规模计算。待取得地理编码、主体对应关系与当前经营证据后，再进入精确校区图层。</p>
    </section>
  );
}
