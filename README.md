# AI visibility tracker

`ai-visibility-tracker` is AskCrawl's open-source (MIT) tool to track how often ChatGPT, Google AI Overviews, Gemini, Perplexity and Copilot mention your brand. It asks your customers' questions on the real websites and apps, so you measure the answers people see, not a model API's. One command returns one report: how often each AI names you, which competitors it recommends instead, and which pages it lists or explicitly cites. It runs on your computer or every week on GitHub Actions, with no server, no database and no monthly fee. It also covers Doubao and DeepSeek.

`ai-visibility-tracker` 是 AskCrawl 开源的 GEO 监测工具：填上品牌和客户会问的问题，它去豆包、DeepSeek、千问、元宝、文心、百度 AI 搜索、ChatGPT 的真实网页和 App 里提问，返回一份报告：每家 AI 提到你几次、推荐了哪些对手、列出或明确引用了哪些网页。一条命令就能跑，也能每周自动跑，还能重新核对服务商给的 GEO 报告。[中文说明](README.zh-CN.md)

See a finished report now, without a key:

```bash
npx ai-visibility-tracker demo
```

The demo uses synthetic headphone shopping questions, answers and sources. The brands, dates and platform results are fictional. It makes no collection calls and costs no credit. The first npx invocation may download the package.

The screenshot shows the second batch. Of 160 answers, 103 recommend FolioTone. Its site appears in 15 answers. Four explicitly cite it, eight list it only in search results, and three leave its use unclear. The report shows 4/12 for known use. [How to compare older reports](CHANGELOG.md).

![The report: how often each AI names the brand, compared with its strongest competitor, and a list of what to do next](https://raw.githubusercontent.com/askcrawlhq/ai-visibility-tracker/main/docs/report-en.png)

The first batch has 149 of 160 planned answers. The two batches lack matching account and collection details, so the report makes no claim about a change.

## What you get

- **What to do next**, first thing on the page: the question to write a page for, the site to get covered on, the AI to look at first.
- **You and your strongest competitor on each AI**, as counts you can check by hand, with 95% intervals for sufficient, balanced samples.
- **The pages behind answers that leave you out**, ranked, as a table and a CSV. That is your outreach list.
- **A straight answer about change.** AI answers differ every time you ask. The report says "up" or "down" only when the difference is larger than that.
- **Every answer, word for word**, with its sources, so nobody has to trust a score.

## Offline example script for three clients over two weeks

With Node.js 22+ and this repository's two existing dependencies installed, run the following from the tracker directory. No key or requests are involved. The example uses **synthetic** Chinese questions, answers and reviewer labels. The bundled `demo` above also uses synthetic data.

```sh
node sample/weekly/demo.js report/weekly
```

Open `report/weekly/demo-a/index.html`. Click the row numbers to see the paired answers, then open `execution.html` for the budget and `gaps.html` for missing evidence. Each client gets a separate folder. The top-level `index.html` contains totals only. The three question lists are in `sample/weekly/clients.json`. Each period has 10 questions per client, each asked three times on Doubao, Yuanbao and DeepSeek apps. The estimates in the example use basic-tier prices on 2026-12-27. No money changed hands.

The paired links, cost worksheet, evidence gaps and multi-client totals come from this example script. Regular `run` and `import` produce a single client's HTML, Markdown, `pages.csv` and `report.json`. Use `change.pairs` in the JSON to trace the two answers. `run --quote` estimates collection charges. `charged_usd` records the AskCrawl charge and stays null for imports.

## Track your own brand

You need Node.js 22 or later and an [AskCrawl key](https://www.askcrawl.com/console/keys/?utm_source=ai-visibility-tracker). AskCrawl asks your questions on the real websites and apps, so you get the answers people see, with their sources.

Start in an empty folder without a key. Review the ten questions in `tracker.json`. Replace them with questions your customers would ask.

```bash
npx ai-visibility-tracker init "Acme" --category "note-taking app" --domain acme.com --competitor Evernote
```

Set `ASKCRAWL_API_KEY` in your environment and get a free quote. Ten questions, three times each, on ChatGPT, Google AI Overviews and Gemini give 90 answers for at most `$0.17` (currently `$0.1695`).

```bash
npx ai-visibility-tracker run --quote
```

Check the quote and your remaining balance. Run the next command only if you approve the charge. Keep the settings unchanged. This submits a live job. Open `report/index.html` and check the original answers. The English and Chinese guides each assume a fresh `$0.20` trial. Choose one per trial.

```bash
npx ai-visibility-tracker run
```

There is no monthly fee. Failed captures are free. `max_spend_usd` caps collection costs per run. With the same settings on the same UTC day, `run` retrieves the saved job by ID.

Your model provider bills separately. The tracker keeps successful model answers. For a clear HTTP 429 rejection it observes `Retry-After` and tries that position at most once more. It waits at most five seconds for cooldowns per command. After a longer delay or a settings error, fix the issue and use `run` again on the same UTC day. Keep the same questions, platforms and sample counts. The tracker retrieves the original web job and asks only for unaccepted model positions. A replacement may cost money. It does not resubmit timeouts, server errors, uncertain delivery or billing, refusals or empty replies. Use `report` to read saved results. `--again` starts a new billable observation.

## Run it every week

The `init --github` template pins 0.2.0, so a scheduled run never changes version on its own.

```bash
npx ai-visibility-tracker init "Acme" --category "note-taking app" --github
```

This also writes `.github/workflows/ai-visibility.yml`. Commit it, add your key as the repository secret `ASKCRAWL_API_KEY`, and every Monday the answers are saved in your repository and the report appears on the run's summary page. If you are named clearly less often than last time, the run fails and GitHub emails you. In a public repository the results are public too, so use a private one for your own brand.

## Check a report someone gave you

An agency says ChatGPT recommends you. A screenshot shows it happened once. Put the claims in a CSV and ask again:

```csv
prompt,engine,claim
Which note-taking app suits students?,ChatGPT,recommended
Best free note-taking app?,Gemini,mentioned
```

```bash
npx ai-visibility-tracker verify claims.csv --brand "Acme"
```

Each question is asked five more times, and each claim comes back as **holds up** (at least 80% of assessable answers), **comes and goes**, **not seen** or **too few** (under three distinct assessable texts). `claim` can be `mentioned`, `recommended` or `cited`. Supply `--domain example.com` for a citation check. A confirmed non-mention counts as a negative recommendation check. Unmarked citation use remains unknown. The report counts actual records and keeps different claims separate.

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
  "account": "shop-01",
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
| `account` | Stable local client ID, generated by `init`. Use separate `--data` and `--out` folders for each client. |
| `aliases`, `exclude` | Other spellings to count, and phrases that contain the name but mean something else |
| `domains` | Your sites, to see when an AI uses one of your pages |
| `engines` | [Platform list](https://www.askcrawl.com/engines/): add `perplexity.web`, `google.ai_mode`, `copilot.web`, or Chinese ones such as `doubao.web_signed_out`, `qwen.web`, `baidu.ai_search` |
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

For a reproducible import, use the JSON shape in `report/weekly/demo-a/week-1.json`. Keep `account`, `batch_id` and the UTC batch time `at` with the export. Preserve each answer's `id`, `prompt`, `engine`, `sample: {index, of}`, `tier`, `mode` and location. Keep AskCrawl's `conditions`, `channel` and `evidence` intact. For a flat export, supply `country` or `region`, or an explicit `"default"` for an untargeted run. Use `retry_of` on replacement rows. Give a fresh collection a new batch ID. Reordering and replaying a batch does not add a run. With no IDs, identical rows collapse, so preserve sample numbers to distinguish independent repeats.

## Use it from Claude Code, Codex or your own code

The [skill](skills/ai-visibility-tracker/SKILL.md) teaches an assistant to run the tracker, ask before spending, and read the result correctly. Install it with `npx skills add askcrawlhq/ai-visibility-tracker`, then ask "does ChatGPT recommend us?".

```js
import { analyze, readRuns } from "ai-visibility-tracker";

const runs = await readRuns("data");
const report = analyze(runs.at(-1), runs.slice(0, -1));
console.log(report.overall.mention, report.change?.verdict, report.pages.slice(0, 5));
```

## Upgrading from 0.1.2

Back up `tracker.json` and `data`. Give each customer a separate folder and a unique `account`. With an empty folder and old settings, the first `run` or import of unassigned rows adds a random ID to the settings file. Keep that file with the data.

For existing unassigned history, `report` previews the last batch. Check the original records, including the listed differences in aliases and exclusions. Only when the whole folder belongs to one customer, set `account` in the settings and run `npx ai-visibility-tracker report --adopt-legacy`. The primary brand must match and no owner may conflict. This assigns the old batches and preserves the original answers. A change to the matching rules starts a new baseline. Changing the brand discards prior judgments in the preview. Adding only a website keeps them. Separate uncertain records first. If older rows lack a tier or mode, start a baseline with a complete observation. With `--fail-on-drop`, a clear drop exits 3. If a prior period exists and no slots pair or over 20% are unmatched, the alert is unavailable and the command exits 1. A first baseline or a comparison with no drop exits 0.

`init --github` pins the exact installed version. Pin existing workflows to their current version until you have checked the new reports locally. Commit the settings with the account ID before resuming the schedule. The updated template saves a generated ID in the tracked `tracker.json` along with the named answer and report files. Keep the repository private and the key in the `ASKCRAWL_API_KEY` repository secret.

## How it counts

- A JSON batch can include a complete `plan` alongside `answers`. List each assigned question and platform once, for example `"plan": [{"prompt": "Which tool?", "engine": "chatgpt.web", "samples": 4}]`. Include positions with no results. For a full grid, provide `prompts`, `engines` and `samples` together. Without a plan, the tracker infers assignments from both periods, including failed rows. It cannot detect an assignment missing from both exports. `asked` counts records, `planned` counts slots and `change.pairs` lists comparable answers.

- A brand is named when the answer contains its name or an alias as a word. "Recommended" is judged by a model on AskCrawl, and the sentence it relied on is saved with the answer. The headline divides confirmed recommendations by all answers with text, including non-mentions. With partial judgments, the same card shows the confirmed fraction, the fraction among assessable answers and the unknown count.
- Failed answers are left out and shown separately. They never count as "not named".
- Only `cited: true` confirms use. False means found only. Null is unknown. Empty lists, missing lists and other sites are separate. Review conflicting flags for the same page. Count each answer once. `own_used.of` counts answers where a listed brand page has a known outcome. `bounds` shows the range over all answers with text.
- Optional `judgment` stores `recommendation` and `evidence`. Use `conditional`, `tied`, `first`, `recommended`, `mentioned`, `absent`, `namesake` or `not_recommended`. First mention measures word order only. Products without a website can use all text checks.
- `count/of` is answer-weighted. `by_prompt` gives each question equal weight. The 95% interval from [ai-visibility-stats](https://github.com/askcrawlhq/ai-visibility-stats) uses prompt groups. It needs at least ten prompts and 30 distinct responses. Repeated text within one question counts once toward the minimum. Only balanced samples share that interval with the answer-weighted rate. Changes and trends weight paired questions equally. More than 20% of planned slots unmatched in either period suppresses the change verdict.
- Comparisons pair original samples across different UTC dates for the same client, brand, question, platform and conditions. Missing keys, failures and retries cannot establish a change. Compare at the requested country or region level. Unconfirmed exits are marked and known conflicts excluded. With no location filter, different observed cities do not pair. Unknown exits cannot establish a same-city comparison.

## License

MIT. Made by [AskCrawl](https://www.askcrawl.com), an API for real AI answers ([Python on PyPI](https://pypi.org/project/askcrawl/) · [Node.js on npm](https://www.npmjs.com/package/askcrawl) · [MCP (`askcrawl-mcp`)](https://github.com/askcrawlhq/askcrawl-mcp)). Questions and ideas: [open an issue](https://github.com/askcrawlhq/ai-visibility-tracker/issues).
