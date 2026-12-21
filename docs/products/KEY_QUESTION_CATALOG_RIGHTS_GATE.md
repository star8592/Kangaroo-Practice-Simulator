# 关键题中央题库：商业授权门禁与只读发布

状态：研发实现与隔离副本测试通过；尚未对中央生产目录执行迁移，尚无题目获得商业授权。

## 当前真实状态

中央库：`/mnt/disk1/EducationCorpus/K12_Math_Corpus/catalog.sqlite`。

只读检查基线：101份学校试卷、902条学校题目候选；`verified_question_revisions=0`。当前中央库尚不存在 `paper_content_rights` 和 `key_question_publishable_revisions`。学校候选题仍然是内部采集/复核资料，不可对外发布。

## 两道独立门禁

1. 数学质量门禁：现有 `verified_question_revisions` 视图，要求来源SHA匹配、源文件哈希校验、结构化题干、选项/图形字段、六类检查同一 payload SHA 全部通过、至少两名不同复核人通过、没有任何 fail。
2. 商业权利门禁：新增 `paper_content_rights`，要求明确权利主体、权利依据、证据位置和证据SHA，授权覆盖题干、答案/解析和图形，并明确商业展示、再分发权；地域、署名、有效期和撤销状态均可查询。

唯一可供产品导出的视图为 `key_question_publishable_revisions`。公开可下载、内部拥有文件、学校/老师曾经分享、题目已OCR、题目已人工核对，均不等于获得商业展示/再分发权。无书面许可或可验证开放许可时不得登记为商业授权。

## 迁移与发布

- SQL（必须按顺序）：先执行 `ops/key-question/catalog/002_independent_review_checks.sql`，再执行 `ops/key-question/catalog/001_paper_content_rights.sql`。
- `revision_check_reviews` 以 `(revision_id, check_name, reviewer)` 为主键，允许两名复核人分别对六类检查作独立决定；旧 `revision_checks` 保留为迁移来源/历史表，不再作为正式发布判定依据。旧检查记录即使被迁入，也只有一名复核人时不能通过新门禁。
- 迁移只创建权利登记表、索引和双门禁视图；没有任何 INSERT，不给任何既有试卷自动授权。
- 先备份中央 SQLite 数据库（使用 SQLite backup API 或一致性备份，包含 WAL 状态），在备份副本执行迁移和验收；再由数据管理员审查迁移结果。迁移不能在本次产品构建/Next.js postbuild/网站部署里自动执行。
- 迁移后仍应为0条可发布题目，直到逐份录入可核验授权。不可用“默认允许”或批量把 `公开可下载` 转成商业许可。
- 导出器：`scripts/key-question/export_verified_catalog.py`，只读连接中央 SQLite，只查询 `key_question_publishable_revisions`，不导出原卷绝对路径和本地证据路径；原子写出带版本号和SHA256的 JSON 清单。
- 生产网站只消费发布快照，不直接访问 Z890 文件路径，不直连中央 SQLite，不允许前端提交或篡改题目答案、来源或权益。

## 验收

`npm run test:key-question-rights` 在隔离副本中测试：两项迁移可重复执行；每类检查缺少第二名复核人不发布；任何 fail 阻断；未授权不发布；授权后通过；缺少再分发权不发布；过期不发布；撤销立即阻止；原始中央数据库以只读方式打开。此测试不修改中央正式库，也不代表已有真实题目获得授权。

当前中央正式库未安装迁移，直接运行导出器必须失败关闭，错误为 `commercial rights migration missing; fail closed`。这是预期保护，不是部署故障。


## 网站读取端点

SOCTHINK 提供 GET /api/key-question/catalog 和 POST /api/key-question/blueprints/preview。两者都要求有效关键题会员；发布清单由 SOCTHINK_KEY_QUESTION_CATALOG_PATH 指定，且必须配置匹配的 SOCTHINK_KEY_QUESTION_CATALOG_SHA256。浏览器不接触中央 SQLite。


## 现有竞赛题源注册表修正

SOCTHINK 原有 question-bank 的来源检查此前对缺失 sourceRegistryId 返回允许，形成 fail-open。现已改为缺少来源ID、注册表不存在或来源未登记一律拒绝学生端展示。对当前工作区 private/exams 的419份文件进行只读盘点，只有一个缺少 sourceRegistryId 的 before-bilingual 旧版本文件，且现有加载器本就跳过该文件；其余418份均有来源ID。明确获准公开展示的 MAA sample 仍通过；历史档案、未知来源和缺少来源ID均被阻断。
