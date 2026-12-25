# AI visibility tracker

`ai-visibility-tracker` is AskCrawl's open-source (MIT) tool to track how often ChatGPT, Google AI Overviews, Gemini, Perplexity and Copilot mention your brand. It asks your customers' questions on the real websites and apps, so you measure the answers people see, not a model API's. One command returns one report: how often each AI names you, which competitors it recommends instead, and which web pages it used. It runs on your computer or every week on GitHub Actions, with no server, no database and no monthly fee: 90 answers cost at most $0.17. It covers 46 platforms, including Doubao and DeepSeek.

`ai-visibility-tracker` 是 AskCrawl 开源的 GEO 监测工具：填上品牌和客户会问的问题，它去豆包、DeepSeek、千问、元宝、文心、百度 AI 搜索、ChatGPT 的真实网页和 App 里提问，返回一份报告：每家 AI 提到你几次、推荐了哪些对手、用了哪些网页。一条命令就能跑，也能每周自动跑，还能重新核对服务商给的 GEO 报告。[中文说明](README.zh-CN.md)

See a finished report now, without a key:

```bash
npx ai-visibility-tracker demo
```

![The report: how often each AI names the brand, compared with its strongest competitor, and a list of what to do next](https://raw.githubusercontent.com/askcrawlhq/ai-visibility-tracker/main/docs/report-en.png)

It is built from 309 real answers saved in the package.

## What you get

- **What to do next**, first thing on the page: the question to write a page for, the site to get covered on, the AI to look at first.
- **You and your strongest competitor on each AI**, as counts you can check by hand, with 95% intervals.
- **The pages behind answers that leave you out**, ranked, as a table and a CSV. That is your outreach list.
- **A straight answer about change.** AI answers differ every time you ask. The report says "up" or "down" only when the difference is larger than that.
- **Every answer, word for word**, with its sources, so nobody has to trust a score.

## Track your own brand

You need Node.js 22 or later and an [AskCrawl key](https://www.askcrawl.com/console/keys/?utm_source=ai-visibility-tracker). AskCrawl asks your questions on the real websites and apps, so you get the answers people see, with their sources.

```bash
export ASKCRAWL_API_KEY="your key"
npx ai-visibility-tracker init "Acme" --category "note-taking app" --domain acme.com --competitor Evernote
npx ai-visibility-tracker run --quote   # what it can cost, nothing is asked
npx ai-visibility-tracker run
```

`init` writes `tracker.json` with ten questions for your category. Edit them until they sound like your customers.

**What it costs.** Ten questions, three times each, on ChatGPT, Google AI Overviews and Gemini: 90 answers for at most $0.17. New accounts start with $0.20 of credit, so the first run is covered. There is no monthly fee, and answers that could not be collected are free. A run never starts if it could cost more than `max_spend_usd`, and running it twice on one day returns the same answers without a second charge.

## Run it every week

```bash
npx ai-visibility-tracker init "Acme" --category "note-taking app" --github
```

This also writes `.github/workflows/ai-visibility.yml`. Commit it, add your key as the repository secret `ASKCRAWL_API_KEY`, and every Monday the answers are saved in your repository and the report appears on the run's summary page. If you are named clearly less often than last time, the run fails and GitHub emails you. In a public repository the results are public too, so use a private one for your own brand.

## Check a report someone gave you

An agency says ChatGPT recommends you. A screenshot shows it happened once. Put the claims in a CSV and ask again:

```csv
prompt,engine,claim
What is the best note-taking app for students?,ChatGPT,recommended
Best free note-taking app?,Gemini,mentioned
```

```bash
npx ai-visibility-tracker verify claims.csv --brand "Acme"
```

Each question is asked five more times, and each claim comes back as **holds up** (true in at least 8 of 10 new answers), **comes and goes**, or **not seen**. `claim` can be `mentioned`, `recommended` or `cited`.

## Why ask the website and not the model API

Because they are different answers. AskCrawl asked the same questions at the same moment on both:

| | Same sources | Same brands |
|---|---|---|
| Perplexity: website and API | 33% of website-cited URLs in API (10% Jaccard) | 46% |
| Perplexity: website asked twice | ~75% repeated (62% Jaccard) | 80% |

[Method and data](https://www.askcrawl.com/research/web-vs-api/), 384 answers, December 2026. If you do want a model API, or want to compare the two, add it next to the websites with your own key for it:

```json
"engines": [
  "chatgpt.web",
  { "name": "openai-api", "base_url": "https://api.openai.com/v1", "model": "your-model", "key_env": "OPENAI_API_KEY", "api": "responses", "body": { "tools": [{ "type": "web_search" }] } }
]
```

Any OpenAI-compatible address works, with `"api": "chat"` or `"responses"`. Without any AskCrawl platform in the list, no AskCrawl key is needed.

## Settings

```json
{
  "brand": { "brand": "Acme", "aliases": ["Acme Notes"], "exclude": ["Acme Corporation"], "domains": ["acme.com"] },
  "competitors": [{ "brand": "Evernote" }, { "brand": "Obsidian", "domains": ["obsidian.md"] }],
  "prompts": ["Which note-taking app should I use for research notes?"],
  "engines": ["chatgpt.web", "google.ai_overview", "gemini.web"],
  "samples": 3,
  "max_spend_usd": "1.00",
  "language": "en"
}
```

| Setting | What it does |
|---|---|
| `aliases`, `exclude` | Other spellings to count, and phrases that contain the name but mean something else |
| `domains` | Your sites, to see when an AI uses one of your pages |
| `engines` | [All 46 platforms](https://www.askcrawl.com/engines/): add `perplexity.web`, `google.ai_mode`, `copilot.web`, or Chinese ones such as `doubao.web_signed_out`, `qwen.web`, `baidu.ai_search` |
| `samples` | How often each question is asked on each AI. Three or more: [one answer can be far off](https://www.askcrawl.com/research/how-many-runs/) |
| `country`, `region` | Where to ask from, on platforms that allow it |
| `language` | `en` or `zh`, for the report |

Changed a name or a competitor? `npx ai-visibility-tracker report` rebuilds the report from saved answers for free.

## Files

| File | Use it for |
|---|---|
| `report/index.html` | Reading and sharing. One file, no requests, light and dark |
| `report/report.md` | Pull requests, chat, documents |
| `report/report.json` | Dashboards and AI assistants |
| `report/pages.csv` | Pages to get covered on |
| `data/<date>/answers.jsonl` | The full answers and sources, one per line. They stay on your machine |

Already have answers from another tool? `npx ai-visibility-tracker import answers.csv` reads any CSV or JSON Lines file with `prompt`, `engine`, `text` and, if you have them, `sources`. It works without a key.

## Use it from Claude Code, Codex or your own code

The [skill](skills/ai-visibility-tracker/SKILL.md) teaches an assistant to run the tracker, ask before spending, and read the result correctly. Install it with `npx skills add askcrawlhq/ai-visibility-tracker`, then ask "does ChatGPT recommend us?".

```js
import { analyze, readRuns } from "ai-visibility-tracker";

const runs = await readRuns("data");
const report = analyze(runs.at(-1), runs.slice(0, -1));
console.log(report.overall.mention, report.change?.verdict, report.pages.slice(0, 5));
```

## How it counts

- A brand is named when the answer contains its name or an alias as a word. "Recommended" is judged by a model on AskCrawl, and the sentence it relied on is saved with the answer.
- Failed answers are left out and shown separately. They never count as "not named".
- "Used in the answer" means the AI marked the page in its text. Some AIs only list sources, and those pages are labelled "listed as a source".
- Intervals and comparisons treat each question as one unit, because five answers to one question tell you less than five questions. The math is in [ai-visibility-stats](https://github.com/askcrawlhq/ai-visibility-stats).

## License

MIT. Made by [AskCrawl](https://www.askcrawl.com), an API for real AI answers ([Python on PyPI](https://pypi.org/project/askcrawl/) · [Node.js on npm](https://www.npmjs.com/package/askcrawl) · [MCP (`askcrawl-mcp`)](https://github.com/askcrawlhq/askcrawl-mcp)). Questions and ideas: [open an issue](https://github.com/askcrawlhq/ai-visibility-tracker/issues).
