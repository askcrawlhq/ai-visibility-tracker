# 开源 GEO 监测系统，可接豆包、DeepSeek、元宝

AskCrawl 的 `ai-visibility-tracker` 按你的题单监测品牌。报告列出各平台提到你几次、推荐了谁、哪些网页被明确引用。软件免费，真实采集按量付费，报价不扣费。

本仓库源码为 0.2.0。用 `npm view ai-visibility-tracker version` 查看 npm 发行版。0.1.2 会把用途未知的来源算进明引，0.2.0 单列未知。用 Node.js 22 以上版本运行源码，无需注册即可复现下图。

```bash
git clone https://github.com/askcrawlhq/ai-visibility-tracker.git
cd ai-visibility-tracker
npm install --ignore-scripts
node bin/cli.js demo --lang zh
```

下文的 `npx ai-visibility-tracker` 调用 npm 版。若仍是 0.1.2，请改用 `node bin/cli.js` 运行源码，在其他目录请写该文件的完整路径。

这是耳机选购的合成演示。品牌、问题、回答、来源、日期和各平台的表现均为虚构。演示只读包内样例，不调用采集接口，不扣费。首次安装依赖需要联网。

下图是第二期报告。计划收集 200 条，缺 3 条。197 条回答中，49 条明确推荐纸颂，2 条看不出是否推荐。18 条列出品牌官网，其中 3 条明确引用，12 条只列在搜索结果里，3 条用途未知。报告只在用途明确的 15 条里计算引用比例。[核对旧报告数字](CHANGELOG.md)。

![报告：每家 AI 提到品牌的比例，和最强的对手放在一起比，最上面是接下来该做什么](https://raw.githubusercontent.com/askcrawlhq/ai-visibility-tracker/main/docs/report-zh.png)

上期有 200 条回答。两期没有可核对的账户和采集条件，报告不判断涨跌。[English](README.md)

## 报告里有什么

- **接下来做什么**放在最前面：该为哪道题写一页，该争取哪个网站写到你，先看哪家 AI。
- **每家 AI 上，你和最强的对手**：多少条里有几条，自己就能数一遍。样本充足且均衡时附 95% 区间。
- **没提到你的回答，背后是哪些网页**：排好序，另存一份表格，拿去就能一个个争取。
- **涨没涨，说实话**：AI 每次回答都不一样，差别超出平时的波动，才写「涨了」或「跌了」。
- **每条回答的原文和来源**都在，不用只信一个分数。

## 离线示例脚本 · 三户的两期周报

在追踪器源码目录里，用 Node.js 22 以上版本，装好项目原有的两个依赖后，断网也能运行。以下题目、回答和人工判断都是**合成示例**。每户每期 10 题，在豆包、元宝、DeepSeek 三个 App 各问 3 次，共 90 个位置。

```sh
node sample/weekly/demo.js report/weekly
```

打开 `report/weekly/demo-a/index.html`，点行号读两期原答。`execution.html` 核对整期预算和只补失败的估价，`gaps.html` 查缺件。每户独立一个文件夹，总表 `report/weekly/index.html` 只放合计。三份题单见 `sample/weekly/clients.json`。

逐对点开的周报、执行核查、缺口页和三户总表由这个示例脚本生成。日常用 `run` 或 `import` 会得到单户 HTML、Markdown、`pages.csv` 和 `report.json`。在 JSON 的 `change.pairs` 里可以按编号查两期原答。`run --quote` 查本次采集报价，`charged_usd` 记录 AskCrawl 返回的实收，导入时留空。

示例按 2026-12-27 基础档估算，每户单期文字上限 `$1.81`，每条都有凭证图时上限 `$3.53`。金额合计后向上取整到分。没有实际采集或付款。分省采集请用支持地区选择的网页入口。

## 监测你自己的品牌

需要 Node.js 22 以上和一个 [AskCrawl 的 Key](https://www.askcrawl.com/zh/console/keys/?utm_source=ai-visibility-tracker)。AskCrawl 到真实的网页和 App 里提问，拿到的是用户看到的那份回答和来源。

在空目录先不设 Key，按品类生成 10 道题。打开 `tracker.json`，把前三题改成买家会问的话。不要写入密钥。

```bash
npx ai-visibility-tracker init "你的品牌" --category "扫地机器人" --domain example.com --competitor "对手" --lang zh
```

再在环境中设置 `ASKCRAWL_API_KEY`，只报价。豆包、百度 AI 搜索、千问、文心各问 3 次。仅前三题，共 36 条回答，最多 `$0.19`（当前报价 `$0.18765`）。

```bash
npx ai-visibility-tracker run --quote --first 3
```

核对报价和余额，明确同意花费后再运行下行。保持配置不变。这会实际提交，只采前三题，打开 `report/index.html` 核对原文。默认设置下，新账户 `$0.20` 够这一次。中英文各按一个全新账户算，同一份额度只能选一套。

```bash
npx ai-visibility-tracker run --first 3
```

想换成三个手机 App，可把配置另存为 `apps.json`，把 `engines` 改成 `["doubao.app", "deepseek.app", "yuanbao.app"]`，`samples` 设为 1。先用 `run --quote --first 1 --config apps.json` 看一道题在三个 App 各问一次的总价。只报价，不采集，不扣费。

**付费进阶。** 10 题全采是 120 条，最多 `$0.63`，超过试用余额和 100 条未结限制。需先充值，另开目录，用完整题集重新报价和确认。`max_spend_usd` 仅限制单次采集，不能代替查余额。没有月费，没采到的不收费。同一 UTC 日期用原配置和相同题数重跑，可按已保存的编号取回原任务。

混用自带模型接口时，模型费用由服务商另收。工具复用成功的回答。遇到明确拒收的 HTTP 429，按 `Retry-After` 等待，每个位置最多再试一次。每条命令为限流最多等 5 秒。等待更久或配置有误时，等限流解除或修正配置后，在同一 UTC 日再执行 `run`，保持题目、端和采样次数不变。工具取回原网页任务，只补问未受理的模型位置，可能产生模型费用。超时、服务端出错、接收或收费不明、拒答和空答都不会自动重问。只读已存结果用 `report`。`--again` 会新开一轮，重新计费。

## 每周自动跑

`init` 时加上 `--github`，会多写一个 `.github/workflows/ai-visibility.yml`。提交到仓库，把 Key 存成仓库密钥 `ASKCRAWL_API_KEY`，每周一自动问一轮：回答存进你的仓库，报告显示在那次运行的页面上。明显跌了，GitHub 会发邮件提醒你。公开仓库里谁都能看到结果，自己的品牌请用私有仓库。

## 核对服务商给你的报告

服务商说「豆包已经推荐你了」，还附了截图。截图只能说明出现过一次。把他报告里的说法存成表格，重新问一遍：

```csv
问题,平台,结果
扫地机器人哪个好？,豆包,推荐
预算两千买什么扫地机器人？,百度 AI 搜索,提到
```

```bash
npx ai-visibility-tracker verify claims.csv --brand "你的品牌"
```

默认每道题再问 5 次。至少有 3 条可判断且正文不同的回答，才给结论。可判断的回答中至少 80% 属实，记作「站得住」。提及、推荐和引用分开核对，核引用时加 `--domain example.com`。明确未提到品牌也算一条可判断的未推荐。来源没有标用途时，核对结果保留未知。

## 为什么不直接调官方接口

因为不是同一份回答。30 道题同一时间各问一遍：

| | 列出的网址一样 | 点名的品牌一样 |
|---|---|---|
| 豆包 App 和火山方舟联网接口 | 0.5% | 37% |
| 豆包 App 自己问两次 | 20% | 53% |

[方法和数据](https://www.askcrawl.com/zh/research/doubao-app-vs-ark-api/)，150 条回答，2026 年 12 月。想把官方接口也放进来对比，可以用你自己的 Key 加上，写法见[英文说明](README.md#why-ask-the-website-and-not-the-model-api)。

## 常用设置

| 设置 | 作用 |
|---|---|
| `account` | `init` 自动生成的本地客户编号。同名客户也用不同编号，各自指定 `--data` 和 `--out` 目录 |
| `aliases`、`exclude` | 品牌的别的写法；含有这个名字、但说的不是你的词 |
| `domains` | 你的网站，用来看 AI 有没有用你的网页 |
| `engines` | 问哪些 AI，[入口列表](https://www.askcrawl.com/zh/engines/)。手机 App 是 `doubao.app`、`deepseek.app`、`qwen.app` |
| `samples` | 每题在每家问几次，至少 3 次 |
| `region` | 从哪个省份问，支持的入口才有 |

### 从 0.1.2 继续

先备份 `tracker.json` 和 `data`。每位客户用一个固定且不同的 `account`，例如 `"account": "shop-01"`。在新目录首次用旧配置运行 `run` 或导入未编号数据时，工具会把随机编号写进配置文件。保留这份配置。

已有未编号历史时，`report` 可预览最近一批。先看各期别名和排除词的差异，逐批核对原记录归属。只在确定整份目录属于同一客户后，把编号写入配置，再运行 `npx ai-visibility-tracker report --adopt-legacy`。主品牌名必须一致，客户编号不能冲突。这一步给旧批次补编号，保留原答。识别规则变了就重新建立基线。换主品牌后重出报告，不沿用原品牌判断。只补官网时保留判断。归属不清就先分目录核对。旧回答缺少入口或档位时，用下一批条件齐全的回答建立基线。`--fail-on-drop` 返回 3 表示明确下跌，有旧记录却无法配对或未配对位置超过 20% 时，提示报警不可用并返回 1。首次建基线或比较未见下跌时返回 0。

`init --github` 生成的任务固定到安装时的完整版本号。现有任务先固定当前版本，核对本地结果后再手动升级。请把带编号的配置一同保存。新版模板会将生成的编号写回已跟踪的 `tracker.json`，只提交该配置和指定的回答与报告文件。密钥仍保存在仓库密钥 `ASKCRAWL_API_KEY` 中。

改了品牌别名或对手，运行 `npx ai-visibility-tracker report`，用存好的回答重新出报告，不花钱。

手上已经有别处采的回答，`npx ai-visibility-tracker import 回答.csv` 直接读，不需要 Key。表头是 `prompt,engine,text,sources`。

### 两期怎么对

参照 `report/weekly/demo-a/week-1.json`。每批保留客户编号 `account`、批号 `batch_id` 和 UTC 日期时间 `at`。每答保留 `id`、问题、端、`sample` 的 `index` 和 `of`、`tier` 和 `mode`。保留原始 `conditions`、`channel`、`evidence`，指定地区和实际出口分开记。扁平表保留 `country` 或 `region`，确实未指定时可明确写 `default`。补采标 `retry_of`。同日另采用新批号。同批换序重导不加量。没有编号时，完全相同的行只记一次，请给独立采样保留序号。

- JSON 批次可在 `answers` 旁附完整计划 `plan`。每个题目和端的组合列一次，例如 `"plan": [{"prompt": "选哪款？", "engine": "doubao.app", "samples": 4}]`，没采到的组合也要列。每题都问相同的端时可给出 `prompts`、`engines` 和 `samples` 三项。没有完整计划时，用两期记录里的题目、端和采样位置推算，包含失败行。两期都没留下记录的组合无法推知。`asked` 是记录条数，`planned` 是计划位置数，`change.pairs` 列出有效配对。
- 同客户、品牌、问题、入口、采集条件和采样位置，按不同 UTC 日期配对。缺少配对信息、失败、补采、拒答和空答单列。按请求的国家或省份核对，实际出口未确认的会注明，已知冲突的排除。没指定地区时，已知出口城市不同的两答不配对。出口未知无法证明同城。
- 正文提及按名字和别名核对。`judgment` 可保存 `recommendation` 和依据 `evidence`。明确首选用 `first`，有条件用 `conditional`，并列用 `tied`，同名误中用 `namesake`。先出现只代表文字顺序。没有官网的商品照样核对正文。报告用明确推荐数除以有效回答数，含未提及，部分已判时，在同一处列明确认推荐占比、已判中的占比和未知条数。中文样例 197 答中 49 答明确推荐，有判断的 195 答中占 49/195，另 2 答无法确定。
- `cited` 为真才算明引，为假只算列出处，空值保留未知。无卡、缺列表和只列其他网页分开。重复卡只计一答，同页冲突转人工。采纳率分母只含已列出且用途明确的自有网页回答，另列所有有效回答中的上下界。
- `count/of` 按回答计数，`by_prompt` 每题等权。95% 区间按题重抽样，至少需要 10 题和 30 个不同回答。同一题的相同正文只计一次样本量。变化和趋势按题等权。两期任一期超过 20% 计划位置未配对，就不判涨跌。每题有效答数不等时，区间只跟着按题等权的比例展示。

## 数据在哪

都在你自己的电脑里：`data/` 是每一轮的原始回答，`report/` 是报告（网页、文字、JSON、待争取的网页表格）。

MIT 许可。由 [AskCrawl](https://www.askcrawl.com/zh/) 制作。有问题或想法，欢迎[提 issue](https://github.com/askcrawlhq/ai-visibility-tracker/issues)。
