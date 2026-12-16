# 武汉教培市场动态地图｜数据字典

## 核心实体

| 实体 | 主键 | 关键字段 | 说明 |
|---|---|---|---|
| Brand | brand_id | canonical_name、aliases、brand_confidence | 品牌层；名称相似不自动合并 |
| LegalEntity | entity_id | legal_name、uscc、legal_status、license_no | 办学主体/经营主体 |
| Campus | campus_id | entity_id、brand_id、address、district_code、geo_id、campus_status | 实际校区或教学点 |
| Course | course_id | campus_id、subject、grade_band、course_name、curriculum、class_size | 课程供给 |
| PriceObservation | price_id | course_id、amount、currency、unit、observed_at、evidence_id | 真实价格记录 |
| OfficialListSnapshot | snapshot_id | district_code、source_id、published_at、list_period | 官方公告快照 |
| OfficialListEntry | entry_id | snapshot_id、entity_id、campus_id、official_status、raw_category、remark | 白/灰/黑名单条目 |
| RiskEvent | event_id | entity_id、campus_id、event_type、event_date、severity、evidence_id | 官方或可核验经营事件 |
| SourceEvidence | evidence_id | url、publisher、published_at、captured_at、quote、source_type | 可追溯证据 |
| GeoLocation | geo_id | longitude、latitude、coordinate_system、precision、geocoder、verified_at | 地理位置及精度 |
| Coverage | coverage_id | brand_id、campus_id、coverage_type、radius_km、confidence、evidence_id | 服务/招生辐射范围 |
| DemandSignal | signal_id | district_code、subject、period、signal_type、value、source_id | 区域聚合需求信号 |

## 官方名单分类

`official_status` 只允许：

- `white`：对应公告中的白名单
- `gray`：对应公告中的灰名单
- `black`：对应公告中的黑名单
- `not_listed`：在该期公告中未出现（不能等同无资质）
- `unknown`：来源不完整或尚未核实

官方名单分类必须绑定 `snapshot_id`。不能把某一季度的白名单直接写成永久的 `legal_status`。

## 地理精度等级

| 等级 | 枚举 | 地图展示 |
|---|---|---|
| G0 | `district` | 行政区聚合点，不是实际校区坐标 |
| G1 | `street_or_landmark` | 街道/商圈级范围，显示模糊范围 |
| G2 | `building` | 已核验楼宇坐标 |
| G3 | `campus_entrance` | 已核验校区入口坐标 |

任何覆盖圈都必须有 `coverage_type`、证据、置信度和计算方法。不能根据品牌名气或名单条数臆造公里半径。

## 课程类别

标准分类：

- 学科类：语文、数学、英语及国家课程标准对应学科。
- 科技类：编程、机器人、人工智能、科学实验、创客等。
- 文化艺术类：音乐、美术、书法、舞蹈等。
- 体育类：体育、运动训练等。
- 综合素养类：阅读表达、演讲、综合实践等。
- 待核实：原始公告类别不清楚或课程内容与审批类别待核验。

保留 `raw_category` 原文，不因宣传用语擅自更改监管类别。

## 风险事件类型

- `official_gray_list`：官方灰名单
- `official_black_list`：官方黑名单
- `official_stop_order`：官方责令停止/关停
- `official_suspension`：官方停办记录
- `business_deregistration`：市场主体注销
- `address_change`：迁址或地址变更
- `refund_dispute`：可核验退费纠纷
- `unverified_report`：未经独立核验的线索

界面用语必须保留事件原始类型。黑名单、灰名单、停办、注销和媒体投诉不能统称“暴雷”。

## 品牌与主体关系

关系枚举：

- `same_display_name`：同名线索
- `official_branch_of`：官方资料明确的分支关系
- `same_legal_entity`：同一法律主体
- `franchise_relation`：有证据的加盟关系
- `unverified_relation`：待核验

同名品牌线索可以在地图上用虚线显示，但必须在 UI 标明“主体关系未确认”。

## 首期静态数据映射

首期文件：

- `src/data/wuhan-market-map.ts`
- `src/data/wuhan-district-geometry.ts`

首期机构条目全部使用 `locationPrecision = district`。未来获得精确坐标后，应新增 G2/G3 记录并保留原始地址和地理编码证据，不得直接覆盖原始公告。


## 行政区几何来源与投影

- 原始快照：`data/wuhan-market-map/source/wuhan-420100.geojson`，包含武汉13个区级 Feature。
- 上游来源：DataV.GeoAtlas，经 `xiedajian/china-geojson-offline` 离线镜像；固定上游文件 blob `12d55f565d011fe55f422bb1e20225b744730b27`。
- 坐标系：GCJ-02。
- 生成命令：`npm run generate:wuhan-map-geometry`；生成器为 `scripts/generate_wuhan_district_geometry.mjs`。
- 投影：局部等距圆柱近似（经度乘以平均纬度余弦，纬度保持线性），横纵轴使用同一比例尺，保持武汉行政区整体地理长宽比例。
- 边界简化容差：0.55 SVG 像素；原始 GeoJSON 保留在仓库中，生成路径可重复构建。
- 该几何只服务于行政区级可视化，不是测绘成果、权属边界或导航数据。


## 行政区与开发区的边界口径

- 地图的13个基础面使用国家行政区划代码对应的武汉市行政区，不把开发区当作第14个行政区。
- 武汉经开区、东湖高新区、长江新区等按独立管理范围记录；管理范围与行政区可能交叉，不能仅凭名单发布机关将机构归属到某个行政区。
- `scopeType="development_zone"` 表示开发区管理口径；`districtCode="zone-whkfq"` 是武汉经开区独立范围标识，不是行政区划代码。
- 开发区来源记录保留在机构总库和来源清单中，但在具体校区地址完成地理编码及行政区交叉核验前，不计入13区行政区气泡和覆盖率。
- 420113 的正式行政区标签为“汉南区”；不能将其改名为“武汉经开区”。
