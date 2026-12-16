"use client";

import WuhanResearchIndex from "./WuhanResearchIndex";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { HOME_CAMERA, MAP_CENTER, MIN_ZOOM, MAX_ZOOM, cameraViewBox, focusDistrictPath, moveCamera, viewportPoint, type MapCamera, type MapPoint } from "@/lib/wuhan-map-camera";
import {
  DATA_QUALITY_NOTES,
  INSTITUTION_RECORDS,
  OFFICIAL_LIST_SOURCES,
  type OfficialStatus,
  type TrainingCategory
} from "@/data/wuhan-market-map";
import { WUHAN_DISTRICT_SHAPES, WUHAN_MAP_SOURCE } from "@/data/wuhan-district-geometry";
import styles from "./WuhanMarketMap.module.css";

type StatusFilter = "all" | OfficialStatus;
type CategoryFilter = "all" | TrainingCategory;
type TimeFilter = "all" | "2026-q4" | "2026-q3" | "2026-q2" | "2026-q1";

const STATUS_LABEL: Record<OfficialStatus, string> = {
  white: "白名单",
  gray: "灰名单",
  black: "黑名单"
};
const CATEGORY_LABEL: Record<TrainingCategory, string> = {
  academic: "学科类",
  technology: "科技类",
  arts: "文化艺术类",
  sports: "体育类",
  unknown: "待核实"
};
function sourceFor(sourceId: string) {
  return OFFICIAL_LIST_SOURCES.find((source) => source.id === sourceId);
}

function districtFor(code: string) {
  return WUHAN_DISTRICT_SHAPES.find((district) => district.code === code);
}

function sourceQuarter(sourceDate: string): TimeFilter {
  const match = /^2026-(\d{2})-/.exec(sourceDate);
  if (match) {
    const month = Number(match[1]);
    if (month >= 1 && month <= 12) return ("2026-q" + Math.ceil(month / 3)) as TimeFilter;
  }
  return "all";
}

export default function WuhanMarketMapClient() {
  const [search, setSearch] = useState("");
  const [selectedDistrict, setSelectedDistrict] = useState<string | null>(null);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [brandLayer, setBrandLayer] = useState(true);
  const [riskLayer, setRiskLayer] = useState(true);
  const [coverageLayer, setCoverageLayer] = useState(false);
  const [demandLayer, setDemandLayer] = useState(false);
  const [camera, setCamera] = useState<MapCamera>(HOME_CAMERA);
  const [dragging, setDragging] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [expandedPanel, setExpandedPanel] = useState<"filter" | "detail" | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);

  function toggleExpanded() {
    setExpandedPanel(null);
    setExpanded(value => !value);
  }

  useEffect(() => {
    if (!expanded) return;
    const previousOverflow = document.body.style.overflow;
    const expandButton = expandButtonRef.current;
    document.body.style.overflow = "hidden";
    expandButton?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setExpanded(false);
        setExpandedPanel(null);
      }
      if (event.key !== "Tab") return;
      const items = Array.from(workspaceRef.current?.querySelectorAll<HTMLElement | SVGElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]') ?? [])
        .filter(node => node.getClientRects().length > 0 && !node.closest('[aria-hidden="true"]'));
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !workspaceRef.current?.contains(active))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (active === last || !workspaceRef.current?.contains(active))) {
        event.preventDefault(); first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      expandButton?.focus({ preventScroll: true });
    };
  }, [expanded]);
  const svgRef = useRef<SVGSVGElement>(null);
  const cameraRef = useRef<MapCamera>(HOME_CAMERA);
  const pointers = useRef(new Map<number, { clientX: number; clientY: number }>());
  const gestureMoved = useRef(false);
  const startPoint = useRef<MapPoint | null>(null);

  function applyCamera(next: MapCamera) {
    cameraRef.current = next;
    setCamera(next);
  }

  function zoomBy(factor: number) {
    applyCamera(moveCamera(cameraRef.current, MAP_CENTER, MAP_CENTER, factor));
  }

  function resetCamera() {
    applyCamera(HOME_CAMERA);
  }

  // Non-passive only on the SVG, so page scrolling remains available outside the map.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      const point = viewportPoint(event.clientX, event.clientY, svg!.getBoundingClientRect());
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
      const next = moveCamera(cameraRef.current, point, point, Math.exp(-Math.max(-300, Math.min(300, delta)) * 0.0025));
      cameraRef.current = next;
      setCamera(next);
    }
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, []);

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (pointers.current.size >= 2) return;
    if (!pointers.current.size) {
      gestureMoved.current = false;
      startPoint.current = { x: event.clientX, y: event.clientY };
    }
    pointers.current.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
    // Capture on the original target, retaining normal district clicks when no drag occurs.
    (event.target as Element).setPointerCapture(event.pointerId);
    if (pointers.current.size === 2) {
      gestureMoved.current = true;
      setDragging(true);
    }
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const point = (p: { clientX: number; clientY: number }) => viewportPoint(p.clientX, p.clientY, rect);
    const next = { clientX: event.clientX, clientY: event.clientY };
    pointers.current.set(event.pointerId, next);
    if (pointers.current.size === 2) {
      const other = Array.from(pointers.current.entries()).find(([id]) => id !== event.pointerId)?.[1];
      if (!other) return;
      const a = point(previous), b = point(next), fixed = point(other);
      const before = Math.hypot(a.x - fixed.x, a.y - fixed.y);
      const after = Math.hypot(b.x - fixed.x, b.y - fixed.y);
      if (before > 0 && after > 0) {
        applyCamera(moveCamera(cameraRef.current,
          { x: (a.x + fixed.x) / 2, y: (a.y + fixed.y) / 2 },
          { x: (b.x + fixed.x) / 2, y: (b.y + fixed.y) / 2 }, after / before));
      }
      return;
    }
    const start = startPoint.current;
    if (!gestureMoved.current && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) return;
    gestureMoved.current = true;
    setDragging(true);
    applyCamera(moveCamera(cameraRef.current, point(previous), point(next)));
  }

  function handlePointerEnd(event: ReactPointerEvent<SVGSVGElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    if (event.type === "pointercancel") gestureMoved.current = true;
    if (!pointers.current.size) {
      startPoint.current = null;
      setDragging(false);
    }
  }

  function handleMapKey(event: ReactKeyboardEvent<SVGSVGElement>) {
    if (event.target !== event.currentTarget) return;
    const shifts: Record<string, MapPoint> = { ArrowLeft: { x: 80, y: 0 }, ArrowRight: { x: -80, y: 0 }, ArrowUp: { x: 0, y: 80 }, ArrowDown: { x: 0, y: -80 } };
    if (event.key === "+" || event.key === "=") zoomBy(1.25);
    else if (event.key === "-") zoomBy(0.8);
    else if (event.key === "Home") resetCamera();
    else if (shifts[event.key]) {
      const delta = shifts[event.key];
      applyCamera(moveCamera(cameraRef.current, MAP_CENTER, { x: MAP_CENTER.x + delta.x, y: MAP_CENTER.y + delta.y }));
    } else return;
    event.preventDefault();
  }

  const sourceDateById = useMemo(
    () => new Map(OFFICIAL_LIST_SOURCES.map((source) => [source.id, source.sourceDate])),
    []
  );

  const filteredRecords = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return INSTITUTION_RECORDS.filter((record) => {
      if (needle && ![record.entityName, record.address, record.brandHint ?? ""].some((value) => value.toLocaleLowerCase().includes(needle))) return false;
      if (statusFilter !== "all" && record.officialStatus !== statusFilter) return false;
      if (categoryFilter !== "all" && record.category !== categoryFilter) return false;
      if (timeFilter !== "all" && sourceQuarter(sourceDateById.get(record.sourceId) ?? "") !== timeFilter) return false;
      return true;
    });
  }, [search, statusFilter, categoryFilter, timeFilter, sourceDateById]);

  const countsByDistrict = useMemo(() => {
    const counts = new Map<string, { total: number; white: number; gray: number; black: number }>();
    for (const record of filteredRecords) {
      if (record.scopeType === "development_zone") continue;
      const current = counts.get(record.districtCode) ?? { total: 0, white: 0, gray: 0, black: 0 };
      current.total += 1;
      current[record.officialStatus] += 1;
      counts.set(record.districtCode, current);
    }
    return counts;
  }, [filteredRecords]);

  const brandConnections = useMemo(() => {
    const byBrand = new Map<string, Set<string>>();
    for (const record of filteredRecords) {
      if (record.scopeType === "development_zone" || !record.brandHint) continue;
      const districts = byBrand.get(record.brandHint) ?? new Set<string>();
      districts.add(record.districtCode);
      byBrand.set(record.brandHint, districts);
    }
    return Array.from(byBrand.entries())
      .filter(([, districts]) => districts.size > 1)
      .map(([brand, districts]) => ({ brand, districtCodes: Array.from(districts) }));
  }, [filteredRecords]);

  const visibleRecords = useMemo(
    () => selectedDistrict
      ? filteredRecords.filter((record) => record.districtCode === selectedDistrict)
      : filteredRecords,
    [filteredRecords, selectedDistrict]
  );

  const selectedRecord = visibleRecords.find((record) => record.id === selectedRecordId) ?? null;
  const selectedDistrictShape = selectedDistrict ? districtFor(selectedDistrict) : null;
  const statusTotals = INSTITUTION_RECORDS.reduce(
    (totals, record) => {
      totals[record.officialStatus] += 1;
      return totals;
    },
    { white: 0, gray: 0, black: 0 }
  );
  const coveredDistricts = new Set(INSTITUTION_RECORDS.filter((record) => record.scopeType !== "development_zone").map((record) => record.districtCode)).size;
  const currentSourceCounts = OFFICIAL_LIST_SOURCES.map((source) => ({
    ...source,
    imported: INSTITUTION_RECORDS.filter((record) => record.sourceId === source.id).length
  }));

  function chooseDistrict(code: string) {
    setSelectedDistrict((current) => current === code ? null : code);
    setSelectedRecordId(null);
  }

  function resetFilters() {
    setSearch("");
    setSelectedDistrict(null);
    setSelectedRecordId(null);
    setStatusFilter("all");
    setCategoryFilter("all");
    setTimeFilter("all");
  }

  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.hero}>
          <div>
            <div className={styles.eyebrow}>SOC THINK / MARKET INTELLIGENCE / WUHAN</div>
            <h1>武汉教培市场动态地图</h1>
            <p>从行政区、机构主体、品牌网络到监管证据，观察武汉教育培训市场的空间结构。</p>
          </div>
          <div className={styles.heroMeta}>
            <span className={styles.liveDot} />
            <span>首期数据快照 · 2026</span>
            <span className={styles.metaDivider}>/</span>
            <span>来源可追溯</span>
          </div>
        </header>

        <section className={styles.kpis} aria-label="首期数据概览">
          <article className={styles.kpi}>
            <span>已结构化机构记录</span>
            <strong>{INSTITUTION_RECORDS.length}</strong>
            <small>不是武汉全市机构总量</small>
          </article>
          <article className={styles.kpi}>
            <span>已覆盖行政区</span>
            <strong>{coveredDistricts}<i> / 13</i></strong>
            <small>开发区管理范围单独列示，不计入13区</small>
          </article>
          <article className={styles.kpi}>
            <span>官方黑名单记录</span>
            <strong className={styles.kpiRisk}>{statusTotals.black}</strong>
            <small>仅按已录入公告统计，含开发区</small>
          </article>
          <article className={styles.kpi}>
            <span>精确校区坐标</span>
            <strong>0</strong>
            <small>当前全部为区级聚合定位</small>
          </article>
        </section>

        <div ref={workspaceRef} className={styles.workspace} data-expanded={expanded} data-testid="wuhan-map-workspace"
          role={expanded ? "dialog" : undefined} aria-modal={expanded || undefined} aria-label={expanded ? "武汉地图全屏工作台" : undefined}>
          <aside id="wuhan-filter-panel" className={styles.filterPanel} data-panel-open={expandedPanel === "filter"}>
            <div className={styles.panelHeading}>
              <span>市场筛选</span>
              <button type="button" onClick={resetFilters}>重置</button>
            </div>

            <label className={styles.fieldLabel} htmlFor="wuhan-map-search">机构 / 地址 / 品牌</label>
            <input
              id="wuhan-map-search"
              className={styles.searchInput}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索机构名称或地址"
            />

            <label className={styles.fieldLabel} htmlFor="wuhan-map-district">行政区</label>
            <select
              id="wuhan-map-district"
              className={styles.selectInput}
              value={selectedDistrict ?? "all"}
              onChange={(event) => {
                setSelectedDistrict(event.target.value === "all" ? null : event.target.value);
                setSelectedRecordId(null);
              }}
            >
              <option value="all">全武汉（当前已入库区域）</option>
              {WUHAN_DISTRICT_SHAPES.map((district) => (
                <option key={district.code} value={district.code}>{district.name}</option>
              ))}
            </select>

            <label className={styles.fieldLabel} htmlFor="wuhan-map-status">官方名单状态</label>
            <select
              id="wuhan-map-status"
              className={styles.selectInput}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
            >
              <option value="all">全部状态</option>
              <option value="white">白名单</option>
              <option value="gray">灰名单</option>
              <option value="black">黑名单</option>
            </select>

            <label className={styles.fieldLabel} htmlFor="wuhan-map-category">培训类别</label>
            <select
              id="wuhan-map-category"
              className={styles.selectInput}
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value as CategoryFilter)}
            >
              <option value="all">全部类别</option>
              <option value="academic">学科类</option>
              <option value="technology">科技类</option>
              <option value="arts">文化艺术类</option>
              <option value="sports">体育类</option>
            </select>

            <label className={styles.fieldLabel} htmlFor="wuhan-map-time">公告时间</label>
            <select
              id="wuhan-map-time"
              className={styles.selectInput}
              value={timeFilter}
              onChange={(event) => setTimeFilter(event.target.value as TimeFilter)}
            >
              <option value="all">全部快照</option>
              <option value="2026-q4">2026年第四季度</option>
              <option value="2026-q3">2026年第三季度</option>
              <option value="2026-q2">2026年第二季度</option>
              <option value="2026-q1">2026年第一季度</option>
            </select>

            <div className={styles.filterDivider} />
            <div className={styles.panelSubheading}>地图图层</div>
            <label className={styles.layerToggle}>
              <input type="checkbox" checked={brandLayer} onChange={(event) => setBrandLayer(event.target.checked)} />
              <span className={styles.layerSwatchBrand} />
              <span>同名品牌网络</span>
            </label>
            <label className={styles.layerToggle}>
              <input type="checkbox" checked={riskLayer} onChange={(event) => setRiskLayer(event.target.checked)} />
              <span className={styles.layerSwatchRisk} />
              <span>官方名单风险标识</span>
            </label>
            <label className={styles.layerToggle}>
              <input type="checkbox" checked={coverageLayer} onChange={(event) => setCoverageLayer(event.target.checked)} />
              <span className={styles.layerSwatchCoverage} />
              <span>机构辐射范围</span>
            </label>
            <label className={styles.layerToggle}>
              <input type="checkbox" checked={demandLayer} onChange={(event) => setDemandLayer(event.target.checked)} />
              <span className={styles.layerSwatchDemand} />
              <span>家长需求热力</span>
            </label>

            <div className={styles.filterDivider} />
            <div className={styles.panelSubheading}>名单状态说明</div>
            <div className={styles.statusLegend}>
              <span><i className={styles.dotWhite} />白名单</span>
              <span><i className={styles.dotGray} />灰名单</span>
              <span><i className={styles.dotBlack} />黑名单</span>
            </div>
            <p className={styles.smallNote}>名单状态绑定公告期次，不代表机构永久状态或教学质量评价。</p>
          </aside>

          <section className={styles.mapPanel} aria-label="武汉市教培机构分布地图">
            <div className={styles.mapTopline}>
              <div>
                <strong>{selectedDistrictShape ? selectedDistrictShape.name : "武汉市全域"}</strong>
                <span>{filteredRecords.length} 条符合当前筛选的机构记录</span>
              </div>
              <div className={styles.mapTopActions}>
                <output className={styles.mapStatus} aria-label="当前地图缩放倍率">{Math.round(camera.zoom * 100)}%</output>
                <button type="button" onClick={() => zoomBy(1.25)} disabled={camera.zoom >= MAX_ZOOM} aria-label="放大地图">＋</button>
                <button type="button" onClick={() => zoomBy(0.8)} disabled={camera.zoom <= MIN_ZOOM} aria-label="缩小地图">－</button>
                <button type="button" disabled={!selectedDistrictShape} onClick={() => { if (selectedDistrictShape) applyCamera(focusDistrictPath(selectedDistrictShape.path)); }} aria-label="聚焦当前行政区">聚焦</button>
                <button type="button" onClick={resetCamera} aria-label="重置地图">全域</button>
                <button ref={expandButtonRef} type="button" onClick={toggleExpanded} aria-label={expanded ? "退出全屏地图" : "全屏地图"} aria-pressed={expanded}>{expanded ? "退出全屏" : "全屏"}</button>
              </div>
            </div>

            <div className={styles.mapInteractionHint}>滚轮缩放 · 拖拽移动 · 手机双指缩放 · 键盘 +/- 与方向键{expanded ? " · Esc 退出全屏" : ""}</div>
            {expanded && <div className={styles.expandedTools}>
              <button type="button" aria-controls="wuhan-filter-panel" aria-expanded={expandedPanel === "filter"} onClick={() => setExpandedPanel(value => value === "filter" ? null : "filter")}>筛选与图层</button>
              <button type="button" aria-controls="wuhan-detail-panel" aria-expanded={expandedPanel === "detail"} onClick={() => setExpandedPanel(value => value === "detail" ? null : "detail")}>机构列表 · {visibleRecords.length}</button>
              {expandedPanel && <button type="button" onClick={() => setExpandedPanel(null)}>收起面板</button>}
            </div>}
            <div className={styles.svgViewport}>
              <svg
                ref={svgRef}
                className={styles.mapSvg}
                data-dragging={dragging}
                data-testid="wuhan-map-viewport"
                viewBox={cameraViewBox(camera)}
                preserveAspectRatio="xMidYMid meet"
                role="group"
                tabIndex={0}
                aria-label="武汉市13个行政区边界与已录入机构的区级聚合分布"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
                onLostPointerCapture={handlePointerEnd}
                onClickCapture={(event) => {
                  if (gestureMoved.current && event.detail !== 0) {
                    event.preventDefault();
                    event.stopPropagation();
                  }
                }}
                onKeyDown={handleMapKey}
              >
                <defs>
                  <linearGradient id="wuhan-district-fill" x1="0" x2="1" y1="0" y2="1">
                    <stop offset="0%" stopColor="#173747" />
                    <stop offset="100%" stopColor="#102734" />
                  </linearGradient>
                  <radialGradient id="wuhan-cluster-fill">
                    <stop offset="0%" stopColor="#68d2c2" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#1b8e91" stopOpacity="0.78" />
                  </radialGradient>
                </defs>

                <g className={styles.districtLayer}>
                  {WUHAN_DISTRICT_SHAPES.map((district) => {
                    const isSelected = selectedDistrict === district.code;
                    return (
                      <path
                        key={district.code}
                        d={district.path}
                        fill="url(#wuhan-district-fill)"
                        fillRule="evenodd"
                        className={isSelected ? styles.districtSelected : styles.districtShape}
                        onClick={() => chooseDistrict(district.code)}
                        role="button"
                        tabIndex={0}
                        aria-label={"筛选" + district.name}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") chooseDistrict(district.code);
                        }}
                      />
                    );
                  })}
                </g>

                {brandLayer ? (
                  <g className={styles.networkLayer}>
                    {brandConnections.map((connection) => {
                      const connectedShapes = connection.districtCodes.map((code) => districtFor(code)).filter(Boolean);
                      if (connectedShapes.length < 2) return null;
                      const first = connectedShapes[0]!;
                      return connectedShapes.slice(1).map((next) => (
                        <g key={connection.brand + "-" + next!.code}>
                          <line className={styles.networkLine} x1={first.x} y1={first.y} x2={next!.x} y2={next!.y} />
                          <text className={styles.networkLabel} x={(first.x + next!.x) / 2} y={(first.y + next!.y) / 2 - 8}>同名线索</text>
                        </g>
                      ));
                    })}
                  </g>
                ) : null}

                <g className={styles.markerLayer}>
                  {WUHAN_DISTRICT_SHAPES.map((district) => {
                    const count = countsByDistrict.get(district.code);
                    const hasRecords = Boolean(count && count.total > 0);
                    const radius = hasRecords ? 10 + Math.sqrt(count!.total) * 1.15 : 0;
                    return (
                      <g key={district.code}>
                        <text
                          className={styles.districtLabel}
                          x={district.x}
                          y={district.y - 22}
                          aria-hidden="true"
                        >
                          {district.label}
                        </text>
                        {hasRecords ? (
                          <g
                            className={styles.clusterGroup}
                            role="button"
                            tabIndex={0}
                            aria-label={district.name + "已录入" + count!.total + "条机构记录"}
                            onClick={() => chooseDistrict(district.code)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === " ") chooseDistrict(district.code);
                            }}
                          >
                            {riskLayer && count!.black > 0 ? (
                              <circle className={styles.clusterRiskBlack} cx={district.x} cy={district.y} r={radius + 5} />
                            ) : null}
                            {riskLayer && count!.black === 0 && count!.gray > 0 ? (
                              <circle className={styles.clusterRiskGray} cx={district.x} cy={district.y} r={radius + 5} />
                            ) : null}
                            <circle className={styles.clusterHalo} cx={district.x} cy={district.y} r={radius + 3} />
                            <circle className={styles.clusterCircle} cx={district.x} cy={district.y} r={radius} fill="url(#wuhan-cluster-fill)" />
                            <text className={styles.clusterCount} x={district.x} y={district.y + 0.5}>{count!.total}</text>
                          </g>
                        ) : (
                          <g className={styles.pendingDistrict}>
                            <circle cx={district.x} cy={district.y} r="3.2" />
                            <text x={district.x} y={district.y + 14}>待采集</text>
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>

            <div className={styles.mapLegend}>
              <span><i className={styles.legendCluster} />气泡大小 = 当前入库记录数</span>
              <span><i className={styles.legendLine} />同名品牌跨区线索</span>
              <span><i className={styles.legendRing} />包含官方灰/黑名单记录</span>
            </div>

            {coverageLayer ? (
              <div className={styles.layerNotice}>
                <strong>辐射范围暂不绘制</strong>
                <span>目前尚无经过核验的招生半径或交通可达范围。待实际校区坐标和招生覆盖证据齐备后，再生成规模圈与等时圈。</span>
              </div>
            ) : null}
            {demandLayer ? (
              <div className={styles.layerNotice}>
                <strong>需求热力数据尚未接入</strong>
                <span>家长搜索、咨询和成交数据尚未完成采集与口径校验，不用机构数量或人口估算冒充真实需求热度。</span>
              </div>
            ) : null}
            <div className={styles.mapFootnote}>底图：{WUHAN_MAP_SOURCE.name} · GCJ-02 · 行政边界仅用于可视化，不作为测绘依据</div>
          </section>

          <aside id="wuhan-detail-panel" className={styles.detailPanel} data-panel-open={expandedPanel === "detail"}>
            {selectedRecord ? (
              <div className={styles.detailContent}>
                <div className={styles.panelHeading}>
                  <span>机构证据档案</span>
                  <button type="button" onClick={() => setSelectedRecordId(null)}>返回列表</button>
                </div>
                <span className={styles.detailKicker}>OFFICIAL RECORD / {selectedRecord.id}</span>
                <h2>{selectedRecord.entityName}</h2>
                <div className={styles.badgeRow}>
                  <span className={styles.statusBadge} data-status={selectedRecord.officialStatus}>{STATUS_LABEL[selectedRecord.officialStatus]}</span>
                  <span className={styles.categoryBadge}>{CATEGORY_LABEL[selectedRecord.category]}</span>
                  <span className={styles.precisionBadge}>区级聚合</span>
                </div>
                <div className={styles.detailBlock}>
                  <label>公告原始地址</label>
                  <p>{selectedRecord.address}</p>
                </div>
                <div className={styles.detailBlock}>
                  <label>培训类别（公告原文）</label>
                  <p>{selectedRecord.rawCategory}</p>
                </div>
                {selectedRecord.brandHint ? (
                  <div className={styles.detailBlock}>
                    <label>品牌名称线索</label>
                    <p>{selectedRecord.brandHint} <small>（不代表已确认同一经营主体）</small></p>
                  </div>
                ) : null}
                {selectedRecord.officialRemark ? (
                  <div className={styles.detailBlock}>
                    <label>公告备注</label>
                    <p>{selectedRecord.officialRemark}</p>
                  </div>
                ) : null}
                <div className={styles.detailBlock}>
                  <label>地图定位精度</label>
                  <p>行政区级聚合。此标记不是该机构实际门店坐标，精确地址地理编码尚待复核。</p>
                </div>
                {(() => {
                  const source = sourceFor(selectedRecord.sourceId);
                  return source ? (
                    <div className={styles.sourceCard}>
                      <span>证据来源 · {source.authority}</span>
                      <strong>{source.title}</strong>
                      <small>公告日期 {source.sourceDate} · 网页发布 {source.publishedAt}</small>
                      <a href={source.url} target="_blank" rel="noreferrer">打开官方原始公告 ↗</a>
                    </div>
                  ) : null;
                })()}
                <div className={styles.caution}>此记录反映指定公告期次的名单分类，不等同于机构当前营业状态、课程质量或司法结论。</div>
              </div>
            ) : (
              <>
                <div className={styles.panelHeading}>
                  <span>{selectedDistrictShape ? selectedDistrictShape.name + " · 机构记录" : "机构记录与证据"}</span>
                  <strong>{visibleRecords.length}</strong>
                </div>
                <p className={styles.panelIntro}>
                  {selectedDistrictShape
                    ? "当前仅显示该区域已结构化录入的机构，不代表该区完整名单。"
                    : "点击地图气泡或选择行政区，查看该区域已录入的官方机构记录。"}
                </p>
                {selectedDistrict ? (
                  <button type="button" className={styles.clearDistrict} onClick={() => chooseDistrict(selectedDistrict)}>清除区域筛选</button>
                ) : null}
                <div className={styles.recordList}>
                  {visibleRecords.length ? visibleRecords.map((record) => {
                    const source = sourceFor(record.sourceId);
                    const district = districtFor(record.districtCode);
                    return (
                      <button
                        type="button"
                        className={styles.recordItem}
                        key={record.id}
                        onClick={() => setSelectedRecordId(record.id)}
                      >
                        <div className={styles.recordTopline}>
                          <span className={styles.statusBadge} data-status={record.officialStatus}>{STATUS_LABEL[record.officialStatus]}</span>
                          <small>{district?.name ?? (record.scopeType === "development_zone" ? source?.districtLabel ?? "开发区" : record.districtCode)}</small>
                        </div>
                        <strong>{record.entityName}</strong>
                        <span>{record.address}</span>
                        <small>{record.rawCategory} · {source?.sourceDate ?? "日期待核验"}</small>
                      </button>
                    );
                  }) : (
                    <div className={styles.emptyState}>
                      <strong>当前筛选下没有已录入记录</strong>
                      <span>这不代表该区域没有培训机构。请清除部分筛选，或等待该区官方名录完成入库。</span>
                    </div>
                  )}
                </div>
                <div className={styles.sourceList}>
                  <div className={styles.panelSubheading}>已接入官方来源</div>
                  {currentSourceCounts.map((source) => (
                    <a key={source.id} href={source.url} target="_blank" rel="noreferrer" className={styles.sourceRow}>
                      <span><strong>{source.districtLabel}</strong><small>{source.sourceDate} · {source.title}</small></span>
                      <b>{source.imported} 条</b>
                    </a>
                  ))}
                </div>
              </>
            )}
          </aside>
        </div>

        <section className={styles.bottomGrid}>
          <article className={styles.bottomCard}>
            <div className={styles.panelSubheading}>当前数据覆盖</div>
            <div className={styles.coverageBar}>
              <span style={{ width: (coveredDistricts / WUHAN_DISTRICT_SHAPES.length * 100) + "%" }} />
            </div>
            <div className={styles.coverageMeta}>
              <strong>{coveredDistricts} / 13 个行政区</strong>
              <span>已有官方来源结构化入库</span>
            </div>
            <p>地图上的“待采集”表示当前版本没有已导入数据，不表示当地没有培训机构。</p>
          </article>
          <article className={styles.bottomCard}>
            <div className={styles.panelSubheading}>名单记录分布</div>
            <div className={styles.statusBars}>
              <div><span>白名单</span><i><b style={{ width: (statusTotals.white / INSTITUTION_RECORDS.length * 100) + "%" }} /></i><strong>{statusTotals.white}</strong></div>
              <div><span>灰名单</span><i><b data-status="gray" style={{ width: (statusTotals.gray / INSTITUTION_RECORDS.length * 100) + "%" }} /></i><strong>{statusTotals.gray}</strong></div>
              <div><span>黑名单</span><i><b data-status="black" style={{ width: (statusTotals.black / INSTITUTION_RECORDS.length * 100) + "%" }} /></i><strong>{statusTotals.black}</strong></div>
            </div>
            <p>统计范围仅为本版{INSTITUTION_RECORDS.length}条结构化记录，不代表全市风险比例。</p>
          </article>
          <article className={styles.bottomCard}>
            <div className={styles.panelSubheading}>数据质量约束</div>
            <ul>
              {DATA_QUALITY_NOTES.slice(0, 3).map((note) => <li key={note}>{note}</li>)}
            </ul>
          </article>
        </section>

        <WuhanResearchIndex />

        <footer className={styles.disclaimer}>
          <strong>研究数据说明</strong>
          <span>本工具用于市场研究和公开信息整理。官方名单按公告原文与日期展示；机构当前经营、许可范围、实际校区、课程价格和品牌控制关系仍需分别核验。未核验数据不作确定性判断。</span>
        </footer>
      </div>
    </div>
  );
}
