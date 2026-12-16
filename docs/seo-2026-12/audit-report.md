# DirTool 技术审计 · 2026-12-16

## 发布批次

2026-12-16 发布范围经过筛选。生产目录新增一个网站产品，保留其原文。只合入 17 篇已核对评测和 31 条已核实的方案说明、优点或限制，按字段保留已有内容。92 条模型草稿及其他未核实字段不进入本批次。通过本地数据库的逐条前置条件、重放和回滚测试。仅写入产品英文详情，发布记录以生产 D1 回读与正式域名检查为准。

以实际发布批次重跑隔离生产构建后，547 个站内目标直接返回 200。Sitemap 的 43 个核心页面、118 个详情、16 个分类和 20 个对比页面共 197 项，全部直接返回 200，canonical 与自身一致。两个 Markdown 入口、207 个软件应用详情路径、20 个对比页及 390 和 1366 像素浏览器回归检查通过。全文索引共 206 个独立产品，32 个详情路径有价格数据。

## 审核版历史记录

以下数字和附件记录的是发布筛选前的本地审核库，包含未发布的候选字段。
**本地核对版，尚未部署。** 清除 30 个下架预置产品和 5 周预制榜单。545 个站内目标均直接返回 HTTP 200，205 条 Sitemap 地址均自指。140 条网站产品记录更新到隔离库，18 条满足完整评测标准。尚未核实的内容不宜直接发布。

[复测结果](#本地复测与结论) · [文件变更](./file-list.md) · [产品核对](./enrichment.tsv) · [回滚及复跑](./reproduction.md)

## 范围

以 bd77f8b 的 Nuxt Node 生产构建为修改前基线，隔离 SQLite 使用线上已公开的 196 个网站产品、8 个应用、1 篇文章、分类及隐藏和迁移映射。未复制账号、订单、投票和在售广告数据。递归读取首页与 Sitemap 的所有 SSR 锚链接，并单独检查历史 URL 和参数样本。仅线上 40 条抽样保留原协议和主机，离线复测按路径合并主机。用户提供的索引总数和未收录原因是历史基线，两份表只能证明其中两类。GSC 的五组原因相加为 944，尚有 39 个未覆盖。

## 修改前诊断

- 共 3,246 个不同内部目标，2,632 个 200，614 个 302，0 个 301，0 个 404。610 个为 AuthSocialButton 生成的 Google OAuth 启动地址，4 个为中英文 settings/submissions 与 settings/tickets。数字恰好等于 GSC 两类总数，路径和原因不同。登录跳转必须保留，改用表单和干净的登录入口。
- Sitemap 含 284 个地址，全部 200 且 canonical 自指。旧域名、旧工具和已退役的作者页面主要来自历史抓取。345 条中有 159 条登录或注册路径。269 条中 105 条 /tools、102 条 /makers、37 条 /tags。已隐藏的 30 个预置产品不应恢复，已永久撤下且无替代的内容应保留真实 404 或 410。
- 中英文链接由 app/layouts/default.vue 语言切换、产品列表与首页、详情推荐等生成。196 个中文产品路径可从站内发现，仅 1 个拥有独立中文正文。另有未翻译的应用和文章路径。产品分类与分页由 pages/products/index.vue 和 categories/[slug].vue 生成，useSeo 让分页 canonical 带参数，筛选、排序、分页、来源参数均无 noindex。
- 英文详情页 article 可见词数中位数 270，article 外文字占总量 56.4%。article 包含 FAQ、推荐和通用说明，不能等同于产品原创字数。89 条原始长描述不足 250 字符，152 条未填写英文详情块。已隐藏的产品不会参与补全。
- 根因涉及 app/components/AuthSocialButton.vue、app/layouts/default.vue、app/pages/index.vue、pricing.vue、法律正文中的支持入口、app/composables/useSeo.ts、server/middleware 和 server/routes/sitemap.xml.ts。

[逐项站内非 200 及来源](./non-200-before.tsv) · [逐页正文统计](./word-counts-before.tsv) · [GSC 历史路径复测](./gsc-paths.tsv)

## GSC 269 条记录中的 20 条线上样本

|原始网址|线上状态链|最终路径|
|---|---|---|
| `https://dirtool.com/zh/makers/sugarcube` | 404 | `https://dirtool.com/zh/makers/sugarcube` |
| `https://dirtool.com/zh/community/makers/toolwars` | 404 | `https://dirtool.com/zh/community/makers/toolwars` |
| `https://dirtool.com/zh/tags/text-to-speech` | 404 | `https://dirtool.com/zh/tags/text-to-speech` |
| `https://dirtool.com/tools/runway.html` | 301 → 410 | `https://dirtool.com/products/runway` |
| `https://dirtool.com/zh/seo-watch` | 404 | `https://dirtool.com/zh/seo-watch` |
| `https://dirtool.com/zh/collections` | 404 | `https://dirtool.com/zh/collections` |
| `https://dirtool.com/products/your-product` | 404 | `https://dirtool.com/products/your-product` |
| `http://dirtool.com/makers.html` | 301 → 404 | `https://dirtool.com/makers.html` |
| `https://dirtool.com/tags.html` | 404 | `https://dirtool.com/tags.html` |
| `https://dirtool.com/zh/makers/perplexity.html` | 404 | `https://dirtool.com/zh/makers/perplexity.html` |
| `https://dirtool.com/zh/community/makers/zipzax` | 404 | `https://dirtool.com/zh/community/makers/zipzax` |
| `https://dirtool.com/zh/tags/image-generation` | 404 | `https://dirtool.com/zh/tags/image-generation` |
| `https://dirtool.com/tools/claude-code` | 301 → 410 | `https://dirtool.com/products/claude-code` |
| `https://dirtool.com/collections` | 404 | `https://dirtool.com/collections` |
| `https://dirtool.com/makers.html` | 404 | `https://dirtool.com/makers.html` |
| `https://dirtool.com/zh/tags.html` | 404 | `https://dirtool.com/zh/tags.html` |
| `https://dirtool.com/zh/makers/github` | 404 | `https://dirtool.com/zh/makers/github` |
| `https://dirtool.com/community/makers/caika` | 404 | `https://dirtool.com/community/makers/caika` |
| `https://dirtool.com/zh/tags/open-source` | 404 | `https://dirtool.com/zh/tags/open-source` |
| `https://dirtool.com/zh/tools/notion-ai` | 301 → 410 | `https://dirtool.com/zh/products/notion-ai` |

## GSC 345 条记录中的 20 条线上样本

|原始网址|线上状态链|最终路径|
|---|---|---|
| `https://dirtool.com/zh/` | 301 → 200 | `https://dirtool.com/zh` |
| `https://dirtool.com/zh/sign-in?next=/zh/products/neoehs` | 200 | `https://dirtool.com/zh/sign-in?next=/zh/products/neoehs` |
| `https://dirtool.com/zh/sign-up?next=/zh/products/neoehs` | 200 | `https://dirtool.com/zh/sign-up?next=/zh/products/neoehs` |
| `https://dirtool.com/tools/peachchat-private-1v1-video-call-with-verified-g` | 301 → 301 → 200 | `https://dirtool.com/products/peachchat` |
| `https://dirtool.com/categories/coding.html` | 301 → 200 | `https://dirtool.com/categories/coding` |
| `https://dirtool.com/products/peachchat-private-1v1-video-call-with-verified-g` | 301 → 200 | `https://dirtool.com/products/peachchat` |
| `http://dirtool.com/zh/index.html` | 301 → 301 → 200 | `https://dirtool.com/zh` |
| `https://dirtool.com/zh/tags/code-assistant.html` | 404 | `https://dirtool.com/zh/tags/code-assistant.html` |
| `https://dirtool.com/zh/makers/vibelisting-by-sellon-ai` | 404 | `https://dirtool.com/zh/makers/vibelisting-by-sellon-ai` |
| `http://dirtool.com/submit.html` | 301 → 301 → 200 | `https://dirtool.com/submit` |
| `https://dirtool.com/leaderboard` | 301 → 200 | `https://dirtool.com/weekly` |
| `https://dirtool.com/pricing.html` | 301 → 200 | `https://dirtool.com/pricing` |
| `http://dirtool.com/tools.html` | 301 → 301 → 200 | `https://dirtool.com/tools` |
| `http://www.dirtool.com/` | 301 → 200 | `https://dirtool.com/` |
| `https://dirtool.com/zh/sign-in?next=/zh/products/keystow` | 200 | `https://dirtool.com/zh/sign-in?next=/zh/products/keystow` |
| `https://dirtool.com/zh/sign-up?next=/zh/products/quick-fee-calculator` | 200 | `https://dirtool.com/zh/sign-up?next=/zh/products/quick-fee-calculator` |
| `https://dirtool.com/tools/zipzax` | 301 → 200 | `https://dirtool.com/products/zipzax` |
| `http://dirtool.com/categories/video.html` | 301 → 301 → 200 | `https://dirtool.com/categories/video` |
| `https://dirtool.com/zh/index.html` | 301 → 200 | `https://dirtool.com/zh` |
| `https://dirtool.com/tags/video-generation.html` | 404 | `https://dirtool.com/tags/video-generation.html` |

## 本地复测与结论

本报告基于公开目录快照和本地审核库。两份 GSC 导出的抓取结果属于历史记录。以下结果描述修改后的本地构建。线上页面、生产数据库、仓库远端和 GSC 尚未更改。

|核验项|修改前|本次复测|
|---|---:|---:|
|首页和地图可达的独立站内目标|3,246|545|
|直接 HTTP 200|2,632|545|
|站内 301 / 302 / 404|0 / 614 / 0|0 / 0 / 0|
|带查询参数的不同站内目标|2,542|44|
|中文产品详情路径|196|1|
|Sitemap URL 总量|284|205|
|站点地图无效条目|0|0|
|英文产品页 article 词数中位数|270|258|
|article 外文本占总词数|56.4%|52.6%|

正文词数按 SSR 可见文本统计。导航、页脚、侧栏等位于 article 之外，article 内的通用文案仍可能计入。用这个比例观察模板变化，不作为原创率、自然流量或 Worker CPU 降幅。修改前与修改后的产品集合相差 1 个仅由编辑维护的产品。见[修改后逐页统计](./word-counts-after.tsv)。

### GSC 全部 614 条按历史路径复测

|原始分组|结果|解释|
|---|---|---|
|会自动重定向 345 条|173 条直接 200，90 条 301 到 200，79 条 410，2 条 302 到 200，1 条 301 再 302 到 200|旧路径迁移及真实下架。末尾三条涉及登录保护，最长链来自 /zh/settings/submissions.html。|
|未找到 269 条|267 条直接 410，2 条 404|两个未匹配地址为 /zh/seo-watch 和 /products/your-product。没有对应的在售或已发布产品，保留真实错误响应。|

以上历史 URL 未通过跳首页或空白 200 消除。线上主机、协议只在前述 40 条样本实测，其余重放路径时使用同一本地来源。另用本地模拟 Host 与转发协议验证 www、HTTP、大小写、尾斜杠及默认语言组合可以一次归一化，原查询串保留。旧 PeachChat 别名指向现有详情，30 个移除产品的英文详情和中文旧版 .html 共 60 个地址均直接 410。

### 代码清理与公开数据

- 删除旧站 HTML、旧样式与静态搜索文件等 257 个文件，退役 Python 服务和部署配置 18 个文件，不再使用的 Nuxt 模板、组件及样式等 13 个文件，预置产品图标 30 个、截图 10 个。另将旧路由拦截文件的有效规则移入规范化流程，避免先跳转再返回 410。历史文件仍可在 Git 的 bd77f8b 查阅。
- 从目录种子删除 30 个经 D1 标记为 hidden 且 removed 的产品和 5 周预制榜单。保留 8 个分类、22 个标签、D1 下架标记、用户真实收录与编辑目录。初始化脚本只写分类和标签。新增提交避开后台已有目录项与下架地址，避免付款后落入 410。
- 将旧首页宣传栏、通用 AI 提示、已退役的博客、标签页与合集页从运行代码中移除，保留筛选和管理能力。首页与详情聚焦产品选择，收费方案留在定价和提交页，订单金额、支付回调和付费权益不变。
- 首次清理前后的同一 Node 目标构建中，公开资源从 4,873,032 字节降到 3,317,093 字节，减少约 31.9%。目录 JSON 从 69,359 降到 5,087 字节。仓库里旧静态站本就不进入 Worker，不能将删除的仓库体积视为线上每次请求节省的流量。
- 目录卡片仅取展示字段，省去完整评测内容。编辑库中单独维护的 Calories: Food & Fasting 已能从分类、产品目录与最新收录访问。197 条网站型产品卡片无重复，无预置下架项。所有 Sitemap 地址均可从页面链接发现。

### SEO 与 GEO 验收

- 4 个子图分别含 43 个核心页、126 个产品及应用详情路径、16 个分类路径、20 个对比路径。全量 205 条地址均直接 200、唯一、无参数、无 noindex、canonical 自指。[按固定随机种子抽取的 50 条](./sample-50.tsv) 也全部符合。详情页达标条件为去重后的介绍达到 55 个英文词，或中文文案达到 110 字符，或至少有 3 项功能并有 48 字符简介。这个发布阈值和完整评测标准分开统计。lastmod 取内容编辑日、资料核对日或创建日，不随构建刷新。
- 只有已核对的 UnionUser 详情保留中英文。英文正文的中文壳路径跳回英文，不再生成对应 hreflang。分类与标签入口要求至少 3 个公开产品。周次、筛选等交互减少了参数链接，仍需保留的导航、登录及购买参数页使用 noindex 并指向干净的基础 URL。Googlebot 和 Bingbot 可读取该指令，AI 与通配组屏蔽查询路径。依据 [Google 对 noindex 可见性的说明](https://developers.google.com/search/docs/crawling-indexing/block-indexing)。
- 本地检查 206 个 SoftwareApplication 与 BreadcrumbList 页面，20 个具备 ItemList、FAQPage 与面包屑的对比页。保留 8 组双语发布平台对比，新增 AI Meme Video、Audio Cleaner、RemoveVideoBG、Nano Banana 3 四个真实软件选型专题，含比较表、建议、FAQ 及详情页链接。主题按本站已发布产品和可核对的替代项选取，未声称已验证关键词搜索量。
- 42 个详情路径有可用的 Offer 价格。其余 164 个未输出无依据的价格，试用和赠送额度不视为永久免费。没有虚构用户评分。本地校验覆盖 JSON、结构、必需说明字段、列表条目、问答与已输出报价，未把缺报价的页面算作已满足 Google 富结果条件。参见 [Google 软件应用结构化数据规范](https://developers.google.com/search/docs/appearance/structured-data/software-app)。
- 已验证 llms.txt 与 llms-full.txt 都为无 HTML 的 Markdown。全文版覆盖 197 个网站型产品和 8 个应用，共 205 个独立条目，链接、官网、分类、摘要、功能、价格和场景字段齐备，缺项明确标记。Sitemap 的 205 条包含多种页面，两组总数相同是巧合。
- robots 声明了指定的 6 类 AI 客户端。网站未在本次清理中更改已售付费链接属性。Google 建议对付费链接使用 sponsored 或 nofollow，单纯缩减宣传文字无法消除这一风险。见 [Google 出站链接说明](https://developers.google.com/search/docs/crawling-indexing/qualify-outbound-links)。

### 补全与质量边界

- 处理 196 个可公开提交的网站产品，187 个获得来源并调用本机模型。9 个来源不足，涉及拒绝访问、异域跳转、超时、限流或页面内容不足。未绕过拦截。另有 8 个商店应用、1 个仅由编辑维护的产品纳入公开目录审计，不参加网站型补全。
- 隔离 SQLite 已追加 140 条，包含 17 条核对官网后撰写的完整评测、31 条已核对方案的记录和 92 条程序筛选的候选。另 46 条缺少可信新增字段或无需新增，9 条无来源，1 条保留已有 UnionUser 编辑内容。新增或补充功能 93 条、使用场景 84 条、优势 107 条、限制 52 条、100 至 150 词概述 17 条。85 条定价字段变化中有 68 条新增价格说明，其他包括补充官网链接。
- 140 条中有 25 条同时满足 3 至 5 个带标题和描述的功能、价格说明、至少两个优势与一个限制。18 条还满足 100 至 150 词概述和 2 至 3 个场景，含已存在的合格文字。其他是部分补全，模型草稿仍需审阅。筛选规则排除仅凭试用推断永久免费套餐的情况。无法确认的限制允许留空。见[逐产品核对表](./enrichment.tsv)。
- 通过原字段保留、非目标记录不变、重复执行更新为 0、回滚还原、并发修改保护测试。检查用本机内存数据库回放 SQL，未写生产 D1。

### 工程验证与发布范围

- npm test 共 255 项通过。单独打包运行 SQLite 提交、审核与支付流程集成测试，11 项通过。类型检查、Oxlint、5 个 Python 脚本的 Ruff 校验及 git diff --check 均通过。
- Node 服务端生产构建通过。Cloudflare 目标首次打包在约 2 GiB 堆限制下内存不足。将本地构建的 Node 堆上限调到 4 GiB 后，npm run build:worker 成功。Wrangler 本地 dry-run 通过，模块原始大小 8,626.77 KiB，gzip 后 2,096.14 KiB。未上传产物。仍有 Nuxt 自动导入重名、部分分块超过 500 kB 及 CommonJS 插件提示。
- Chromium 在 390 和 1366 像素宽度分别访问 8 个页面，涵盖首页、英文与中文详情、软件和平台对比、登录、分页和提交。每页有且仅有 1 个 H1，无横向溢出、嵌套表单或页面脚本错误。复核 FAQ、标签筛选、周次和登录返回参数。外部请求被隔离，未进行真实登录或扣款。离线审核页的筛选、搜索、展开和两种宽度也通过检查。
- 未推送 Git、部署或改写生产 D1，未向 GSC 提交验证。上述构建和抓取结果只反映本地审核库。若缩减批准写入的记录范围，需用最终数据重跑以确认 Sitemap 数量。实际收录、流量、CPU 异常和边缘缓存需在上线后复测。打包进程的内存设置不改变 [Cloudflare Workers 运行限制](https://developers.cloudflare.com/workers/platform/limits/)。

[变更文件清单](./file-list.md) · [复跑与回滚说明](./reproduction.md)
