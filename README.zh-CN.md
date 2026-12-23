# AI 可见度（GEO）监测工具

`ai-visibility-tracker` 是 AskCrawl 开源的 AI 可见度（GEO）监测工具。填上你的品牌和客户会问的问题，它去豆包、DeepSeek、千问、元宝、文心、百度 AI 搜索、ChatGPT 等 46 个真实网页、App 和接口里提问，返回一份报告：每家 AI 提到你几次、推荐了哪些对手、用了哪些网页，接下来该做什么。一条命令就能跑，放到 GitHub 上每周自己跑，不用服务器，没有月费。

先看一份做好的报告，不用注册：

```bash
npx ai-visibility-tracker demo --lang zh
```

![报告：每家 AI 提到品牌的比例，和最强的对手放在一起比，最上面是接下来该做什么](https://raw.githubusercontent.com/askcrawlhq/ai-visibility-tracker/main/docs/report-zh.png)

用包里自带的 397 条真实回答做的。[English](README.md)

## 报告里有什么

- **接下来做什么**放在最前面：该为哪道题写一页，该争取哪个网站写到你，先看哪家 AI。
- **每家 AI 上，你和最强的对手**：多少条里有几条，自己就能数一遍，带 95% 区间。
- **没提到你的回答，背后是哪些网页**：排好序，另存一份表格，拿去就能一个个争取。
- **涨没涨，说实话**：AI 每次回答都不一样，差别超出平时的波动，才写「涨了」或「跌了」。
- **每条回答的原文和来源**都在，不用只信一个分数。

## 监测你自己的品牌

需要 Node.js 22 以上和一个 [AskCrawl 的 Key](https://www.askcrawl.com/zh/console/keys/?utm_source=ai-visibility-tracker)。AskCrawl 到真实的网页和 App 里提问，拿到的是用户看到的那份回答和来源。

```bash
export ASKCRAWL_API_KEY="你的 Key"
npx ai-visibility-tracker init "你的品牌" --category "扫地机器人" --domain example.com --competitor "对手"
npx ai-visibility-tracker run --quote     # 先看最多花多少，不会提问
npx ai-visibility-tracker run --first 3   # 先用前 3 道题试一次
npx ai-visibility-tracker run
```

`init` 会写好 `tracker.json`，里面有 10 道题。改到像你的客户会问的话。

**花多少钱。** 豆包、百度 AI 搜索、千问、文心各问 3 次：前 3 道题是 36 条回答，最多 $0.19，注册送的 $0.20 就够；10 道题是 120 条，最多 $0.63。没有月费，没采到的不收费。超过 `max_spend_usd` 就不会开始；同一天重复跑，拿到的是同一批回答，不重复收费。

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

每道题再问 5 次，每条说法给一个结论：**站得住**（10 次里至少 8 次属实）、**时有时无**，或者**没看到**。「结果」可以写提到、推荐、引用。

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
| `aliases`、`exclude` | 品牌的别的写法；含有这个名字、但说的不是你的词 |
| `domains` | 你的网站，用来看 AI 有没有用你的网页 |
| `engines` | 问哪些 AI，[全部入口](https://www.askcrawl.com/zh/engines/)。手机 App 是 `doubao.app`、`deepseek.app`、`qwen.app` |
| `samples` | 每题在每家问几次，至少 3 次 |
| `region` | 从哪个省份问，支持的入口才有 |

改了品牌别名或对手，运行 `npx ai-visibility-tracker report`，用存好的回答重新出报告，不花钱。

手上已经有别处采的回答，`npx ai-visibility-tracker import 回答.csv` 直接读，不需要 Key。表头是 `prompt,engine,text,sources`。

## 数据在哪

都在你自己的电脑里：`data/` 是每一轮的原始回答，`report/` 是报告（网页、文字、JSON、待争取的网页表格）。

MIT 许可。由 [AskCrawl](https://www.askcrawl.com/zh/) 制作。有问题或想法，欢迎[提 issue](https://github.com/askcrawlhq/ai-visibility-tracker/issues)。
