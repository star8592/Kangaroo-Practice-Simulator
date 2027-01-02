# SOCTHINK 真正收款上线 · 生产激活操作票（2026-10-30）

**适用站点：** `https://socthink.cn`。**不同于**旧 `https://www.socthink.cn` ThinkAI。支付实现已在 GitHub `main`，本票只规定尚待履行的生产操作，不把配置检查或模拟测试冒充收款。

## 实证状态

- 微信历史商户在旧站仍运行 `wechat_native`，商户号/AppID/APIv3 格式有效；私钥及微信公钥可 OpenSSL 解析、文件私有、商户证书有效。**不得输出这些原值到 Chat、GitHub、日志。**
- 新站公网 `/api/release` 在 2026-10-30 返回 `e6265b0f1e87397fe5c6237b1afbff434202954a`，已经包含实际 Next.js Native API、回调/查单/权益接口及**默认关闭**的购买 UI。CI 四个作业通过。
- 新站 `socthink-math.service`、自动部署定时器正常。新站本机 PostgreSQL 16 已安装并启动，仅监听 loopback；**尚无**专属账本数据库和 app-role，也没有商户密钥注入；访问 `/membership` 仍明确“收费未开放”。
- 当前远程生产角色/凭据初始化在执行接口遭安全检查阻止；不得通过另一条未授权通道、GitHub Actions 自动执行、修改系统安全配置或变相部署来绕过。以下操作仅供**获得生产服务器正式变更授权的运维人员**审查后在受控终端主动执行。

## 1. 正式账本：只执行一次、仅限明确获授权的生产环境

先检查两台服务器不要混淆；正式 systemd 服务 `WorkingDirectory` 是 `/opt/socthink-releases/current`，其真实路径指向不可变提交版本目录；`/opt/socthink-math` 是旧的代码树，不是正式进程工作目录。绝不可在旧目录初始化新收款账本。保证 Postgres 16 正常，并对数据盘空间、备份路径、恢复能力做只读确认。

```bash
cd /opt/socthink-releases/current
python3 ops/payment/provision_billing_postgres.py --check
# 所有 preflight 均满足、经过运维批准后，才在生产终端执行：
sudo python3 ops/payment/provision_billing_postgres.py --apply --confirm INITIALIZE_SOCTHINK_BILLING
```

该脚本**不在 npm build、GitHub CI、自动部署和日常服务启动时运行**。它只创建专属 Postgres `socthink_billing_prod` 和权限受限的登录角色，运行版本化 `ops/db/001_billing_entitlements.sql` 、增量 `ops/db/002_wechat_reconciliation.sql` 和 `ops/db/003_native_notification_inbox.sql`，验证 8 张账本表、补偿水位列及签名通知落盘列，并将随机 256 位数据库密码仅存入权限 0600 的 `/etc/socthink-math-billing.env`。通过独立 `40-billing.conf` 添加 systemd 环境文件；不会覆盖既有 `/etc/socthink-math-wechat.env` 用户微信登录配置，不重置旧账号，不开启实际收款；不会输出数据库 URL、密码或任何私钥。

**如果遇到现存 DB/角色/envfile、旧数据、只读文件系统或任一部分失败，脚本拒绝覆盖或自动删除。需先运维人工审计、保留数据后修复，绝不可反复运行。**

后续至少具备定期加密备份、单独存放的恢复密钥、恢复抽样、容灾与最小权限，才能把真实用户的支付数据投入生产；只有本地 Postgres 服务健康不能证明备份闭环。

## 2. 微信支付商户资料迁移与验证

- 旧站商户使用的商户 API 私钥、商户证书序列、微信支付公钥及对应公钥 ID、商户号/绑定 AppID 和 APIv3 Key 由受权运维人员**在真实宿主机或专用 secrets 管理工具内**核实并安全迁移。严禁传给聊天、放在 GitHub、通过网页二维码第三方或 `curl` URL 参数传递。
- 新站采用与原登录配置分开的 `/etc/socthink-math-payment.env`（600）+ 专用受保护密钥目录（仅服务身份读），并新建独立 systemd drop-in，保留旧站运行中的收款服务。
- 当前 Node Native 模块要求 `WECHAT_PAY_MCHID`、`WECHAT_PAY_APPID`、`WECHAT_PAY_SERIAL_NO`、`WECHAT_PAY_PRIVATE_KEY_PATH`、`WECHAT_PAY_PUBLIC_KEY_PATH`、`WECHAT_PAY_PUBLIC_KEY_ID`、`WECHAT_PAY_API_V3_KEY`、`WECHAT_PAY_NOTIFY_URL`、`SOCTHINK_PUBLIC_ORIGIN`；注意微信支付平台**公钥**与商户签名**私钥**是两种不同材料。
- 证书和签名必须与微信支付商户平台真实 AppID/商户号相符；校验 SDK/官方签名和证书有效期；普通购买不以退款 API 权限为前置条件。旧站曾付费成功是历史依据，不代表当前新域名经营场景已获批准。

## 3. 三个互不混淆的生产状态

| 变量/证据 | 含义 | 开启前依据 |
| --- | --- | --- |
| `SOCTHINK_WECHAT_NATIVE_PRODUCT_APPROVED=1` | 已有人实查商户 Native 产品、AppID 绑定和该网站数字产品经营范围 | 官方商户后台当前授权记录，不凭旧口头记忆 |
| `SOCTHINK_WECHAT_NATIVE_RECONCILIATION_ENABLED=1` | 允许旧/新已付款订单回调签名验证、主动查单、账本权益结算 | 生产账本已备份、可恢复，密钥、微信回调与查单真实可达 |
| `SOCTHINK_WEB_NATIVE_PAYMENTS_ENABLED=1` | 允许当前网站创建新的真正付款订单 | 上两项有效 + 已验证真实交付商品/价格/售后 + 受控真单验收 |

**顺序必须是账本→密钥→验签/查单→结算→受控新订单→真实付款→权益／交付／对账→全量开放**。**不要求普通自助退款系统或测试退款作为正常收费上线门槛**；法定异常另由人工售后处理。停止新收费只关闭最后一个开关；已经收款的交易继续履约。

## 4. 实际商品和付款验收

当前新站 `src/lib/access-catalog.ts` 仍声明 `previewOnly:true`、`checkoutAvailable:false`；`billing_products` schema 只支持 PLUS/PRO 月/年，且 `enabled` 默认为 false。因此**不能先设置虚构价格或直接开放 PLUS/PRO 套餐**。先确认向用户出售的具体功能已经真实可用、有授权内容、明确交付与不支持无理由退款的适用条件，并在网站显示真实定价。

经批准后，用受控实际买家账号完成如下步骤并保存**脱敏**正式证据：

1. 在新站选择实际可交付商品，由服务器从唯一 PG 表读取价格并生成 `ord_...`。
2. 收到微信支付官方 Native 下单的**真实**二维码，买家使用微信扫码并实际完成资金支付。
3. 生产 `notify_url` 经公网 HTTPS 获得微信回调，原始报文公钥验签和 AES-GCM 解密成功；在同一真实账本上**持久保存通知证据后快速返回 204**，超时/数据库异常不假装成功。
4. 已经实际运行的唯一官方查单补偿 worker 独立签名调用微信官方查单，金额、币种、商户、AppID、平台交易 ID 与本地订单完全一致。
5. **同一 PostgreSQL 事务**使订单从 `pending` 到 `paid`，发放权益；重复推送/断网重试不重复授权；买家重新登录仍可使用购买的服务。
6. 检查已付订单真实交付凭证和财务对账，并确认用户无自助退款入口；异常可安全暂停新订单但继续处理已付订单。仅当实际发生法定应退、重复扣款或平台强制处理等特殊案例时，由人工受权并以微信官方最终资金状态确认后更新账本。

**必须有这六步原始回执才能将此项目状态标记为 `LIVE_PAYMENT_E2E_VERIFIED`；这里的第六步是交付和对账，不是制造一笔常规退款**。CI、mock、配置自检、旧站历史成功和网站出现二维码都不是收款成功证据。

## 5. 当前待办/边界

- 受限渠道目前无法代替正式运维权限写生产账本或复制商户密钥，因此不得声称“已经开放收款”。
- 仍需产品上线审核与真实单次支付／交付／对账 E2E。**不另建自助退款申请、普通用户退款 API 或自动退款任务**；法定例外通过人工复核后依法处理，保留账本对已发生的官方最终资金状态的核对和冲正能力。
- 有多种付费方式时，PC Native 与小程序虚拟支付、H5、JSAPI 分别按真实产品授权操作，不跨场景借用。
- 不要为了获得交易回执绕过微信认证、跳到其它独立网站收钱而不匹配订单、或让客户支付未交付的产品。

## 6. 官网支付回调丢失时的自动补账

微信支付通知有时间限制，不可依赖通知必达。见
[本项目唯一查单恢复操作规程](WECHAT_RECOVERY_OPERATIONS.md)。
补偿程序复用正式 `settleVerifiedOrder` 事务账本与官方签名查单，
有数据库游标和重试冷却时间，不另建账本。现有服务端 Node 20
不自带 TS 运行器，因此已将 `tsx` 从开发依赖移至生产依赖；
**正式部署相应主分支后**才可由获授权运维人员手动安装该文件
列出的唯一 systemd timer，不可在旧构建或没密钥/没生产 DB
的机器上启动。退款必须以微信官方最终成功查询确认再冲正，
不是提交退款申请就直接废止权益。

## 2026-10-31 增量商品与文件交付更新

上述 2026-10-30 的“仅支持 PLUS/PRO / 8 张表 / 003 为最后版本”
是历史记录，已由后续代码演进取代，**不应再作为当前初始化指令**。
新站现有 004 migration 支持单卷商品和同一交易账本的权益投影；
005 migration 增加经过 SHA-256 验证的私有数字资料资产目录。

新的专属账本初始化要顺序应用 001→002→003→004→005，
合计 10 张表；实际使用前先以最新版本
`ops/payment/provision_billing_postgres.py --check` 进行只读检查。
任何现存账本都需获授权的迁移审查和单独备份恢复。
详见 `ops/payment/RESOURCE_DELIVERY.md`，新资料默认不得销售。
文件保存位置必须与自动部署代码目录隔离；不得把原始资料放到
GitHub、`public/` 或临时容器层内。

这份更新不代表生产商户号、生产账本或首次真实微信付款已经验收；
任何生产写入必须遵循现有授权边界。


## 2026-10-31：防重复收费的后续迁移

本项目又加入 006 迁移，正式最新 schema 为 **001→002→003→004→005→006**；
006 是同一买家、同一付费商品的 PostgreSQL 待付/已付唯一约束，
不增加新表，仍合计 10 张表。官方关闭微信待付订单之前，不得
仅凭本地计时释放该约束。说明和 CI 验收见
`docs/engineering/ITEM_ORDER_SINGLE_PAYABLE_20261031.md`。

## 2026-10-31：正式 Native 关单与重新下单

在 006 后新增 `ops/db/007_native_close_proof.sql`，
最新 schema **001→002→003→004→005→006→007**，仍为 10 张账本表。
本次代码为新 Native 付款设置 30 分钟支付截止，
同一个官方查单 worker 在至少 35 分钟后，先验真 GET 再调用
官方签名关单接口、验证 204 应答签名，再独立 GET 官方 `CLOSED`，
最后才在 DB 记录正式关单证据、释放唯一待付槽位。
详情见 `docs/engineering/WECHAT_NATIVE_PROVIDER_CLOSED_20261031.md`。
正式商户真实关单、实付、交付／对账和机房运行证据仍须独立验收，不可把
单元测试或 CI 结果标为 `LIVE_PAYMENT_E2E_VERIFIED`。

## 2026-10-31 数字产品无理由退款告知与订单确认

生产初建 migraton 新增 `ops/db/008_digital_sales_consent.sql`：
正式最新顺序为 001→002→003→004→005→006→007→008，仍为 10 张表。
新网站订单均需购买前主动确认数字内容开通/交付后不适用无理由退款的条款，
并在唯一账本留存固定规则版本与服务器时间；未经确认不能创建 Native 二维码。
法律规定的未履约、严重不符与质量救济依法处理，不能仅凭“售出不退”
拒绝一切售后。今后的新订单适用 `docs/legal/DIGITAL_SALES_POLICY_V2_20261031.md`；历史 V1
订单仍遵从未被改写的 `docs/legal/DIGITAL_SALES_POLICY_V1_20261031.md`。
见 `docs/engineering/DIGITAL_SALES_POLICY_ACCEPTANCE_20261031.md`。
该变更不等于真实生产商户、退款通道或结算账本已获得授权。


## 2026-10-31 退款产品决策（取代本文件上方旧的退款验收门槛）

本项目**售出已交付数字内容后不支持无理由退款、不做普通退款业务**。
没有用户退款按钮、不会自动发起或自动批准退款。
上文涉及“必须退款后才能收费”或“先开发退款适配器”的**旧规划已废止**。
生产收费验收关注真实到账、唯一账本、权益可用、实际交付和对账。
依法必须解决的未交付、预付未履行、严重违约或重复扣款由人工复核；
如果最后发生实际官方退款，保留账本验证官方最终结果的受控能力即可。
见 `docs/legal/DIGITAL_SALES_POLICY_V2_20261031.md`，不能把不退款声明
理解为免除依法应承担的责任。


## 2026-12-29：外部渠道逐单卡密履约补充

- 最新激活码 schema 顺序增加 021_commerce_activation_codes.sql、022_activation_order_evidence.sql。021 同时为既有 socthink_billing 角色显式授予两张新表的最小 CRUD 权限（仅当该角色存在）；CI 会验证该权限。只允许在专用 billing PostgreSQL 完成备份、恢复演练及 migration diff 审核后执行。
- 管理员工作台：/admin/commerce/activation；浏览器入口 POST /api/admin/commerce/issue-code、POST /api/admin/commerce/revoke-code 与 POST /api/activation/redeem 仅作为认证网关，所有卡密和账本业务逻辑由 Rust Commerce API 执行。
- Rust Commerce API 必须配置 SOCTHINK_BILLING_DATABASE_URL、SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY、SOCTHINK_ACTIVATION_ENCRYPTION_KEY_V1..V4、SOCTHINK_ACTIVATION_LOOKUP_KEY_V1..V4 与 SOCTHINK_ACTIVATION_CURRENT_KEY_VERSION；SOCTHINK_RUST_BIND 必须为 loopback。所有密钥互相独立，存放于受控 Secret Manager，禁止写入 .env.example、仓库、工单或 shell history。密钥轮换保留历史版本直到对应卡密全部过期或撤销。
- 资源型 SKU 还必须为 Rust 服务配置 SOCTHINK_DIGITAL_FILES_DIR，并保证 socthink-catalog 服务身份对私有内容寻址目录只有读取权限；签发与兑换均逐次验证文件大小及 SHA-256。考试型 SKU 不依赖该文件根目录。
- SOCTHINK_ACTIVATION_ISSUANCE_ENABLED、SOCTHINK_ACTIVATION_REDEMPTION_ENABLED、SOCTHINK_ACTIVATION_REVOCATION_ENABLED 均默认关闭。启用前必须完成隔离 PostgreSQL 集成测试、真实管理员登录、买家兑换和退款撤权验收。
- 逐单签发当前采用管理员人工核验付款与退款的过渡流程，不是支付平台自动对账，不会自动向小红书买家发送消息。小红书类目/卡券权限未获书面或后台证据前，渠道不得开放。

## Wuhan 2027 buyout SKU

- Product ID: wuhan_2027_speaking_buyout_v1; entitlement: exam / english-speaking:wuhan-2027; price: CNY 39.90.
- Keep the draft SKU disabled until the static app build is published, the protected route and WeChat checkout are tested, and rights_approved, delivery_verified, access_restricted are independently verified.
- The Rust activation-code issue/redeem flow and direct WeChat checkout must converge on this exact content ID; do not create a second product or entitlement namespace.


## 2026-12-30：Rust Commerce 生产运行时隔离

- Commerce API 不与现有 37871 目录服务共用进程；使用独立 socthink-commerce.service，只绑定 127.0.0.1:37872，Next SSR 通过 SOCTHINK_RUST_COMMERCE_INTERNAL_URL 调用。不得增加公网 Nginx location 或开放防火墙端口。
- 独立服务使用 socthink-commerce 无登录用户，不读取目录快照、不访问用户文件；账本连接字符串由 systemd 从现有 /etc/socthink-math-billing.env 读取，Rust 激活密钥单独保存在 /etc/socthink-commerce-rust.env（0600），Next HMAC/loopback 地址保存在 /etc/socthink-math-commerce.env（0600）。两端 HMAC 必须相同，且与四组 AES-GCM/lookup 密钥相互独立。
- SOCTHINK_COMMERCE_REQUIRED=1 使专用服务在 DB、HMAC 或密钥环无效时拒绝启动；共享目录服务不设置此变量，保持原有可选子系统语义。
- 受权运维人员在目标 main SHA 和 Rust 二进制已部署后先运行 bash ops/payment/install_commerce_runtime.sh --check；审核后才可运行 sudo bash ops/payment/install_commerce_runtime.sh --apply INSTALL_SOCTHINK_COMMERCE_RUNTIME。脚本生成独立随机密钥、设置 0600 权限，先加密归档并独立解密校验密钥，再启动本地服务、检查健康与主站并自动回退失败安装。密钥归档目前只验证本机加密备份，off-host replica 尚未配置；正式长期运营前必须补齐异地密钥托管/恢复演练。
- 021/022 数据迁移必须先通过 ops/payment/apply_commerce_migrations.sh --check，再由获授权运维人员运行 sudo bash ops/payment/apply_commerce_migrations.sh --apply APPLY_SOCTHINK_COMMERCE_MIGRATIONS。脚本先启动现有加密账本备份服务并要求隔离恢复验证成功，再以事务执行 021/022 并验证表、列和 DB role 权限；不写入武汉 SKU。
- 运行时安装不执行数据库迁移、不写入武汉 SKU、不启用卡密签发/兑换/撤权、不打开武汉销售或考试强制鉴权。上述所有开关初始值均为 0。
- 只有确认 socthink-commerce.service 启动日志出现 SOCTHINK_COMMERCE_API_READY，且 127.0.0.1:37872/internal/commerce/healthz 可用，才可进入后续管理员签发与买家兑换验收。

## 2026-12-30 Wuhan 2027 production release receipt

The coordinated production release has now been applied and independently checked:

- Main application SHA: 66f63b120b808fdb57e50e1c10741a9d95075729. The production /api/release endpoint reports the same gitSha and deployedSha.
- AccentLab release: /var/www/socthink-english-public/releases/r20261229T200637Z-accent-4d3bd90d; current points to this immutable release, built from merged AccentLab main SHA 4d3bd90dabe443797c4fdabaa8c3292861cdf00d. It retains the latest async-score frontend and persistent-inference integration and includes diagnostic own-recording playback behind recordingPreview=1. The published bundle contains data-own-recording-playback and recordingPreview; the Rust scoring API reports connected with 9 catalog items and the OpenPronounce scorer health endpoint returns 200.
- Dedicated Rust Commerce service is active on 127.0.0.1:37872; its database-ping health endpoint returns 200. Existing Catalog API remains on 127.0.0.1:37871.
- Commerce migrations 021/022 exist in the production billing DB. A fresh encrypted billing backup and isolated restore were subsequently verified with 17 tables; the production backup timer remains enabled.
- The exact Wuhan SKU is active at CNY 39.90, rights_approved=true, delivery_verified=true, and access_restricted=true. The only entitlement key is exam / english-speaking:wuhan-2027. A later checkout has one pending order; it has no provider transaction ID, no payment event, and no item entitlement. It remains pending and was not manually closed.
- SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED=1 is loaded by the Next service. Anonymous access to the Wuhan simulator returns a 302 with an explicit Location to the buyout page; a non-Wuhan simulator paper remains HTTP 200. The public buyout page displays CNY 39.90 and directs an unauthenticated buyer to WeChat login.
- The unauthenticated checkout API test returned 401 and created no order. A later checkout created one pending order, but the database shows zero provider transaction IDs, zero payment events, and zero item-entitlement grants for it. No payment or refund was initiated by this deployment. WeChat Native product, settlement/reconciliation and web checkout flags were already enabled globally; the Wuhan-specific flag and SKU are the only new product scope.
- The WeChat reconciliation timer is enabled; an immediate run completed successfully with zero pending orders scanned.
- Activation-code issuance, redemption and revocation remain OFF. The encrypted key backup has local restore verification, but the off-host Z890 replica is not yet configured; do not enable activation-code issuance until that recovery gap is closed.
- The AccentLab recording-preview code is published. A real Chromium test with a synthetic fake-microphone WAV produced a 39 KB MediaRecorder recording, 24/24 live signal frames (RMS 0.02346), and a playable 2.4-second preview; this verifies the browser capture/preview pipeline with synthetic input, not a student's physical microphone. A real-device recording must contain audible samples before the student's capture path can be considered verified.
- This is a live product/checkout-entry release, not LIVE_PAYMENT_E2E_VERIFIED. The first real buyer checkout, WeChat settlement callback/official reconciliation, paid entitlement and actual simulator entry must still be confirmed without test charges.

The Nginx candidate now uses a named redirect location so the 401/403 auth gate emits a real Location header; the production config has been updated and nginx -t plus live redirect checks passed.

## 2026-12-30：售后入口与卡密退款撤权核对

- 买家激活页保持单一输入框和单一激活动作；售后与退款说明通过独立页面 `/digital-purchase-policy` 进入。该页面是售后指引，不是普通用户自助退款表单，也不直接发起资金退款；依法必须处理的例外由人工售后核验。
- 管理端卡密签发与退款撤权使用分离视图。退款撤权必须同时提交卡密 ID、签发时的原购买平台订单号、退款凭证号及管理员确认；Rust 在事务中锁定卡密记录，并要求原订单号逐字匹配，避免把其他订单的退款凭证用于撤销该卡密。
- 撤权审计记录保留原购买订单号和退款凭证编号。首次撤销返回 `revoked=true`；重复请求返回 `revoked=false`，不重复执行权益撤销。订单号不匹配返回 `REFUND_ORDER_MISMATCH`。
- 此能力仍是人工核验后的权益撤销，不是支付平台自动退款适配器。不得将管理员勾选确认视为支付机构已经自动验真；必须在原支付平台核实退款最终成功后才操作。

## 2026-12-30：管理员售后核单入口

- 退款与权益撤销页面新增按完整外部订单号或卡密编号的精确查询，结果直接来自 Rust CommerceStore，不建立第二份订单数据库。
- 查询仅返回卡密编号、商品快照、渠道、订单号、金额、卡密状态及关联账本订单状态；不返回明文卡密和买家账号标识。
- 查询操作写入 `billing_access_audit`，以查询值的 SHA-256 摘要作为资源键，不把原始外部订单号写入审计资源键。
- 管理员选择核对后的记录后，原卡密编号和原订单号自动带入撤权表单；最终撤权仍由 Rust 事务再次校验订单绑定。
- 真实 PostgreSQL 集成测试仍必须在隔离的 `*_ci` 数据库中执行；本轮环境没有可用的隔离数据库凭据，不得改用生产账本或放宽测试保护。


## 2026-12-30：隔离 PostgreSQL 真实集成验收

本轮在临时 PostgreSQL 18.7 独立集群中建立两个仅用于测试的 `*_ci` 数据库；数据库目录位于 `/tmp`，未连接生产账本、真实支付渠道或客户数据。测试 API 只绑定 `127.0.0.1:37883`，使用独立合成 HMAC/加密/查询密钥。

- Rust CommerceStore PostgreSQL 集成：批量制卡、订单签发幂等、重复兑换、跨账号拒绝、商品快照、退款订单绑定、撤权及管理员查询审计：1/1 通过。
- Rust 私有资源集成：篡改文件拒绝签发、签发后篡改拒绝兑换、恢复原始 SHA-256 文件后成功兑换：1/1 通过。
- `npm run test:billing-ledger`：完整通过，覆盖支付账本、订阅与单品权益、退款撤权、机构席位、月度/按次服务、管理员卡密签发/买家激活/退款撤权，并实际通过 Next.js 管理员查询路由 → HMAC loopback → Rust API 查询订单；确认不返回明文卡密/买家账号标识，审计资源键仅为 SHA-256 摘要。
- `cargo test --lib`：37 passed、0 failed；3 项按设计忽略（其中两个 PostgreSQL 专项测试已在隔离数据库单独执行并通过，容量基准仍保留为显式忽略项）。
- `test:xhs-activation-route`、`test:activation-vault`、`test:digital-sales-policy`、`test:engineering-contract`：全部通过。
- Next.js 16.4.5 Webpack 生产构建：编译、TypeScript、149 个静态页面生成及路由清单全部通过；包含 `/api/admin/commerce/lookup-activation`。

注意：该验收证明本地隔离环境的真实数据库/API闭环，不等同于生产发布。公网部署、生产 systemd 服务验收、小红书真实订单付款与自动交付仍需独立完成。


## 管理员免付款测试卡（023）

- 新增独立开关 `SOCTHINK_ACTIVATION_TEST_ENABLED`，安装器默认写入 `0`；不依赖也不自动开启真实销售签发开关。
- 只有平台管理员且同一浏览器存在有效家长登录会话时，才能为当前家长账号签发测试卡；不接受客户端传入任意买家 ID。
- 测试卡只允许已审核的 exam SKU；签发要求平台管理员与同一浏览器中的已完成微信验证的家长账号会话。签发后 10 分钟内可兑换，且只允许绑定的家长账号兑换；兑换后临时权益有效 60 分钟。
- 测试兑换写入 `commerce_activation_test_codes` 与 `billing_test_item_entitlements`，不创建 `billing_orders`、不产生 paid 状态、不计入营收/订单数。
- 测试权益仅在有效期内通过统一 `hasVerifiedItemEntitlement` 访问检查；不会被视为已付款购买，仍允许用户走正常付费购买流程。
- 测试卡和临时权益到期后自动失效；生产默认关闭，启用测试时仍需保留独立审计与 HMAC 内部调用。

- 生产迁移由 PostgreSQL 数据库所有者执行；业务服务账号不授予 `public` Schema 的 CREATE 权限。迁移后再核验 `socthink_billing` 对新表的 SELECT/INSERT/UPDATE 权限。
