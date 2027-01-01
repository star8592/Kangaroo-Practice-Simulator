# Mathematics Education OS Phase 0：只读代码与数据审计（2027-01-01）

状态：只读审计记录；不代表数据库迁移、真实学生试点或生产部署已完成。  
审计对象：SOC THINK / Kangaroo-Practice-Simulator；本地 Z890 工作区及 GitHub 当前 main 可读取文件。  
安全边界：未修改本地项目、未触碰生产、未读取或导出任何学生个人记录正文。

## 1. 仓库与工作区风险

本地权威工作目录：/mnt/disk1/Code/Math-Competition-Lab（符号链接至 /mnt/disk1/Code/Kangaroo-Practice-Simulator）。

本次只读检查时，本地 main：
- HEAD：87fe881f（feat(auth): add secure WeChat QR parent login）；
- 相对 origin/main：本地领先 4、落后 636；
- 工作区存在多项已修改文件和未跟踪目录/文件，包含题库、考试组件、工程文档、语音朗读、多个 worktree 等内容。

结论：这是高风险脏工作区，不能 reset、clean、stash、checkout、pull、rebase 或覆盖；也不能把它直接当作最新 main 的干净构建环境。后续代码变更应在核实最新远端基线、明确保护现有改动后，使用独立 worktree/分支实施。当前仅在 GitHub 独立设计分支写入文档。

独立设计分支：design/math-education-os-evolving-homework-v1  
设计合同提交：35f8b70bda2d62392c3457be6fe776f38fc7e98b

## 2. 现有题库与题源治理能力

### 2.1 当前 Question 结构（远端 main 文件证据）

文件：src/lib/types.ts，远端 blob：
698d3e04f0b9eea955f80d28678c4122bc3f2169

当前 Question 已有：
- id、year、level、grades、language、questionNo、points、concept；
- stem/stemEn、choices/choicesEn、answer/solution；
- sourceFile、sourceMeta（类型仍为 unknown）；
- asset URLs、localized、review、examReady；
- MathVerification（verified/failed/unsupported/pending；deterministic/symbolic/lean/human_reviewed）。

当前 ExamProfile 已有 sourceRegistryId 与 rightsPolicy 摘要字段、competitionId、formatId、paperType、gradeBand、timing 等。

缺口：
- Question 未见强类型 canonical_hash、source_id、source_artifact_id、provenance_type、parent_question_id、adaptation_method、question_version、semantic_family；
- sourceMeta 为 unknown，难以在编译期保证来源字段完整；
- year 为必填 number，不适合无年份、年份未知或长期经典资料的来源表达；
- 当前 ExamBundle 组织考试卷，不等于开放式题目内容图谱或教师作业题库。

### 2.2 已有来源权利注册表

文件：private/source-registry/competition_sources.json（本地只读快照），包含20个来源条目。注册字段覆盖来源组织、采集模式、权利类别、审核状态、publicQuestionDisplay、commercialUse、attributionRequired、证据URL和书面依据。

文件：private/source-registry/README.md；远端 main blob：
0b349de9686c8f4fe55f8da47071dfd477a90ad7

现有原则明确区分“可发现/可下载/可索引”与“可公开展示/可商业使用”。当前网站标记为 noncommercial-free；部分题源可以内部收录但不能直接公开展示。CEMC来源登记为CC BY-NC 4.0并要求署名；UKMT、部分袋鼠赛区、HMMT、Purple Comet等仍有不同程度的复核/许可限制。

题库公开交付门控：
文件：src/lib/question-bank.ts；远端 main blob：
865eeedfa834abf44fff690195fe31753973aafc

isStudentReady 检查中英文交付、翻译审核、视觉完整性和 review 状态；isExamBundleStudentReady 还会按 sourceRegistryId 检查 publicQuestionDisplay。来源注册表缺失或解析失败时，已声明来源采用保守失败策略。

结论：已有来源治理基础值得复用，不应新建平行 rights registry。零付费采集政策可与现有来源门控共存：不购买任何资料；公开免费访问不自动等于允许对外完整再发布；遇到访问控制或付费墙不绕过，继续寻找免费来源或制作经验证的原创/改编题。内部研究、课堂使用、公开网页展示和商业用途分别记录。

### 2.3 当前本地数据快照（仅用于容量观察）

对本地 private/exams/*.json 做只读计数：
- 419 个试卷/题包 JSON 文件；
- 10,931 条题目记录（文件内 questions 数组求和，未做跨卷去重，不代表独立题数或全部已审核）；
- 题包年份元数据覆盖2000—2026，另有3个题包年份未知；
- 已看到奥地利、德国、葡萄牙、澳大利亚AMC、加拿大CEMC、MAA AMC及袋鼠样题等多国/多赛制资源。

上述数量是本地数据快照统计，不是远端 GitHub main 数据量、学生可见题量或 rights-cleared 题量。必须由正式数据盘点脚本动态生成，不能写死在产品宣传或题库指标中。

另有独立仓库 star8592/Math-Kangaroo-Archive。其 README 记载的最近快照日期为2026-09-16：1,291个文件、847个PDF、427个HTML、1,584条结构化公开样题记录。该数字是仓库README中的历史快照，尚未在本轮重新运行完整性检查；下一轮应核实当前实际本地档案路径和增量情况。

### 2.4 已有数据发布管线

文件：docs/PRODUCTION_QUESTION_DATA.md；远端 main blob：
e70cfcef3393fc8c7628a289b45664b54dd6520f

已区分：
raw source → extraction/OCR → SOURCE_VERIFIED → TRAINING_READY / STUDENT_READY。
训练专用资料可进入受保护的训练表面，但不代表学生端公开发布资格。正式题库数据发布有 dry-run、哈希、备份、回滚、构建及 smoke test 要求。

结论：应把新题源扩展纳入现有 ingestion 与发布生命周期，而不是新建另一条不受控的下载/发布链。

## 3. 现有作答行为与学情分析

### 3.1 已实现的考试行为事件

文件：src/lib/attempt-store.ts；远端 main blob：
99996d0929b4c990a1dd2cdf6b1a66d03a616a17

已有 ExamEvent：type、questionId、at、value。已有 QuestionBehavior：
- selected、correct、correctAnswer、points、concept；
- dwellMs、firstAnswerMs；
- answerChanges、flagCount、answerHistory；
- awayMs、tabAwayCount；
- reviewSnapshot（冻结当时题干、选项、解析及图片引用）。

提交使用 user/exam/session 锁避免重复评分竞争；作答行为可用于回溯。现有时间指标已尝试扣除离开页面时段。

### 3.2 已实现的学生分析

文件：src/lib/student-analytics.ts；远端 main blob：
c221162f463889df75fe468bed9f8bcaea563489

现有分析包含：
- 正确/错误/空题、准确率和考试得分趋势；
- 题目停留时间中位数、概念维度表现；
- 改答案净收益、快速失分和卡题信号；
- 页面切出行为；
- 题目分值段、卷面前中后段分析；
- 口算训练会话和计算训练计划；
- 数据量不足时的画像置信度/提示。

这意味着“收集速度、正确率、修改行为并形成学生画像”不是从零开始；应复用既有 attempt 与 analytics 基础。

### 3.3 本轮确认的学情缺口

当前考试行为模型不等于完整课堂/课后作业模型。尚未在当前数学主线代码中确认：
- 课堂作业与课后独立作业的任务类型及生命周期；
- 逐级提示、教师/家长辅助和辅助发生时点；
- 结构化步骤过程、部分得分及步骤级错误证据；
- 统一错误分类、错误严重程度及教师复核状态；
- 陌生情境迁移任务和延迟复测关联；
- 作业版本、题目版本、皮肤版本与作答证据绑定；
- 学生班级/班型分组与数学教师布置任务的端到端主线。

不能把缺少的字段伪装成已有数据，也不能仅凭现有停留时间推断学生认知状态。active time 还需要处理页面隐藏、网络断开、暂停、设备休眠及跨设备续作。

## 4. 现有作业能力的相邻资产

在本地 worktree Kangaroo-Practice-Simulator-worktrees/wuhan-direct-buyout 中发现：
- StudentClassAssignments.tsx；
- student-class-assignment-model.ts；
- TeacherClassOverview.tsx、TeacherClassOverview 等教师/学生界面；
- class_assignments、assignment_receipts、assignment_attempt_links 等 Accent 英语课堂相关表与服务；
- test_student_class_assignments_r1.ts 验证作业状态模型。

该 worktree 分支 feat/wuhan-direct-buyout-20261229 当时落后 origin 17 个提交；功能主要服务英语跟读/词汇课堂，不是数学作业系统。它可作为教师发布、学生领取、提交回执、历史记录和教师反馈的工作流参考，但不能直接视为数学作业已实现，也不能未经代码、迁移和权限审查就复用其数据库表。

## 5. 当前架构判断

| 能力 | 审计结论 | 证据/限制 |
|---|---|---|
| 现有数学题库 | 已有 | ExamBundle/Question，419个本地题包快照；非完整去重题库 |
| 题源注册与公开展示门控 | 已有 | competition_sources.json + isStudentReady |
| 题目数学验证状态 | 已有基础 | MathVerification类型；不等于所有题均 verified |
| 题目版本/改编谱系 | 缺口 | 当前 Question 未见强类型 lineage/version |
| 考试逐题行为记录 | 已有 | ExamEvent / QuestionBehavior |
| 学生考试画像 | 已有 | student-analytics.ts |
| 数学课堂作业系统 | 未在当前主线确认 | 不能以英语 worktree 代替 |
| 数学课后作业系统 | 未在当前主线确认 | 需要端到端审计 |
| 提示/错因/步骤级数据 | 部分缺失 | 现有事件类型不足以支持完整诊断 |
| 迁移/延迟复测 | 未确认完整实现 | 需要新任务关系和未见题规则 |
| 游戏体验皮肤 | 有独立试玩原型 | 尚未接入正式作业/身份/学情主线 |
| PostgreSQL实际迁移状态 | 本轮未完成 | 未检查运行数据库与完整迁移回执 |

## 6. 增量实施建议

### P0：先补审计证据，不写生产代码
1. 以 GitHub 最新 main 为代码审计基准；安全处理本地脏工作区和落后分支，禁止破坏现有未提交工作。
2. 读取真实数据库迁移、表结构、索引、tenant/user权限和现有作业接口；目前数据库部分仍为 unknown。
3. 盘点 question bundle、source registry、Math-Kangaroo-Archive、本地教学资料库的实时数量、年份、地区、来源和权利状态。
4. 定义统一 QuestionProvenance 与 QuestionVersion 的增量类型；保持历史 Question 兼容。
5. 明确课堂/课后/延迟/迁移四类任务的业务状态机。

### P1：最小纵向切片（独立研发分支、无生产变更）
- 教师为指定班级发布一份课堂数学任务；
- 同一知识目标生成一份课后独立任务；
- 题目同时支持原题显示和明确标注的情境改编；
- 游戏皮肤与简洁练习皮肤共享题目、评分和事件合同；
- 记录首答、修改、提示、辅助、活动时间、提交和错误证据；
- 教师查看班级汇总，学生查看个人反馈；
- 增加未见的迁移题及延迟复测；
- 每条作答绑定 assignment/question/scoring/presentation version。

### P2：试点和校准
在取得适当授权后进行小范围教师试教；区分课堂辅助和课后独立证据。按年级、班型、题目难度和样本量分析参与、正确、用时、错误、迁移和保持，不以单一速度或游戏时长排名。建立人工复核、数据纠错和隐私最小化机制。

## 7. 本轮明确未做事项

- 未修改本地代码、未修改数据库、未部署生产；
- 未清理/覆盖任何本地未提交工作；
- 未下载或购买新题源；
- 未对10,931条记录宣称已去重、已核验或全部可公开展示；
- 未读取学生个人答题数据正文；
- 未把英语课堂作业实现误称为数学作业系统；
- 未把本设计合同或本次只读审计误称为功能已上线。

下一步必须先完成真实数据库结构和权限审计，再设计最小数学作业纵向切片。