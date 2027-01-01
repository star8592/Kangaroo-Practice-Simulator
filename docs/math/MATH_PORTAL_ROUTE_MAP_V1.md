# SOC THINK 数学教学体系门户路由 V1

状态：独立研发分支实现；待 CI、PR 审核及正式发布验收。生产环境尚未变更。

## 1. 发布位置与边界

数学教学体系统一入口：`https://socthink.cn/math/`。

该入口是现有 SOC THINK Next.js 应用内的 App Router 子目录，不新增域名、服务器、端口、身份系统、支付系统或学生数据库。生产仍使用 `socthink-math.service` 和 `/opt/socthink-math`，Nginx 继续把应用请求转发至既有 Next.js 服务。

既有根路径保留为兼容入口，不删除、不改写历史考试链接。本次把原 `/math` 国际竞赛主页迁至 `/math/competitions`，由 `/math` 承担数学教学总门户。

## 2. 路由地图

| 路由 | 作用 | 当前状态 |
|---|---|---|
| `/math/` | 数学教学总览和统一导航 | 已实现门户页面 |
| `/math/curriculum/` | 启蒙至小学一年级课程蓝图 + G1—G12计算能力地图 | 已接入现有课程JSON和年级训练配置 |
| `/math/training/` | 数学训练中心 | 已接入现有训练入口 |
| `/math/training/calculation/` | 原有1—12年级口算/巧算训练 | 复用原ArithmeticDashboard和主站游客身份 |
| `/math/training/guide/` | 年级计算训练指南 | 复用现有MathPracticeLanding |
| `/math/questions/` | 题库总入口 | 已实现 |
| `/math/questions/resources/` | 试卷资源库 | 复用现有Rust训练目录读取服务；本地开发机未配置Rust目录服务，生产既有 `/resources` 当前返回200 |
| `/math/competitions/` | 国际数学竞赛旧主页及模拟入口 | 原ClassicMathShell迁入，旧竞赛与答题能力保留 |
| `/math/homework/` | 课堂、课后、延迟复测、迁移任务体系说明 | 开发中，noindex；不伪造数学作业数据 |
| `/math/games/` | 游戏化体验皮肤目录 | 规划中，noindex；不宣称游戏已全部上线 |
| `/math/learning/` | 个人数学学习报告 | 复用主站学生报告，noindex |
| `/math/teacher/` | 数学教师工作台入口 | 复用主站统一教师工作空间，noindex |

## 3. 复用规则

- 继续使用主站现有家长/学生/教师身份和会话。
- 继续使用中央题库、题源注册表、数学验证、考试、错题和学习报告服务。
- 游戏只作为呈现层，不创建独立成绩或学生身份权威。
- 既有根路径 `/arithmetic`、`/math-practice`、`/resources`、`/student`、`/review`、`/competitions` 保留，避免破坏书签、外链和现有小程序入口。
- 本次不执行数据库迁移，不更改真实订单、权益或支付。

## 4. 内容与隐私

公开课程页只展示通用课程蓝图和单元内容，不输出课程JSON中单独的个性化学生试点、个人观察、兴趣或能力记录。未完成审核的课程单元标注为“课程蓝图”，不能冒充已发布课件或完整教学包。

尚未完成端到端验收的作业与游戏页面设为 noindex，不进入 sitemap。公开 sitemap 只包含已可匿名访问的门户、课程地图、训练指南、资源目录和竞赛入口。

## 5. 发布验收

- `npm run test:math-curriculum`
- `npm run test:math-portal`
- `npm run test:rights`
- ESLint 与 TypeScript 检查
- Next.js production build 与 CI
- 对 `/math/`、课程地图、训练、题库、竞赛入口进行真实浏览器检查
- 生产发布沿用 GitHub main 唯一代码源、CI green、自动拉取、构建、健康检查、`/api/release` 精确SHA和自动回退规则

本合同不授权直接修改生产。只有代码合并main并通过既有自动发布与Production Receipt验收后，才可称为正式上线。
