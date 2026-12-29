# 小红书虚拟卡券履约 V1：技术边界与上线验收

状态：技术方案冻结候选；未取得店铺类目及开放平台履约权限前，禁止创建真实商品、真实订单或发送真实卡券。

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
