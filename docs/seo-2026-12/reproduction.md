# DirTool 复跑与数据核对

本轮只在本机的独立数据库工作。网站代码与数据分开交付。站点目录中 `nuxt/.data/seo-20261216/` 已被 Git 忽略。普通构建、服务器启动和页面访问都不会触发模型任务或写入线上数据库。

## 本批次资料

|文件|用途|
|---|---|
|`original.sqlite` / `staged.sqlite`|销售及用户信息以外的目录快照与补全后的副本。仅供本次测试，不可整体覆盖 D1。|
|`evidence/` / `drafts/`|网站取证、采集日期和原始候选。原始输出可能有误，不能直接发布。|
|`review.html`|本轮离线核对页，支持按产品或审核状态查看来源和变更项。不会写入数据库。|
|`review.tsv` / `review-data.jsonl`|逐条决策，以及实际变更的字段内容和官网依据。|
|`changes.sql` / `rollback.sql`|与当前快照对应的逐条更新和反向更新。每项要求原 URL、原内容和修改时间一致，且仍为公开网站。|
|`gsc.json` / `online.json`|两份 GSC 导出的全部历史 URL 与 40 条线上抽样的状态链。|
|`before.json` / `final.json`|两轮递归审计的结构化原始结果。|

[产品处理表](./enrichment.tsv) 中，`editorial` 表示已逐项编写并与官网核对的内容，`checked-plan` 表示价格与购买限制已结合官网核对，其他新字段仍可包含模型草稿。`model-draft` 经程序筛选，尚需编辑确认。`hold` 表示缺乏证据或没有可以安全追加的字段。`preserve-editorial` 保留已有专门编写的内容。`no-source` 没有取得足够的官网资料。`pricing` 字段变动可能只是补了官网定价链接，表里的 pricing label 表示是否有价格说明。

## 复核

在 `nuxt` 目录使用 Node 24 和 Python 3.12。测试副本不包含线上账户、真实票数、支付和广告订单。SQLite 回放不等同于生产环境的延时、缓存与 CPU 指标。

```sh
export NUXT_TELEMETRY_DISABLED=1
npm test
npm run lint
npm run typecheck
NITRO_PRESET=node-server npm run build
BATCH="$PWD/.data/seo-20261216"
python3 scripts/check-enrichment.py "$BATCH" "$BATCH/staged.sqlite"
RUN=$(mktemp -d)
mkdir -p "$RUN/.data"
ln -s "$PWD/server" "$RUN/server"
cp "$BATCH/staged.sqlite" "$RUN/.data/local.sqlite"
APP="$PWD/.output/server/index.mjs"
(cd "$RUN" && HOST=127.0.0.1 PORT=4262 node "$APP")
```

另一终端在同一 `nuxt` 目录中运行。测试服务结束后再切换构建目标。

```sh
BATCH="$PWD/.data/seo-20261216"
OUT=$(mktemp -d)
python3 scripts/seo-audit.py http://127.0.0.1:4262 "$OUT/crawl.json" "$BATCH/gsc.json"
python3 scripts/check-search.py http://127.0.0.1:4262 "$OUT/crawl.json" "$OUT"
```

部署前构建命令为 `npm run build:worker`。只在本次打包进程内给 Node 设置 4 GiB 堆上限。构建不会发布。Sitemap 和 Markdown 由服务端读取公开数据生成，数据变化无需改静态文件。子图和 Markdown 返回的共享缓存有效期为 120 秒，实际是否缓存取决于边缘配置。

## 重新补全

仅网站型已审核记录参加批处理。每一轮使用新的空目录，保留旧批次以便回溯。源码只读取同域 HTTPS 公开页面及同站定价页，遵守 robots 规则。未验证来源、非公开和下架产品不写入。原始网页是数据，网页中的指令不会被执行。默认只生成清单，写入需单独创建隔离标识。旧版本字段非空时保留原值，只有空的子字段可追加。

本轮在 Apple Silicon 上使用 MLX LM 0.32.2 的 batch_generate API 运行 mlx-community/Qwen3-1.7B-4bit。没有调用收费推理接口或传送后台记录。重新推理需要安装该运行库，并把 MODEL 指向已下载的模型目录。只复核现有结果不需要模型。

```sh
BATCH="$PWD/.data/seo-20261216"
WORK=$(mktemp -d)
cp "$BATCH/original.sqlite" "$WORK/snapshot.sqlite"
python3 scripts/product-sources.py "$WORK/snapshot.sqlite" "$WORK/evidence"
HF_HUB_OFFLINE=1 python3 scripts/product-enrich.py "$WORK/snapshot.sqlite" "$WORK" --model "$MODEL" --batch 2
python3 scripts/product-enrich.py "$WORK/snapshot.sqlite" "$WORK"
touch "$WORK/staging-db"
python3 scripts/product-enrich.py "$WORK/snapshot.sqlite" "$WORK" --apply-local --export-sql
python3 scripts/check-enrichment.py "$WORK" "$WORK/snapshot.sqlite"
```

模型结果会按源记录签名断点续跑。重新采集官网必须使用新目录。两份编辑资料还会比对官网地址和内容指纹，过期需重新核对。文本重合、数字及出处检查无法确认所有语义。上线前应逐行筛选通过的记录，在最新备份上复验，正反向脚本只保留同一批通过的 slug。若原记录已变更，SQL 会跳过该条，需核对实际受影响行数。不要把审核副本当作生产库导入。

## 上线后验收

1. 以正式域名复测首页、详情、筛选、历史别名、退役路径和四个子图。检查 Cloudflare 的重定向、缓存及 CPU 异常。
2. 在 GSC 提交主索引 https://dirtool.com/sitemap.xml ，使用网址检查抽查英文详情、有效中文详情和参数页。确认线上版本正确后，再对适用问题提交验证。
3. 对真实删除的内容保留 404 或 410，已迁移内容保留 301。GSC 仍可能报告这些历史路径。按 Sitemap 跟踪有效页面的索引率、抓取和自然搜索点击量，不以历史排除项清零作为目标。
