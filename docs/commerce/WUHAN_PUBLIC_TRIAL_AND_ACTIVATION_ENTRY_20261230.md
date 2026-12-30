# 武汉中考公开入口与卡密激活入口整改｜2026-12-30

## 目标与固定入口

购买页和首页必须同时提供三条用户路径，互不替代：

1. 免费完整仿真：WH01、18项、四题型、正式模拟器流程。
2. 四题型快速体验：独立原创体验页，不冒充整卷。
3. 已购卡密：进入统一 /activation 页面；微信扫码购买继续留在独立付费区域。

完整免费模拟唯一公开 URI：

/english/pronunciation/app/exam-simulator?paper=wuhan-2027&mode=simulation&edition=city&version=W2&set=WH01&access=full-trial

## 访问控制

- 生产 Nginx 仍保留现有 exact-location auth_request，不删除统一访问控制。
- 通过 SOCTHINK_WUHAN_FULL_TRIAL_ENABLED=1 单独启用公开整卷入口；默认关闭。
- 首页为静态构建；不可在运行时动态读取此开关。不可变发布脚本只从 /etc/socthink-math-commerce.env 读取该单一非敏感开关，传给构建，不加载任何支付密钥或其他环境变量。运行时 API 由 systemd 同一环境文件读取该开关。
- Next /api/platform/billing/me 仅在该开关开启且内部原始 URI 严格匹配上述完整参数、参数无重复、无额外参数时返回 204。
- 仅 WH01 固定模拟卷开放匿名访问；其他武汉试卷/模式仍按正式权益账本校验。该开关不授予任何付费权益。
- 非武汉考试维持原有规则。
- 不能仅凭 URL、浏览器 localStorage 或前端按钮授予付费考试权益。

## 页面交互

- 首页武汉专题区：免费完整模拟、四题型体验、项目与购买三个清晰入口。
- 武汉购买页：免费完整模拟与四题型体验分别呈现；卡密激活单独呈现；扫码购买放在正式购买区。
- 退款与售后仍从独立政策/售后路径进入，不混入卡密输入框。
- 桌面与 390px 手机布局均不得横向溢出。

## 验证证据

- test_wuhan_exam_commerce.ts：固定白名单参数、额外参数、重复参数、错误试卷/模式拒绝绕过。
- test_wuhan_public_full_trial_route.mts：启用武汉付费门禁时，匿名精确 WH01 完整试测返回 204；不匹配 URI 不绕过门禁。
- test_wuhan_buy_page_four_type_trial.mjs 与 test_wuhan_free_trial_entry.mjs：双免费入口、卡密入口、首页入口契约通过。
- test_wuhan_free_trial_browser.mjs：桌面 1280px、手机 390px 浏览器实测；三个入口可见，布局无横向溢出；截图写入测试机临时目录。
- test_xhs_activation_route.mjs：Rust 代理边界与同源签名契约通过。
- test_platform_billing_contract.mts：统一账本合同通过。
- npx tsc --noEmit：通过。
- npm run build：通过；Next 输出仅有既有动态文件追踪警告。
- 生产只读检查：AccentLab 当前公网 JS 已包含 full-trial、免费完整模拟、18项、WH01；线上原始阻断是统一 Nginx auth_request 所调用的权益 API 未放行，另有 SOCTHINK_WUHAN_FULL_TRIAL_ENABLED 发布开关未开启。

## 卡密后端当前边界（不可误报）

- /activation 页面与 32 位卡密输入组件存在。
- 生产 POST /api/activation/redeem 当前返回 503 ACTIVATION_NOT_ENABLED。
- Node 与 Rust Commerce 的签发、兑换、撤权开关均保持关闭；生产激活码表和批次表存在，但当前记录数为 0。
- Rust Commerce 服务在线，HMAC 与卡密加密/查找密钥存在；生产密钥备份回执显示本地恢复校验通过，但 off-host replica 尚未配置。
- 因此本次只把用户可见入口接入，不擅自打开真实签发/兑换，也不制造测试卡密或伪造付款凭证。卡密后端要单独完成异机密钥备份/恢复验证、真实商品/渠道授权核验、隔离端到端测试，再按签发、兑换、撤权分阶段启用。
- 小红书个人店卡券 API/商品类目权限未取得账号级证据，仍按人工核验付款后签发处理；不能宣称平台自动发券已上线。

## 发布要求

按本仓库既有 local-CI immutable publisher 发布：目标分支 SHA 必须与 origin 分支一致；npm run verify:public 通过后才允许发布；自动部署脚本负责候选构建、独立端口 smoke、不可变版本切换、systemd 重启、失败回滚；最终必须核对公网 /api/release 的 deployedSha 与 gitSha 等于目标 SHA。未取得回执不得标记生产上线。


## 卡密生产安全门禁（2026-12-30 复核）

- Rust Commerce 服务已运行，loopback healthz 返回 200；生产 SKU wuhan_2027_speaking_buyout_v1 已启用，价格快照为 3990 CNY，内容映射为 english-speaking:wuhan-2027，权益、交付和访问限制审核标志均为 true。
- 当前生产卡密表与批次表均为 0 条；这意味着尚无真实卡密发行，不能声称已有用户可兑换卡密。
- 生产 Rust 环境的发行、兑换、撤权开关均为 0。Next.js 兑换和撤权入口也必须分别保持关闭。
- Rust 内部 API 增加第二层独立门禁：即使 Next.js 配置误开，Rust 兑换接口仍必须检查 redemption flag，撤权接口仍必须检查 revocation flag。发行路径继续要求发行、兑换、撤权三项能力同时就绪。
- 密钥备份必须包含 Rust 密钥环、Next.js 内部 HMAC 配置和账本数据库连接配置；归档应在临时目录独立解密并逐文件比对，再生成 SHA-256 回执。
- 生产账本 PostgreSQL 备份已完成源端独立恢复验证（17 张表）；但现有 billing dump 和 commerce key archive 尚未复制到 Z890 异机灾备目录。
- Z890 当前 TPM 设备对 Agent 运行用户不可访问，且尚无 GPG 私钥作为替代离线恢复凭据。因此不得把本地加密归档或单纯异机复制称为“可恢复灾备”。在获得受控 TPM 访问或配置独立离线恢复密钥并完成实际解密演练前，三个生产开关保持关闭。
