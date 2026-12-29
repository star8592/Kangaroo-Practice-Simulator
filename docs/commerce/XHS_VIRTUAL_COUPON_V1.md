# 小红书虚拟卡券履约 V1：技术边界与上线验收

状态：技术方案冻结候选；未取得店铺类目及开放平台履约权限前，禁止创建真实商品、真实订单或发送真实卡券。

## Wuhan 2027 one-time buyout integration

- SKU: wuhan_2027_speaking_buyout_v1; content entitlement: exam / english-speaking:wuhan-2027; one-time price: CNY 39.90.
- Both direct WeChat payment and external activation-code redemption create the same billing_item_entitlements record. The static Wuhan simulator checks that ledger entitlement before opening the protected exam route.
- Xiaohongshu external-order issuance remains operator-verified/manual delivery until a supported personal-store digital-delivery API is evidenced.

## 1. 已核实的平台能力

以小红书开放平台公告《重要：虚拟卡券履约对接公告》（notice/-1/364）为准：

- 商品类目查询：`common.getCategories`，检查 `virtualCategoryTypes`；卡券开关值包括 4（卡券直充）、5（卡密兑换）。
- 商品履约规则：`common.getDeliveryRule`；履约方式 `DELIVERY_THEN_REDEEM` 或 `DELIVERY_ONLY`。
- 商品发布/更新：`product.createItemAndSku` / `product.updateItemAndSku`，需要按平台要求提供 `virtualItemType`、`fulfillmentType`、使用说明图等字段。
- 订单识别：`order.getOrderDetail` / `order.getOrderList`，必须检查 `orderTagList` 是否含 `VIRTUAL_COUPON`。
- 发券：`order.couponDelivery`。新卡券订单不得使用旧普通发货接口。
- 查券：`order.couponList`，用于状态对账。
- 核销：`order.couponVerify`，仅 `verifyType=1` 支持回传；重试必须保持同一个 `idempotentId`。
- 状态消息：`msg_fulfillment_coupon_status_change`；还需处理 `msg_fulfillment_soon_cancel` 的卡券超期预警。
- 售后：`afterSale.getAfterSaleInfo` / `afterSale.auditReturns`。未核销随时退与超期自动退必须纳入状态机。

## 2. 商品准入是独立门槛

平台公告列出的虚拟卡券适用类目包括兑换券，以及特定游戏充值、APP STORE 充值类目。智量巧算数学训练/软件激活权益是否能按兑换券发布，不能从 API 存在推定，必须由千帆后台可选类目、商品审核结果或平台工单明确确认。不得借用不匹配类目、普通实物发货或普通数字资料类目规避卡券规则。

开放平台开发者/应用权限与商家店铺类目权限是两套授权。现有 `redapp` 小程序工具的登录状态或 `skill_publish` scope，不等于电商订单、卡券履约、售后 API 权限。

## 3. 内部订单与卡券状态机

内部唯一支付事实仍是 `billing_orders` + 已验签且经支付渠道独立查询确认的回执；不能信任小红书订单消息单独确认收款。卡券服务只消费经过签名验证、去重并与订单金额/商品映射一致的履约订单事件。

建议状态：

`paid_unissued -> code_reserved -> delivery_pending -> delivered_unredeemed -> redeemed`

异常/终态：

`delivery_failed`、`refund_pending`、`refunded`、`expired`、`revoked`、`reconciliation_required`。

约束：

1. 一笔已支付平台订单只能绑定一个内部商品快照和一份有效权益；订单号、平台券码标识、内部权益 ID 均建立唯一约束。
2. 发券前原子预留唯一激活码；明文不得写日志、分析事件或普通数据库字段。为支持超时重试，需使用 KMS/应用密钥加密保存待发送密文，另存 SHA-256/HMAC 摘要用于查重；密钥不得进入仓库。
3. 发券超时不得生成第二张码；以原 `idempotentId` 重试，并通过 `couponList` 对账后再决定补偿动作。
4. 只有平台确认 `couponDelivery=SUCCESS` 才标记已交付；失败不得标记成功。
5. 兑换码只能由已登录的 SOCTHINK 用户兑换；首次兑换绑定账号后不可转绑。重复兑换返回原权益状态，不重复增加次数。
6. `verifyType=1` 的核销必须由真实业务完成后回传；不能在发券时伪造核销。`verifyType=2` 不调用核销回传。
7. 退款、超期自动退、平台券码状态变更必须先查券并核验未核销事实，再按平台售后结论撤销未使用权益。已核销订单不得自动恢复或重复发放。
8. 每日对账：平台订单、平台券码状态、内部激活码、账号权益四方核对；差异进入人工队列，不自动补发。

## 4. 与现有 SOCTHINK 的集成边界

- 不新建第二套支付账本；复用 `billing_orders`、`billing_payment_events` 和现有商品权益体系。
- 现有 `settleVerifiedOrder` 是支付回执确认入口；小红书订单支付来源需新增独立、经过平台签名/授权验证的 adapter，不能伪装成微信支付回执。
- 现有 `billing_item_entitlements` 可承载已购资源类权益；考试权益仍走现有考试权益服务，不能将资源下载权限误当作考试次数。
- 小红书卡券交付 outbox 与内部激活码必须事务性关联；平台 API 调用在事务外执行，靠 outbox + 幂等键恢复。
- 退款撤权需区分平台卡券未核销退款与内部订单退款，保存完整证据与平台事件 ID。

## 5. 开发顺序

1. 商家准入：确认企业/店铺资质、兑换券类目、卡券履约权限、售后规则及测试店铺。
2. API 准入：确认自用型应用或合规应用类型，取得商品、订单、履约、售后接口权限和消息订阅权限。
3. 只读接入：查询类目、履约规则、测试订单和券码状态；验证签名、时间戳、重放保护。
4. 内部卡密库：密钥管理、加密存储、唯一约束、预留/释放、兑换幂等和撤销。
5. Sandbox：发券、超时重试、查券对账、核销、未核销退款、超期自动退款、重复消息和乱序消息故障注入。
6. 灰度：仅在平台审核通过、测试闭环通过、人工确认 SKU 和价格后启用一款商品。

## 6. 禁止事项

- 不使用真实用户订单做接口试验；不发虚假券、不伪造核销、不绕过类目审核。
- 不把 `redapp` 小程序发布 CLI 当作电商开放平台 API 客户端。
- 不在未确认商品资格前启用 `enabled=true`，不在生产库执行实验迁移。
- 不将测试通过、接口可调用或二维码生成描述为真实上架/成交。

## 7. 本轮验证

本工作区执行通过：`test:digital-sales-policy`、`test:portal-commerce`、`test:admin-ops`、`test:single-wechat-buyer`。

支付账本集成测试 `test:billing-ledger` 因缺少隔离的 localhost `*_ci` 数据库而被测试脚本主动拒绝；未连接或改写生产数据库。商家后台当前未在已授权 Chrome 会话的标签页中打开，尚无类目/权限实证。


## 8. 2026-12-29 官方文档二次核验补充

本节仅记录公开规则，不替代商家后台的账号级权限实证。

- 官方公告《虚拟卡券履约对接公告》明确描述卡券场景可覆盖餐饮券、充值卡、会员卡；公告列出的适用类目为“兑换券”一级类目、虚拟充值下特定游戏充值类目、APP STORE 充值类目。公告没有明确点名教育软件会员或数学训练权益，因此不能仅凭“会员卡”示例推定本商品必然准入。
- 类目接口 `common.getCategories` 的 `virtualCategoryTypes` 是卡券接入开关；必须用实际商家授权上下文查询目标末级类目，并确认返回值含 `4`（卡券直充）或 `5`（卡密兑换），同时读取该类目的售后规则。接口文档示例字段存在，不代表当前店铺实际返回该字段或具备权限。
- `common.getDeliveryRule` 必须对目标类目实际查询，确认返回 `DELIVERY_ONLY` 或 `DELIVERY_THEN_REDEEM` 中适用的履约方式；不得从其他类目结果复用。
- 开放平台应用权限另有应用类目边界。官方“应用操作开发说明”列出“商家自研”应用类目，并说明其 API 权限包范围；这属于开发者应用能力，不等于店铺商品类目准入，也不自动赋予当前账号权限。若走商家自研路径，仍需核验应用创建/资质审核、店铺授权、订单/商品/售后 API 实际 scope 及消息订阅。
- 当前已核验的公开依据：
  - 虚拟卡券履约公告：https://open.xiaohongshu.com/platformSupport/notice/-1/364
  - 开放平台 API 文档（`common.getCategories`）：https://open.xiaohongshu.com/document/api?apiNavigationId=35&gatewayId=103&gatewayVersionId=1661&id=1
  - 开发者应用类目及权限说明：https://open.xiaohongshu.com/document/developer/file/33

### 商业准入验收证据（缺一不可）

1. 商家后台目标店铺的末级类目截图/导出，能看到类目名称及 `virtualCategoryTypes` 对应的卡密兑换开关。
2. 该店铺授权下 `common.getDeliveryRule` 的真实响应，包含目标类目 ID 和可用履约方式。
3. 平台工单或商品审核结果，明确“数学训练/教育软件激活权益”可按该类目及卡券履约方式经营；若平台只确认通用兑换券类目而未确认具体商品形态，仍视为未完成。
4. 开放平台应用权限页/授权凭证，明确商品、订单、卡券履约、售后 API 与相关消息订阅权限。
5. 沙箱或平台测试订单的完整发券、查券、退款/核销回调证据。

在以上证据齐备前，内部卡密中心可继续开发和使用自有合规渠道，但小红书渠道保持 `disabled`，不得创建真实 SKU、真实卡券或触发真实发券。


## 9. Rust 持久化与个人售卖兼容模式

本轮新增 Rust `CommerceStore`，复用 `billing_products`、`billing_orders`、`billing_item_entitlements`，卡密仅增加独立生命周期表，不另建第二套财务账本。

- `create_batch`：仅允许已启用、已批准权益、已验证交付且受访问控制的单品 SKU；单批 1–5000 个；卡密仅返回一次供受控导出，数据库只保存 HMAC 检索摘要和 AES-GCM 密文。
- `redeem`：买家身份必须由网站服务端已验证会话传入，不接受浏览器自报 parent ID；数据库行锁保证同一码并发只发一份权益；同一账号重试返回原订单，其他账号重复兑换失败。
- `revoke`：只允许在外部退款证据已由运营核实后调用；同一事务撤销权益、更新订单并写审计记录。此函数不声称能够自动读取小红书退款状态。
- 个人售卖若只支持预先导入固定卡密，采用批次导出；若平台支持每单动态交付，再由渠道适配器分配卡密。当前没有证据证明小红书个人售卖提供订单 API 或动态卡密 API。

### 当前安全边界

卡密是持有者凭证，必须由平台在付款后交付。批次导出文件必须通过管理员身份验证的私有下载/导出通道传递，禁止放入公开目录、日志或 Git。当前 Rust Store 是内部库，尚未暴露 HTTP 路由；生产密钥托管、密钥轮换、管理员批次导出权限和用户激活 API 尚未完成。因此当前不能生成可直接上传到小红书的真实销售批次，也不能宣称端到端自动交付已上线。


## 10. 网站激活入口（默认关闭）

- 页面：`/activation`，要求家长账号登录后输入 32 位卡密。
- API：`POST /api/activation/redeem`，只从签名家长 Session Cookie 取得账号 ID，不接受请求体传入用户 ID。
- 查码使用版本化 `SOCTHINK_ACTIVATION_LOOKUP_KEY_V1..V4` HMAC 密钥；只保存摘要，不记录明文卡密。
- API 默认关闭，只有显式设置 `SOCTHINK_ACTIVATION_REDEMPTION_ENABLED=1` 才会工作；数据库连接仍复用 `SOCTHINK_BILLING_DATABASE_URL`。
- 交易、权益、卡密状态在同一 PostgreSQL 事务中提交；同账号重试返回原订单，其他账号不能重复使用。
- 需要先应用 021 迁移、配置密钥并完成人工权限审查。当前未配置生产环境、未开启开关、未发布页面。


## 11. 按外部订单实时签发（2026-12-29 研发增量）

Rust `CommerceStore::issue_for_external_order` 增加按渠道订单号实时签发能力：

- 运营人员必须先在平台后台核验订单已付款、商品 SKU 和订单归属，再以已认证操作员身份调用；该 Rust 方法本身不把用户提交的订单号视为付款证明。
- 以 `(channel, external_order_id)` 作为幂等键。相同订单重试只恢复同一张已签发卡密，不会再次生成；同一订单号尝试映射到另一个商品，或原卡密已核销/撤销，拒绝继续签发。
- 每笔订单单独创建 quantity=1 的审计批次，卡密明文只在签发响应中返回；数据库仍保存 HMAC 摘要及 AES-GCM 密文。
- 该路径不要求预先囤积卡密，适合平台不提供动态卡券 API、但运营人员可以先核验付款再逐单签发的过渡流程。

当前只完成 Rust 持久化方法和编译回归，尚未接入管理员 HTTP 路由、真实平台订单验证、交付消息或生产数据库；不得把此方法描述为已经自动发货。数据库幂等/并发集成测试必须在隔离 PostgreSQL `SOCTHINK_COMMERCE_TEST_DATABASE_URL` 上执行，未配置该变量时现有集成测试会提前返回，不能视为数据库验收通过。

## 12. 管理员逐单签发与退款撤权接口（2026-12-29）

- POST /api/admin/commerce/issue-code：只允许已验证的平台管理员会话；要求同源请求、显式 paymentVerified=true 及可审计的 paymentEvidence。服务端锁定 (channel, external_order_id)，校验商品四项销售门槛，签发一张卡密；同单重试解密恢复同一张卡，不重复创建。该入口记录的是管理员人工核验声明，不等同于支付平台自动回调核验。
- POST /api/admin/commerce/revoke-code：只允许管理员会话；要求 refundVerified=true 及退款证据编号；同一事务将已兑换订单标记退款、撤销 billing_item_entitlements 并撤销卡密。重复撤销幂等成功。
- SOCTHINK_ACTIVATION_ISSUANCE_ENABLED 与 SOCTHINK_ACTIVATION_REVOCATION_ENABLED 独立控制，默认关闭。
- 新增 022_activation_order_evidence.sql，记录外部订单号和人工核验凭证引用；该 migration 可重复执行。
- Rust CommerceStore/CodeVault 负责 AES-256-GCM（随机 96-bit nonce、订单绑定 AAD）、HMAC-SHA256 检索摘要、版本化密钥、PostgreSQL 事务与权益写入；明文只在管理员签发响应中出现。Next.js 仅验证浏览器会话和同源请求，并通过 HMAC 签名的 loopback 请求转发给 Rust，不执行账本 SQL 或卡密加解密。必须配置 SOCTHINK_ACTIVATION_ENCRYPTION_KEY_V1..V4、SOCTHINK_ACTIVATION_LOOKUP_KEY_V1..V4、SOCTHINK_ACTIVATION_CURRENT_KEY_VERSION 和独立的 SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY。不得复用开发测试密钥。
- Rust 内部 API 只在 loopback 绑定且所有数据库、HMAC 与卡密密钥齐备时挂载；每个请求校验 60 秒有效期内的 HMAC（签名绑定路径与原始请求体）。签发、兑换、撤权开关在 Rust 与 Next 两侧均需启用。 缺少密钥或账本数据库不可用时，Commerce API 单独关闭，不得阻断现有 Rust Catalog 服务启动。
- 每张卡密在签发时固化价格、币种、内容类型/ID、标题及资源 SHA-256/大小/文件名/MIME 快照；兑换以该快照入账，不重新读取可变 SKU 价格或内容映射。资源型商品必须在签发和兑换时分别验证当前资源授权标记、元数据与私有内容寻址文件的实际 SHA-256；文件根目录由 Rust 服务的 SOCTHINK_DIGITAL_FILES_DIR 指定，禁止位于 public 或应用源码目录。
- 账本集成测试覆盖管理员身份、同单幂等、商品错配拒绝、密文存储、买家兑换、同账号重试、跨账号拒绝、退款撤权及重复撤销。CI 使用独立 PostgreSQL 容器并启动真实 Rust HTTP 服务；生产开关仍保持关闭。

## 2026-12-30 本机隔离 PostgreSQL 集成验收补充

本轮在 Z890 本机临时目录启动独立 PostgreSQL 18 实例（仅监听 `127.0.0.1:55439`，数据库 `socthink_commerce_ci`），并启动隔离 Rust Commerce API。验收后服务与临时数据库均已关闭、清理；未触碰生产数据库或生产密钥。

- `npm run test:billing-ledger`：PASS，覆盖支付账本、退款、用户隔离、并发额度、管理员会话、付款凭证声明、加密存储、按外部订单幂等签发及重放恢复。
- Rust `postgres_batch_redeem_external_order_idempotency_and_revoke`：PASS，真实 PostgreSQL 验证订单幂等、兑换账号绑定、重复兑换、跨账号拒绝、退款权益撤销和卡密撤销。
- Rust `postgres_resource_issue_and_redeem_require_approved_intact_asset`：PASS，真实 PostgreSQL 验证私有资源 SHA-256 完整性及篡改拒绝。
- 本轮还完成 `verify:public`、卡密路由契约、密钥保险库、门户商业化契约、桌面/移动端 6 项 Playwright 专项测试、Rust 单元测试与格式检查。

注意：该轮 PostgreSQL 为 18；仓库 CI 服务容器为 16，需以最新 CI 的 PostgreSQL 16 结果作为兼容性验收。真实生产管理员登录、生产账本迁移、真实买家账号兑换和小红书平台实际履约授权仍未验收。测试结果不代表生产卡密开关可以开启。

## 2026-12-30 生产管理员入口与 CI 最终验收

- GitHub PR #484 对应 CI run `52612712365`：`quality`、`billing-ledger`、桌面 Chromium、移动 Chromium 及聚合 `Web browser click E2E (desktop + mobile)` 全部成功。PostgreSQL 16 容器中的账本集成、Wuhan 买断权益生命周期、Rust Commerce API 与两项 Rust PostgreSQL 集成测试均通过。
- 生产 `/api/release` 当前报告 SHA `5f488d518c2b3b0d7331f5b4266ca4cd70523793`。生产 `socthink-commerce.service`、Next 主服务与账本备份 timer 均为 active；Rust Commerce 健康端点返回成功，绑定 `127.0.0.1:37872`。
- 使用已登录的平台管理员浏览器会话，真实打开 `/admin/commerce/activation` 成功。当前工作台只有“按订单签发”和“核验退款撤权”两条正式操作，没有免付款测试按钮；签发表单要求外部订单号、付款凭证和人工已付款核验。
- 生产 API 只读探测：管理员签发返回 `503 ISSUANCE_NOT_ENABLED`；买家兑换返回 `503 ACTIVATION_NOT_ENABLED`。生产 Rust 日志明确 `issuance=false redemption=false revocation=false`。`/activation` 页面可访问，但尚不能完成真实兑换。
- 生产最近的 Commerce 密钥加密备份及源端解密恢复校验通过；源端回执仍标记 `offHostReplica=NOT_CONFIGURED`。本轮没有更改生产数据库、没有开启任何开关、没有签发生产卡密、没有发起真实付款或退款。Z890 的异地密文副本和 TPM 恢复凭证尚未完成；在密钥恢复闭环完成前，生产签发/兑换/撤权继续关闭。

## 2026-12-30 Z890 密钥密文异地副本补充

- 从生产 `/var/backups/socthink-math/commerce-keys/` 只读拉取两份生产卡密密钥加密归档及源端回执到 Z890 `/mnt/disk1/master_data/secure/socthink-backups/commerce-keys/`。
- 两份归档均通过源端 `status=PASS`、`restoreVerified=true`、大小和 SHA-256 完全一致校验；副本及清单文件权限均为 0600，目录权限 0700；传输内容只有 GPG 密文和回执，未传输明文口令。
- TPM 2.0 硬件被系统检测到，但当前 Zoria 远程执行 workload 对 `/dev/tpmrm0` 无读写权限（设备节点为 0660，沙箱打开返回 EACCES）；`systemd-creds encrypt --with-key=tpm2` 因此返回 PermissionDenied。未尝试提权、修改设备权限或绕过沙箱。
- 全量 641 MB 最新站点备份异地传输因当前 SSH/rsync 吞吐受限而中断，未写入正式副本；未把未完成文件当作有效备份。完整数据集异地复制与 TPM 离线恢复演练仍待完成。
- 生产服务、数据库、密钥文件、卡密开关均未修改；签发/兑换/撤权继续关闭。
