import assert from "node:assert/strict";
import fs from "node:fs";
import {
  INSTITUTION_RECORDS,
  OFFICIAL_LIST_SOURCES,
  type OfficialStatus
} from "../src/data/wuhan-market-map";
import { WUHAN_DISTRICT_SHAPES, WUHAN_MAP_SOURCE } from "../src/data/wuhan-district-geometry";

assert.equal(WUHAN_DISTRICT_SHAPES.length, 13, "Wuhan district map must contain 13 administrative districts");
assert.equal(OFFICIAL_LIST_SOURCES.length, 4, "v0.1 must register four official district snapshots");
assert.equal(INSTITUTION_RECORDS.length, 41, "v0.1 structured sample count changed; update the project documentation with the data");
assert.equal(new Set(INSTITUTION_RECORDS.map((record) => record.id)).size, INSTITUTION_RECORDS.length, "Institution IDs must be unique");

const districtCodes = new Set(WUHAN_DISTRICT_SHAPES.map((district) => district.code));
const sourceIds = new Set(OFFICIAL_LIST_SOURCES.map((source) => source.id));
for (const record of INSTITUTION_RECORDS) {
  assert.ok(record.entityName.trim(), "Institution name is required: " + record.id);
  assert.ok(record.address.trim(), "Original address is required: " + record.id);
  assert.ok(districtCodes.has(record.districtCode), "Unknown district code: " + record.id);
  assert.ok(sourceIds.has(record.sourceId), "Missing official source: " + record.id);
  assert.equal(record.locationPrecision, "district", "Do not publish an unverified exact campus coordinate: " + record.id);
}

const expectedCounts = new Map([
  ["420113", 8],
  ["420112", 7],
  ["420106", 20],
  ["420107", 6]
]);
for (const [districtCode, expected] of expectedCounts) {
  assert.equal(INSTITUTION_RECORDS.filter((record) => record.districtCode === districtCode).length, expected);
}
assert.equal(new Set(INSTITUTION_RECORDS.map((record) => record.districtCode)).size, 4);

const statusTotals = INSTITUTION_RECORDS.reduce(
  (totals, record) => {
    totals[record.officialStatus] += 1;
    return totals;
  },
  { white: 0, gray: 0, black: 0 } satisfies Record<OfficialStatus, number>
);
assert.deepEqual(statusTotals, { white: 37, gray: 2, black: 2 });

const economicSource = OFFICIAL_LIST_SOURCES.find((source) => source.id === "whkfq-2026-q3");
assert.deepEqual(economicSource?.totals, { white: 72, gray: 10, black: 2 });
assert.ok(OFFICIAL_LIST_SOURCES.every((source) => source.url.startsWith("https://")));
assert.ok(WUHAN_MAP_SOURCE.coordinateSystem === "GCJ-02");

const page = fs.readFileSync("src/app/wuhan-map/page.tsx", "utf8");
const client = fs.readFileSync("src/components/WuhanMarketMapClient.tsx", "utf8");
const css = fs.readFileSync("src/components/WuhanMarketMap.module.css", "utf8");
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

console.log("WUHAN_MARKET_MAP_CONTRACT=PASS districts=13 sources=4 records=41 preciseCampusCoordinates=0");

const mapPage = fs.readFileSync("src/app/wuhan-map/page.tsx", "utf8");
const sitemap = fs.readFileSync("src/app/sitemap.ts", "utf8");
const robots = fs.readFileSync("src/app/robots.ts", "utf8");
assert.ok(mapPage.includes('canonical: "/wuhan-map"'), "Map page must declare its stable canonical");
assert.ok(mapPage.includes("index: false"), "Partial research snapshot must remain noindex");
assert.ok(!sitemap.includes('"/wuhan-map"'), "Partial research snapshot must not enter the public sitemap");
assert.ok(!robots.includes('"/wuhan-map"'), "Noindex page must remain crawlable so search engines can see its noindex directive");
