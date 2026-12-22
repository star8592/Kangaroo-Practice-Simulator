# SOCTHINK 家庭身份与学生档案绑定｜R1–R2 增量研发合同（2026-12-22）

## 状态与边界

本文件是 R1（家长身份持久化）与 R2（家长—学生绑定）的实施合同，不代表代码已实现、迁移已执行或生产已发布。基线为当前 `main` 上的真实实现。

本轮只建立身份模型、数据迁移与 API/测试边界；未触碰生产数据库、用户数据、微信凭据、现有作业和录音。

## 一、代码基线证据

1. `src/lib/parent-auth.ts`
   - 家长身份为 `par_...`，微信 UnionID/OpenID 与平台显示名分离。
   - 家长会话使用 `socthink_parent_session` HttpOnly Cookie，30 天 TTL，`sessionVersion` 支持整体撤销。
   - 家长资料当前由受保护的 `parents.json` 保存；不能把此文件或微信 OpenID 暴露给学生端。
2. `src/lib/classroom-web-core.ts`
   - `Actor` 目前同时持有 `masterId`（家长身份）和 `accountId`（课堂账号）。
   - `learnerId(masterId)` 生成稳定课堂 UUID。
   - 当前 `actor()` 将家长身份直接映射为一个学习账号；`ensureAccount()` 写入 `socthink:parent:<par_id>`。
   - `actorForClassroomRequest()` 已支持管理员只读预览，但尚无家长选择孩子的受限上下文。
3. `src/lib/classroom-web-student.ts`
   - 学生班级目录、作业、领取、提交、跟读尝试和教师反馈均按 `a.accountId` 读取或写入。
   - 因此切换学生必须改变被授权的 student `accountId`，不能仅改变前端显示名称。
4. `ops/db/20261117_accent_independent_class_invitations.sql`
   - 现有课堂表使用 FORCE RLS；当前策略围绕 `app.account_id` 与 `app.tenant_id`。
   - 新增家庭绑定必须加入独立的 guardian scope，不得放宽教师租户隔离或学生自我可见策略。
5. `src/features/english/pronunciation/JoinClassClient.tsx`
   - 入班当前依赖家长微信会话、平台显示名及教师批准；没有独立家庭孩子选择。

## 二、必须保持的兼容规则

- 不改写任何现有 `par_...`、UnionID、OpenID、教师授权或支付身份。
- 不重算、不替换、不删除现有课堂 account UUID。
- 既有家长对应的历史学习身份继续使用原 `learnerId(parent.id)`；录音、评分、作业提交和教师反馈继续归属于原账号。
- 第一次建立家庭档案时，为旧家长建立一个“历史默认学生档案”映射到原 account UUID。不能把历史记录复制到新 UUID。
- 新增孩子使用独立、稳定的 student account UUID；家长会话只证明监护人身份，不自动授予教师权限。
- 一个家长可关联多个孩子；同一孩子可由多个经验证的监护人共同管理。解绑只撤销关系，不删除孩子学籍、作业、录音或评分。
- 微信 OpenID/UnionID、家长会话 token、原始邀请 token 不得进入浏览器日志、分析事件或公开 API 响应。

## 三、目标数据模型（加法迁移）

在既有 `accent` schema 中增加两张表，避免另建登录服务：

### `accent.family_children`

- `id uuid primary key`
- `created_by_parent_subject text not null`：创建者的内部 `par_...` subject，用于新档案首次插入时的 RLS 校验；不作为微信身份主键。
- `student_account_id uuid not null unique`
- `display_name text not null`
- `grade_label text null`
- `status text not null check (status in ('active','archived'))`
- `legacy_parent_id text null unique`：仅用于历史默认档案回填；新档案为 NULL。
- `created_at/updated_at timestamptz not null`

### `accent.family_child_guardians`

- `child_id uuid not null references accent.family_children(id)`
- `parent_subject text not null`：存储内部 `par_...` subject，不存 OpenID。
- `relationship text not null`：如 parent / guardian。
- `status text not null check (status in ('active','revoked'))`
- `created_at/revoked_at timestamptz`
- 主键建议 `(child_id,parent_subject)`，并为活跃家长查询建立索引。

### RLS 与数据库权限

- 两张表均 ENABLE + FORCE ROW LEVEL SECURITY。
- 家庭读写必须由统一服务在事务内设置经服务端验证的 `app.parent_subject`。读取允许当前 parent subject 为创建者或存在 active guardian 关系；新建档案的 INSERT 必须满足 `created_by_parent_subject=app.parent_subject`，随后在同一事务写入首条 active guardian 关系。更新/归档仅允许 active guardian。这样首个监护人建档不依赖先存在一条无法插入的关系记录。
- 不允许通过客户端传入的 parent id 选择监护人身份。
- `accentclass` 仅获得所需的 SELECT/INSERT/UPDATE 权限，不授予 BYPASSRLS、表所有者或超级用户权限。
- 学生作业请求仍只以被选中的 `app.account_id` 为范围；家长关系表不能使学生查询其他孩子的作业。
- 迁移必须幂等、加法、可回滚应用代码；回滚应用不删除家庭关系数据。不得对现有表做 destructive rewrite。

## 四、身份解析与 API 合同

### Parent session

复用 `parentFromSessionToken()` 与现有 HttpOnly Cookie。所有家长端家庭 API 都从 cookie 解析 parent subject，不接受 body/query 中的 parent subject。

### Student context

- 新增服务端解析函数 `resolveFamilyStudentActor(parentSession, childId)`。
- 先验证 parent session，再在同一受限数据库事务中验证 `family_child_guardians` 中存在 active 关系。
- 成功后构造仅供学生端使用的 Actor：`accountId=family_children.student_account_id`，同时保留 parent subject 作为审计主体，并标记 `studentScope=true`。
- `ensureAccount()` 必须校验该 student account 的不可变 `auth_subject=socthink:child:<child_uuid>`；历史默认档案仍校验原 `socthink:parent:<par_id>`，禁止静默覆盖旧 auth_subject。
- 学生上下文只能用于 student handler 的读写；teacher/admin handler 必须拒绝 `studentScope`，避免家长切换孩子后取得教师权限。
- 没有指定孩子时：只有一个 active 孩子可自动进入；多个孩子必须显示简洁选择页；零孩子时提供创建/绑定入口。绝不猜测当前孩子。

### 端点建议

- `GET /english/pronunciation/classroom-api/family/children`：当前家长可管理的孩子列表，仅返回 child id、显示名、年级、状态、关系。
- `POST /english/pronunciation/classroom-api/family/children`：创建孩子档案；服务端生成 UUID 与 student account UUID。
- `POST /english/pronunciation/classroom-api/family/children/:id/guardians`：由已登录监护人发起邀请；另一监护人必须通过其自己的微信会话确认。
- `POST /english/pronunciation/classroom-api/family/children/:id/revoke`：撤销当前监护人的访问关系；若为最后一名监护人，必须明确二次确认并进入受控恢复流程，不删除档案。
- 学生课堂 API 使用受签名/服务端验证的选中 child context；不把可伪造的 `student_id` 当作授权凭据。

## 五、历史数据迁移

1. 对每个已有微信家长，按原 `par_...` 计算旧 `learnerId(parent.id)`。
2. 插入一个历史默认学生档案，`student_account_id` 精确等于该旧 UUID，`legacy_parent_id` 指向该家长。
3. 插入该家长的 active guardian 关系。
4. 不更新 `accent.accounts`、`memberships`、`class_enrollments`、`assignment_receipts`、`assignment_attempt_links`、`word_assignment_attempts`、`pronunciation_assessments`、录音或教师反馈。
5. 迁移前后对上述表按 account UUID 做行数与关键记录抽样对账；旧家长原身份请求继续命中原账号。
6. 回填必须先在隔离 PG18 快照/合成用户中验证；生产只允许独立备份、只读预检、显式审批后执行。

## 六、测试与验收门槛

### R1 身份持久化

- 同一微信账号跨设备/浏览器恢复同一 parent subject。
- 会话过期、主动退出、sessionVersion 递增后的拒绝行为正确。
- 网站应用、公众号、小程序 OpenID 不混用；UnionID 冲突仍 fail closed。
- 不向客户端暴露 OpenID、UnionID、签名密钥或 session token。

### R2 家庭绑定

- 单家长单孩子、多孩子、多个监护人、撤销、最后监护人保护。
- 家长 A 不能读取家长 B 的孩子；猜测 child UUID、篡改 query/body 均 403/404。
- 孩子 A 无法读取孩子 B 的班级、作业、录音、评分、反馈。
- 学生 scope 不能访问教师创建班级、审核、批改、管理员预览等写接口。
- 重复创建/重复绑定幂等；并发创建不产生重复档案。
- 历史默认档案 UUID 与迁移前旧 learnerId 完全一致；历史作业、评分、录音和反馈零丢失。
- 租户 RLS、FORCE RLS、非 owner/non-BYPASSRLS 约束在真实 PG18 测试中验证。

### 发布门禁

- TypeScript、ESLint、Next production build、现有 `test:wechat-auth`、课堂全量 E2E、家庭隔离 E2E、gitleaks、SQL lint 全部通过。
- 先部署兼容后端，再启用前端家庭入口；首轮仅内部灰度。
- 生产数据库迁移与应用发布分开审批；无自动真实用户回填。
- 部署后核对不可变 SHA、健康检查、匿名 401、越权 403、真实微信扫码和旧作业回归。
- 任一门禁失败自动回退应用 SHA；保留加法 schema 与原始证据，不回滚删除家庭关系或学习记录。

## 七、实施顺序

1. R1：补齐家长身份与家庭关系服务的接口封装、审计事件及单元测试；不改变现有课堂 Actor 行为。
2. R2a：增加表与 RLS、隔离 PG18 测试、历史默认档案 dry-run。
3. R2b：加入孩子创建、列表、选择与监护人授权；新孩子使用独立 account UUID。
4. R2c：让学生 handler 接受已验证的 child scope；教师与管理员 handler 显式拒绝 student scope。
5. R2d：历史默认档案只读对账，用户确认后才执行生产回填。
6. 手机微信实测：家长扫码 → 选孩子 → 加入老师班级 → 领作业 → 录音提交 → 老师批改 → 家长重进仍能看到同一孩子记录。

**完成定义：** 家长登录与学生学籍真正分离；同一家庭可管理多个独立学生；学生记录按独立 account UUID 隔离；既有数据保持原 UUID 和原归属；所有授权在服务端和 RLS 双重验证。


---

## 2026-12-22 追加审计结论：复用现有家庭账户，不新增家庭表

在进一步审查完整仓库后，发现此前未纳入基线的现有模块，故本合同第二节以后的“新增 PostgreSQL 家庭表”方案不再作为实施方案，现由本节覆盖：

### 已存在的家庭身份能力

- `src/lib/family-store.ts`：以家长 `par_...` 为主体维护家庭与学生关系，支持一个家长关联多个学生、拒绝学生被多个家庭重复认领、查询家庭孩子、已存在学生经 PIN 验证后绑定。
- `src/app/api/family/students/route.ts`：GET/POST/PATCH/PUT 已提供孩子列表、创建、资料维护和已有学生绑定；绑定已有学生要求家长会话及学生 PIN 双重验证。
- `src/app/api/family/active-student/route.ts`：验证家长会话和家庭关系后签发独立孩子会话；使用 SameSite=Strict、HttpOnly Cookie，并检查家长与孩子的撤销版本。
- `src/lib/auth.ts`：`createFamilyChildSessionToken`、`familyChildUserFromSessionToken`、`familyPracticeUserFromSessionToken` 已实现委托会话及家长/孩子撤销检查。
- `src/lib/parent-auth.ts`：微信家长会话为 30 天 HttpOnly 会话；`GET /api/auth/parent/me` 会在验证成功后重新签发 30 天会话。
- `package.json` 的 `test:wechat-auth` 已包含家庭初始会话、已有学生绑定和孩子切换测试。

### 新的实施决策

1. 不新增 `accent.family_children` 或 `accent.family_child_guardians` 表；不建立第二套家庭关系权威。
2. 复用 `family-store.ts` 与现有家长/孩子会话，保持 `users.json` 学生 ID、历史成绩和学习档案不变。
3. 现有英语课堂 `Actor` 仍通过已登录微信身份派生课堂账号；首次申请入班时由老师核验学生姓名与年级，批准后形成 class-level enrollment。
4. 同一微信身份再次打开同班的新作业链接时，通过现有 `join-status` 查询已批准 enrollment；不再要求填写学生资料。
5. 如果一个家长管理多个孩子，不能把家长本人账号错误地当作所有孩子的学习身份。需要在英语课堂启用家庭孩子上下文时，必须通过 `family-store` 校验关系，并让课堂 `accountId` 对应被选中的真实学生账号；在此能力完成前，不允许自动猜测孩子或将家庭孩子记录合并。
6. 本轮最小可交付改进是：登录成功后，分享链接自动触发 `join-status`；已批准直接载入作业、pending 展示审核状态、new/rejected 才显示一次性申请表。

### 本次实际代码 PR

- PR #477：`NativeClassroomWorkflow` 在验证现有 `/me` 家长会话后，自动恢复 `initialShare`，调用已有 `join-status` 并在已批准时直接载入作业。
- 新增 Playwright 回归：返回的已批准家长打开新作业 QR，不显示学生姓名表单，直接进入任务。
- PR #477 为 Draft；CI 尚未返回运行记录，未合并、未发布。

本追加审计结论优先于本文件早期拟议的新表结构。后续 R1/R2 必须以既有 `family-store` 为唯一家庭关系来源，先完成现有家庭系统与英语课堂之间的真实身份映射审计，再决定是否需要任何增量数据结构。
