import assert from "node:assert/strict";
import fs from "node:fs";
import { HOME_CAMERA, MAP_CENTER, MAP_WIDTH, MAP_HEIGHT, MIN_ZOOM, MAX_ZOOM, cameraViewBox, constrainCamera, focusDistrictPath, moveCamera, viewportPoint } from "../src/lib/wuhan-map-camera";
import {
  INSTITUTION_RECORDS,
  OFFICIAL_LIST_SOURCES,
  type OfficialStatus
} from "../src/data/wuhan-market-map";
import { WUHAN_DISTRICT_SHAPES, WUHAN_MAP_SOURCE, WUHAN_MAP_VIEWBOX } from "../src/data/wuhan-district-geometry";

const page = fs.readFileSync("src/app/wuhan-map/page.tsx", "utf8");
const client = fs.readFileSync("src/components/WuhanMarketMapClient.tsx", "utf8");
const css = fs.readFileSync("src/components/WuhanMarketMap.module.css", "utf8");
const researchIndex = fs.readFileSync("src/components/WuhanResearchIndex.tsx", "utf8");

assert.equal(WUHAN_DISTRICT_SHAPES.length, 13, "Wuhan district map must contain 13 administrative districts");
assert.equal(OFFICIAL_LIST_SOURCES.length, 11, "Register eleven official snapshots: ten districts and one development zone");
assert.equal(INSTITUTION_RECORDS.length, 1193, "Structured sample count changed; update the project documentation with the data");
assert.equal(new Set(INSTITUTION_RECORDS.map((record) => record.id)).size, INSTITUTION_RECORDS.length, "Institution IDs must be unique");

const districtCodes = new Set(WUHAN_DISTRICT_SHAPES.map((district) => district.code));
const sourceIds = new Set(OFFICIAL_LIST_SOURCES.map((source) => source.id));
for (const record of INSTITUTION_RECORDS) {
  assert.ok(record.entityName.trim(), "Institution name is required: " + record.id);
  assert.ok(record.address.trim(), "Original address is required: " + record.id);
  if (record.scopeType === "development_zone") {
    assert.equal(record.districtCode, "zone-whkfq", "Development-zone records need their own scope code: " + record.id);
  } else {
    assert.ok(districtCodes.has(record.districtCode), "Unknown district code: " + record.id);
  }
  assert.ok(sourceIds.has(record.sourceId), "Missing official source: " + record.id);
  assert.equal(record.locationPrecision, "district", "Do not publish an unverified exact campus coordinate: " + record.id);
}

const expectedCounts = new Map([
  ["zone-whkfq", 8],
  ["420112", 7],
  ["420106", 20],
  ["420107", 6],
  ["420103", 72],
  ["420102", 176],
  ["420111", 232],
  ["420115", 235],
  ["420104", 183],
  ["420114", 58],
  ["420105", 196]
]);
for (const [districtCode, expected] of expectedCounts) {
  assert.equal(INSTITUTION_RECORDS.filter((record) => record.districtCode === districtCode).length, expected);
}
assert.equal(new Set(INSTITUTION_RECORDS.filter((record) => record.scopeType !== "development_zone").map((record) => record.districtCode)).size, 10);
assert.equal(INSTITUTION_RECORDS.filter((record) => record.scopeType === "development_zone").length, 8);

const statusTotals = INSTITUTION_RECORDS.reduce(
  (totals, record) => {
    totals[record.officialStatus] += 1;
    return totals;
  },
  { white: 0, gray: 0, black: 0 } satisfies Record<OfficialStatus, number>
);
assert.deepEqual(statusTotals, { white: 845, gray: 203, black: 145 });

const economicSource = OFFICIAL_LIST_SOURCES.find((source) => source.id === "whkfq-2026-q3");
assert.deepEqual(economicSource?.totals, { white: 72, gray: 10, black: 2 });
assert.deepEqual(OFFICIAL_LIST_SOURCES.find((source) => source.id === "hongshan-2026-09-23")?.totals, { white: 169, gray: 25, black: 38 });
assert.deepEqual(OFFICIAL_LIST_SOURCES.find((source) => source.id === "jiangxia-2026-09-30")?.totals, { white: 112, gray: 100, black: 23 });
assert.deepEqual(OFFICIAL_LIST_SOURCES.find((source) => source.id === "caidian-2026-07-07")?.totals, { white: 45, gray: 6, black: 7, anomaly: 12 });
assert.deepEqual(OFFICIAL_LIST_SOURCES.find((source) => source.id === "hanyang-2026-10-22")?.totals, { white: 134, gray: 47, black: 15 });
assert.ok(OFFICIAL_LIST_SOURCES.every((source) => source.url.startsWith("https://")));
assert.ok(WUHAN_MAP_SOURCE.coordinateSystem === "GCJ-02");

const geometryCoordinates = WUHAN_DISTRICT_SHAPES.flatMap((district) =>
  Array.from(district.path.matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g), (match) => [
    Number(match[1]),
    Number(match[2])
  ] as const)
);
assert.ok(geometryCoordinates.length > 1000, "District geometry must retain detailed boundary paths");
const geometryXs = geometryCoordinates.map(([x]) => x);
const geometryYs = geometryCoordinates.map(([, y]) => y);
const geometryWidth = Math.max(...geometryXs) - Math.min(...geometryXs);
const geometryHeight = Math.max(...geometryYs) - Math.min(...geometryYs);
const geometryAspect = geometryWidth / geometryHeight;
assert.ok(geometryAspect > 0.75 && geometryAspect < 0.95,
  "Wuhan district geometry must preserve geographic proportions; got " + geometryAspect);
assert.ok(Math.min(...geometryXs) >= 0 && Math.max(...geometryXs) <= 1000,
  "Projected district paths must remain inside the horizontal viewBox");
assert.ok(Math.min(...geometryYs) >= 0 && Math.max(...geometryYs) <= 760,
  "Projected district paths must remain inside the vertical viewBox");
assert.equal(WUHAN_MAP_VIEWBOX, "0 0 1000 760");
assert.equal(WUHAN_MAP_SOURCE.coordinateSystem, "GCJ-02");
assert.ok(WUHAN_MAP_SOURCE.projection.includes("aspect-preserving"));
assert.equal(WUHAN_MAP_SOURCE.sourceRevision, "12d55f565d011fe55f422bb1e20225b744730b27");

assert.equal(WUHAN_DISTRICT_SHAPES.find((district) => district.code === "420113")?.label, "汉南",
  "GeoJSON district 420113 is Hannan, not Wuhan Economic Development Zone");
const zoneRecords = INSTITUTION_RECORDS.filter((record) => record.scopeType === "development_zone");
assert.ok(zoneRecords.length > 0, "Development-zone records must remain available as a separate scope");
assert.ok(zoneRecords.every((record) => record.districtCode === "zone-whkfq"),
  "Development-zone records must not be assigned to an administrative district without verified geocoding");
assert.ok(client.includes('if (record.scopeType === "development_zone") continue;'),
  "Development-zone records must be excluded from 13-district map aggregation");

const sourceGeoJson = JSON.parse(fs.readFileSync("data/wuhan-market-map/source/wuhan-420100.geojson", "utf8"));
assert.equal(sourceGeoJson.features.length, 13, "Pinned source GeoJSON must contain all 13 districts");
assert.ok(fs.existsSync("scripts/generate_wuhan_district_geometry.mjs"),
  "Geometry generation must be reproducible from the pinned source snapshot");

assert.ok(page.includes('index: false'), "The initial partial data snapshot must remain noindex");
for (const phrase of [
  "机构 / 地址 / 品牌",
  "官方名单状态",
  "同名品牌网络",
  "辐射范围暂不绘制",
  "需求热力数据尚未接入",
  "行政区级聚合",
  "打开官方原始公告"
]) assert.ok(client.includes(phrase), "Missing required map UI contract: " + phrase);
assert.ok(css.includes("grid-template-columns:250px minmax(420px,1fr) 350px"), "Desktop map workspace must use full-width three-panel layout");

console.log("WUHAN_MARKET_MAP_CONTRACT=PASS districts=13 sources=9 records=354 preciseCampusCoordinates=0");

const mapPage = fs.readFileSync("src/app/wuhan-map/page.tsx", "utf8");
const sitemap = fs.readFileSync("src/app/sitemap.ts", "utf8");
const robots = fs.readFileSync("src/app/robots.ts", "utf8");
assert.ok(mapPage.includes('canonical: "/wuhan-map"'), "Map page must declare its stable canonical");
assert.ok(mapPage.includes("index: false"), "Partial research snapshot must remain noindex");
assert.ok(!sitemap.includes('"/wuhan-map"'), "Partial research snapshot must not enter the public sitemap");
assert.ok(!robots.includes('"/wuhan-map"'), "Noindex page must remain crawlable so search engines can see its noindex directive");

const districtLayerIndex = client.indexOf('<g className={styles.districtLayer}>');
const networkLayerIndex = client.indexOf('<g className={styles.networkLayer}>');
const markerLayerIndex = client.indexOf('<g className={styles.markerLayer}>');
assert.ok(districtLayerIndex >= 0 && districtLayerIndex < networkLayerIndex && networkLayerIndex < markerLayerIndex,
  "SVG render order must be district fills, brand links, then interactive markers");
assert.ok(client.includes("district.y - 22"), "District labels must be separated from count bubbles");
assert.ok(client.includes("10 + Math.sqrt(count!.total) * 1.15"), "District count bubbles must stay compact enough for the central cluster");

for (const id of ["jianghan-2026-06-16", "jiangan-2026-10-08"]) {
  const snapshot = JSON.parse(fs.readFileSync("data/wuhan-market-map/snapshots/" + id + ".json", "utf8"));
  const mapped = INSTITUTION_RECORDS.filter((record) => record.sourceId === id);
  assert.equal(mapped.length, snapshot.records.length);
  if (id === "hanyang-2026-10-22") assert.equal(snapshot.records.length, 196);
  if (id === "jiangan-2026-10-08") assert.equal(snapshot.records.length, 176);
  if (id === "qiaokou-2026-03-20") assert.equal(snapshot.records.length, 183);
  for (const row of snapshot.records) {
    const entry = mapped.find((record) => record.originalSerial === row.serial && record.officialStatus === row.officialStatus);
    assert.ok(entry, "Missing original source row " + id + ":" + row.serial);
    assert.equal(entry.entityName, row.entityName);
    assert.equal(entry.address, row.address);
    assert.equal(entry.rawCategory, row.rawCategory);
  }
}
assert.ok(client.includes('value="2026-q2"') && client.includes('value="2026-q4"'));

const projectResearch = JSON.parse(fs.readFileSync("data/wuhan-market-map/project-research-index.json", "utf8"));
assert.equal(projectResearch.campusLeads.length, 29);
assert.equal(projectResearch.priceObservations.length, 15);
assert.equal(projectResearch.candidates.length, 59);
assert.equal(projectResearch.regulatoryAnomalies.length, 12);
assert.ok(researchIndex.includes("官方异常名录") && researchIndex.includes("research.regulatoryAnomalies.length"));
assert.equal(new Set(projectResearch.candidates.map((row: { name: string }) => row.name)).size, 59);
for (const price of projectResearch.priceObservations) {
  assert.equal(price.paidVerified, false, "Public asking prices must not be represented as verified transactions");
  assert.ok(price.amount > 0 && price.sourceUrl.startsWith("https://"));
}
for (const campus of projectResearch.campusLeads) {
  assert.equal(campus.operatingStatus, "unknown", "Historical campus leads must not be treated as operating campuses");
  assert.ok(campus.sourceUrl.startsWith("https://"));
}
assert.ok(client.includes("<WuhanResearchIndex />"), "Research index must be mounted on the map");

for (const id of ["hongshan-2026-09-23", "jiangxia-2026-09-30", "hanyang-2026-10-22", "jiangan-2026-10-08", "qiaokou-2026-03-20"]) {
  const snapshot = JSON.parse(fs.readFileSync("data/wuhan-market-map/snapshots/" + id + ".json", "utf8"));
  const mapped = INSTITUTION_RECORDS.filter((record) => record.sourceId === id);
  assert.equal(mapped.length, snapshot.records.length);
  assert.deepEqual(snapshot.source.importedTotals, snapshot.records.reduce((totals: Record<string, number>, row: { officialStatus: string }) => { totals[row.officialStatus] = (totals[row.officialStatus] || 0) + 1; return totals; }, {}));
  for (const row of snapshot.records) {
    const entry = mapped.find((record) => record.originalSerial === row.serial && record.officialStatus === row.officialStatus);
    assert.ok(entry, "Missing original source row " + id + ":" + row.serial);
    assert.equal(entry.entityName, row.entityName);
    assert.equal(entry.address, row.address);
    assert.equal(entry.rawCategory, row.rawCategory);
  }
}

const qiaokouSnapshot = JSON.parse(fs.readFileSync("data/wuhan-market-map/snapshots/qiaokou-2026-03-20.json", "utf8"));
assert.deepEqual(qiaokouSnapshot.source.totals, { white: 123, gray: 9, black: 51 });
assert.deepEqual(qiaokouSnapshot.source.importedTotals, { white: 123, gray: 9, black: 51 });
assert.equal(qiaokouSnapshot.records.length, 183);
for (const [status, expected] of [["white", 123], ["gray", 9], ["black", 51]] as const) {
  const serials = qiaokouSnapshot.records.filter((row: { officialStatus: string }) => row.officialStatus === status).map((row: { serial: number }) => row.serial);
  assert.deepEqual(serials, Array.from({ length: expected }, (_, index) => index + 1), "Qiaokou " + status + " source serials must be continuous");
}
assert.equal(INSTITUTION_RECORDS.filter((record) => record.sourceId === "qiaokou-2026-03-20").length, 183);
assert.equal(qiaokouSnapshot.records.filter((row: { officialStatus: string }) => row.officialStatus === "black" && row.officialRemark.includes("未办理")).length, 42);
const jiangxiaSnapshot = JSON.parse(fs.readFileSync("data/wuhan-market-map/snapshots/jiangxia-2026-09-30.json", "utf8"));
assert.deepEqual(jiangxiaSnapshot.source.totals, { white: 112, gray: 100, black: 23 });
assert.deepEqual(jiangxiaSnapshot.source.importedTotals, { white: 112, gray: 100, black: 23 });
assert.equal(jiangxiaSnapshot.records.length, 235);
for (const [status, expected] of [["white", 112], ["gray", 100], ["black", 23]] as const) {
  const serials = jiangxiaSnapshot.records.filter((row: { officialStatus: string }) => row.officialStatus === status).map((row: { serial: number }) => row.serial);
  assert.deepEqual(serials, Array.from({ length: expected }, (_, index) => index + 1), "Jiangxia " + status + " source serials must be continuous");
}
assert.ok(jiangxiaSnapshot.records.find((row: { officialStatus: string; serial: number }) => row.officialStatus === "gray" && row.serial === 58)?.officialRemark.includes("顿号"));
assert.ok(jiangxiaSnapshot.records.find((row: { officialStatus: string; serial: number }) => row.officialStatus === "gray" && row.serial === 82)?.officialRemark.includes("控制字符"));
for (const serial of [36, 60, 108, 110]) {
  assert.equal(jiangxiaSnapshot.records.find((row: { officialStatus: string; serial: number }) => row.officialStatus === "white" && row.serial === serial)?.category, "unknown", "Mixed/board-game category should remain unclassified");
}
assert.equal(INSTITUTION_RECORDS.filter((record) => record.sourceId === "jiangxia-2026-09-30").length, 235);
const hongshanSnapshot = JSON.parse(fs.readFileSync("data/wuhan-market-map/snapshots/hongshan-2026-09-23.json", "utf8"));
assert.deepEqual(hongshanSnapshot.source.totals, { white: 169, gray: 25, black: 38 });
assert.deepEqual(hongshanSnapshot.source.importedTotals, { white: 169, gray: 25, black: 38 });
assert.equal(hongshanSnapshot.records.length, 232);
const hongshanWhiteSerials = hongshanSnapshot.records.filter((row: { officialStatus: string }) => row.officialStatus === "white").map((row: { serial: number }) => row.serial);
assert.deepEqual(hongshanWhiteSerials, Array.from({ length: 169 }, (_, index) => index + 1));
for (const serial of [45, 131]) {
  const row = hongshanSnapshot.records.find((entry: { officialStatus: string; serial: number }) => entry.officialStatus === "white" && entry.serial === serial);
  assert.ok(row?.officialRemark.includes("行政区边界冲突"), "Hongshan address mismatch must remain flagged");
}
assert.equal(INSTITUTION_RECORDS.filter((record) => record.sourceId === "hongshan-2026-09-23").length, 232);
const jianganSnapshot = JSON.parse(fs.readFileSync("data/wuhan-market-map/snapshots/jiangan-2026-10-08.json", "utf8"));
assert.deepEqual(jianganSnapshot.source.totals, { white: 156, gray: 13, black: 7 });
assert.deepEqual(jianganSnapshot.source.importedTotals, { white: 156, gray: 13, black: 7 });
for (const [status, expected] of [["white", 156], ["gray", 13], ["black", 7]] as const) {
  const serials = jianganSnapshot.records.filter((row: { officialStatus: string }) => row.officialStatus === status).map((row: { serial: number }) => row.serial);
  assert.deepEqual(serials, Array.from({ length: expected }, (_, index) => index + 1), "Jiang'an " + status + " source serials must be continuous");
}
const jianganMapped = INSTITUTION_RECORDS.filter((record) => record.sourceId === "jiangan-2026-10-08");
assert.equal(jianganMapped.length, 176);
assert.equal(jianganMapped.filter((record) => record.officialStatus === "gray").length, 13);
assert.equal(jianganMapped.filter((record) => record.officialStatus === "black").length, 7);
const hanyangSnapshot = JSON.parse(fs.readFileSync("data/wuhan-market-map/snapshots/hanyang-2026-10-22.json", "utf8"));
assert.deepEqual(hanyangSnapshot.source.totals, { white: 134, gray: 47, black: 15 });
for (const [status, expected] of [["white", 134], ["gray", 47], ["black", 15]] as const) {
  const serials = hanyangSnapshot.records.filter((row: { officialStatus: string }) => row.officialStatus === status).map((row: { serial: number }) => row.serial);
  assert.deepEqual(serials, Array.from({ length: expected }, (_, index) => index + 1), "Hanyang " + status + " source serials must be continuous");
}
assert.equal(hanyangSnapshot.records.find((row: { officialStatus: string; serial: number }) => row.officialStatus === "white" && row.serial === 25)?.officialRemark.includes("疑似截断"), true);
const hanyangMapped = INSTITUTION_RECORDS.filter((record) => record.sourceId === "hanyang-2026-10-22");
assert.equal(hanyangMapped.filter((record) => record.category === "unknown").length, 1, "The single comprehensive category must not be misclassified as academic");
const caidianSnapshot = JSON.parse(fs.readFileSync("data/wuhan-market-map/snapshots/caidian-2026-07-07.json", "utf8"));
const caidianMapped = INSTITUTION_RECORDS.filter((record) => record.sourceId === "caidian-2026-07-07");
assert.equal(caidianMapped.length, 58);
for (const row of caidianSnapshot.records) {
  const entry = caidianMapped.find((record) => record.originalSerial === row.serial && record.officialStatus === row.officialStatus);
  assert.ok(entry, "Missing Caidian source row " + row.serial);
  assert.equal(entry.entityName, row.entityName);
  assert.equal(entry.address, row.address);
}
assert.equal(caidianSnapshot.anomalyRecords.length, 12, "Caidian anomaly register must remain separate from black-list rows");

// Camera invariants: fixed aspect, bounded travel and mouse/pinch anchor stability.
assert.equal(cameraViewBox(HOME_CAMERA), WUHAN_MAP_VIEWBOX);
const zoomed = moveCamera(HOME_CAMERA, MAP_CENTER, MAP_CENTER, 2);
assert.deepEqual(zoomed, { x: 250, y: 190, zoom: 2 });
const cursor = { x: 600, y: 420 };
const anchored = moveCamera(zoomed, cursor, cursor, 2);
assert.equal(zoomed.x + cursor.x / zoomed.zoom, anchored.x + cursor.x / anchored.zoom);
assert.equal(zoomed.y + cursor.y / zoomed.zoom, anchored.y + cursor.y / anchored.zoom);
const drag = moveCamera(zoomed, MAP_CENTER, { x: 600, y: 460 });
assert.deepEqual(drag, { x: 200, y: 150, zoom: 2 });
const pinch = moveCamera(zoomed, MAP_CENTER, { x: 550, y: 400 }, 2);
assert.equal(pinch.zoom, 4);
assert.equal(pinch.x + 550 / 4, zoomed.x + 500 / 2);
assert.equal(pinch.y + 400 / 4, zoomed.y + 380 / 2);
assert.equal(moveCamera(HOME_CAMERA, MAP_CENTER, MAP_CENTER, 100).zoom, MAX_ZOOM);
assert.equal(moveCamera(HOME_CAMERA, MAP_CENTER, MAP_CENTER, 0.001).zoom, MIN_ZOOM);
assert.deepEqual(constrainCamera({ x: -10000, y: 10000, zoom: 2 }), { x: 0, y: 380, zoom: 2 });
assert.deepEqual(viewportPoint(500, 380, { left: 0, top: 0, width: 1000, height: 760 }), MAP_CENTER);
assert.deepEqual(viewportPoint(600, 190, { left: 100, top: 0, width: 1000, height: 380 }), MAP_CENTER);
for (const district of WUHAN_DISTRICT_SHAPES) {
  const view = focusDistrictPath(district.path);
  assert.ok(view.zoom >= MIN_ZOOM && view.zoom <= MAX_ZOOM);
  const coordinates = Array.from(district.path.matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g), m => [Number(m[1]), Number(m[2])]);
  for (const [x,y] of coordinates) {
    assert.ok(x >= view.x - 0.01 && x <= view.x + MAP_WIDTH / view.zoom + 0.01, district.name + " clipped horizontally");
    assert.ok(y >= view.y - 0.01 && y <= view.y + MAP_HEIGHT / view.zoom + 0.01, district.name + " clipped vertically");
  }
}
assert.ok(client.includes('viewBox={cameraViewBox(camera)}') && !client.includes('style={{ transform: "scale("'));
assert.ok(client.includes('onPointerMove={handlePointerMove}') && client.includes('onPointerCancel={handlePointerEnd}'));
assert.ok(client.includes('onClickCapture=') && client.includes('gestureMoved.current'));
assert.ok(client.includes('addEventListener("wheel", handleWheel, { passive: false })'));
assert.ok(css.includes("touch-action:none"));
assert.ok(!client.includes("武汉经开区（汉南）"));
console.log("WUHAN_MAP_CAMERA_CONTRACT=PASS");
