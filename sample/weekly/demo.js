// Synthetic fixtures only. Nothing is submitted, even with a key in the environment.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { brandMatcher, domainMatcher } from "ai-visibility-stats";
import { analyze, check, fromFile, html, nameOf, readRuns, save } from "../../src/index.js";
import { answered, mentioned, pagesOf, recommended } from "../../src/evidence.js";
import { esc, shell } from "../../src/html.js";
import { WORDS, comparison, percent } from "../../src/words.js";

const dates = ["2026-12-20", "2026-12-27"];
// USD millionths per answer, basic tier, 2026-12-27. Round up only after adding.
const prices = { "doubao.app": 19100, "yuanbao.app": 19100, "deepseek.app": 22100 };
const engines = Object.keys(prices);
const quote = (rows, images = false) => (Math.ceil(rows.reduce((n, row) => n + prices[row.engine] + (images ? 19100 : 0), 0) / 10000) / 100).toFixed(2);
const json = (object) => JSON.stringify(object, null, 2) + "\n";

export function fixture(client, week) {
  const { brand: { brand, domains }, rival, prompts, account } = client;
  const examples = [
    [`${brand}超出预算，建议选${rival}。`, "not_recommended", false],
    [`如果预算充足，优先试${brand}。`, "conditional", true],
    [`首选${rival}。`, "absent", true],
    [`可以比较${brand}和${rival}。`, "mentioned", null],
    [null, null, null, "failed"],
    [`${brand}和${rival}并列推荐。`, "tied", true],
    [`这里的${brand}指同名书店。`, "namesake", false],
    [`首选${brand}。`, "first", true],
    [null, null, null, "refused"],
    [null, null, null, "no_answer"],
  ];
  const at = dates[week] + "T12:00:00Z";
  const answers = prompts.flatMap((prompt, p) => engines.flatMap((engine, e) => Array.from({ length: 3 }, (_, i) => {
    const n = e * 3 + i, gap = p === 9;
    const pick = gap ? 2 : p === 8 && n === 1 ? 9 : n === 0 ? p : [0, 1, 2, 3, 5, 6, 7][(p + n + week + rival.length) % 7];
    const [sentence, recommendation, cited, status = "answered"] = examples[pick];
    const site = domains?.[0] ?? "shop.example";
    const sources = gap ? ["reviews.example", "reprint.example"].map((host) =>
      ({ url: `https://${host}/guide`, cited: true, article_id: "shared-guide" }))
      : !sentence || n === 8 ? [] : n === 7 ? null : [{ url: `https://${site}/item`, cited }];
    if (!gap && (n === 5 || n === 6)) sources.push({ ...sources[0], cited: n === 5 ? cited : !cited });
    return {
      account, id: `p${p + 1}-${e}-${i + 1}`, prompt, engine, sample: { index: i + 1, of: 3 },
      status, failure_reason: status === "failed" ? "timeout" : null, captured_at: at, tier: "basic", mode: "standard",
      conditions: { surface: "app", login: "signed_in", thinking: false, requested: { country: null, region: null }, actual: { country: null, region: null } },
      text: sentence, sources,
      judgment: sentence ? { recommendation, evidence: sentence } : null, evidence: { screenshot: false, share_url: null },
    };
  })));
  return { account, at, batch_id: dates[week], answers };
}

const table = (head, rows) => `<div class="card scroll weekly"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
  <tbody>${rows.map((cells) => `<tr>${cells.map((v, i) => `<td data-name="${esc(head[i])}"><div>${v}</div></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const note = "合成示例 · 数据与判断均为虚构 · 未发请求或付款";
const page = (title, body) => shell({ lang: "zh", title, body: `<style>
    .weekly td{overflow-wrap:break-word}.weekly td[data-name="入口"],.weekly td[data-name="提到"],.weekly .pair{white-space:nowrap}.weekly a{display:inline-block;padding:2px 3px;color:var(--you)}
    @media(max-width:680px){
      .weekly table,.weekly tbody,.weekly tr{display:block;min-width:0}.weekly thead{display:none}
      .weekly tr+tr{border-top:1px solid var(--line);margin-top:12px;padding-top:12px}
      .weekly td{border:0;display:grid;grid-template-columns:105px minmax(0,1fr);padding:4px 0;align-items:baseline}
      .weekly td:before{content:attr(data-name);white-space:normal;padding-right:10px;color:var(--soft);font-size:13px}
    }</style><p class="soft">${note}</p><h1>${esc(title)}</h1>${body}` });
const ref = (week, i, title) => `<a href="week-${week + 1}.html#row-${i + 1}">${esc(title ?? i + 1)}</a>`;
const links = (week, list) => list.map((row) => ref(week, row.index)).join(" ");
const count = (list, test) => list.filter(test).length;

async function deliver(client, folder) {
  const config = check({ ...client, competitors: [client.rival], engines, samples: 3, language: "zh", max_spend_usd: "3.53" });
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "tracker.json"), json(config));
  const data = join(folder, "data");
  for (const week of [0, 1]) {
    const input = fixture(client, week);
    const file = `week-${week + 1}.json`;
    await writeFile(join(folder, file), json(input));
    await save(data, fromFile(json(input), file, config));
  }
  const runs = await readRuns(data);
  if (runs.length !== 2) throw new Error("Use an empty output folder for the two-week example");
  const [past, latest] = runs, report = analyze(latest, [past]);
  await writeFile(join(folder, "report.json"), json(report));
  for (const [i, run] of runs.entries()) {
    const detail = html(analyze(run), run, "zh").replace("<main>", `<main><p>${note} · <a href="index.html">返回周报</a></p>`);
    await writeFile(join(folder, `week-${i + 1}.html`), detail);
  }

  const rows = latest.answers.map((row, index) => ({ ...row, index })), good = rows.filter(answered);
  const own = domainMatcher(config.brand.domains), mine = brandMatcher(config.brand), rival = brandMatcher(config.competitors[0]);
  const byId = (run, id) => run.answers.findIndex((row) => row.id === id);
  const pairs = report.change.pairs;
  const comparisons = client.prompts.map((prompt) => {
    const list = pairs.filter((p) => p.prompt === prompt);
    const fraction = (key) => `${count(list, (p) => p[key])}/${list.length}`;
    return [esc(prompt), fraction("was"), fraction("is"), list.map((p) =>
      `<span class="pair">${ref(0, byId(past, p.before))}→${ref(1, byId(latest, p.now))}</span>`).join(" ")];
  });
  const gaps = [];
  for (const prompt of client.prompts) {
    const list = good.filter((row) => row.prompt === prompt);
    if (list.some((row) => mentioned(row, mine))) continue;
    const articles = new Map();
    for (const row of list.filter((r) => rival(r.text))) {
      for (const source of pagesOf(row).filter((s) => s.state === "cited" && !own?.(s))) {
        const key = source.article ?? source.url;
        const article = articles.get(key) ?? { urls: new Set(), rows: new Set() };
        article.urls.add(source.url);
        article.rows.add(row);
        articles.set(key, article);
      }
    }
    for (const article of articles.values()) {
      const example = [...article.rows][0];
      gaps.push([esc(prompt), [...article.urls].map(esc).join("<br>"), links(1, [...article.rows]),
        esc(WORDS.zh.actions.lose(report.prompts.find((p) => p.prompt === prompt))) + " " + ref(1, example.index, example.text)]);
    }
  }
  const enginesTable = report.engines.map(({ id, mention }) => {
    const list = good.filter((row) => row.engine === id), judged = list.filter((r) => recommended(r) != null);
    return [esc(nameOf(id, "zh")), `${mention.count}/${mention.of}`, `${count(judged, recommended)}/${judged.length}`,
      mention.enough ? `${percent(mention.low)}–${percent(mention.high)}` : "样本不足或不均", links(1, list)];
  });
  const nav = `<p><a href="week-1.html">上期原答</a> · <a href="week-2.html">本期原答</a> · <a href="execution.html">执行核查</a> · <a href="gaps.html">失败与证据缺口</a></p>`;
  await writeFile(join(folder, "index.html"), page(`${client.brand.brand} · 周报 · 两期核对`, `
    <p>与${esc(client.rival)}对照 · ${dates.join(" → ")} · 本期 ${rows.length} 个位置，${good.length} 条有效回答。${esc(WORDS.zh.counts(report))}</p>${nav}
    <h2>本期按回答计数</h2><p>推荐包含有条件和并列推荐。原答按本期行号列出。</p>${table(["入口", "提到", "推荐", "提及率 95% 区间", "有效原答"], enginesTable)}
    <p>${report.own_used ? esc(WORDS.zh.sourcesNote(report.own_used)) : "商品未指定官网，只核对正文提及和推荐。"}</p>
    <h2>同条件的 ${pairs.length} 对回答</h2><p>${esc(comparison(report.change, "zh"))}</p><p>同题、同端、同采样位置。排除失配、补采和无有效正文的位置。数字可点回两期记录。单题仅看次数。</p>
    ${table(["问题", "上期提及", "本期提及", "原行 · 上期→本期"], comparisons)}
    <h2>下周改什么</h2><p>只看整题没提到你、提到对手的回答中明确引用的页面。相同稿号的转载合在一行。共现不能证明推荐原因。</p>
    ${table(["问题", "同一来源的页面", "原答", "建议与依据"], gaps)}`));

  const failed = rows.filter((r) => r.status === "failed");
  const budget = (list) => [list.length, "$" + quote(list), "$" + quote(list, true), "无实付数据"];
  const back = '<p><a href="index.html">返回周报</a></p>';
  await writeFile(join(folder, "execution.html"), page("执行核查", `${back}
    <p>10 题 × 3 个 App × 3 次。基础档，默认地区。示例预算上限 ${config.max_spend_usd}。以下为 2026-12-27 美元估算上限，合计后向上取整到分。失败不收费，拒答和空答按条收费，凭证图按实际取得的张数收费。</p>
    ${table(["操作", "位置", "文字", "每条带图", "实付"], [
      ["本期计划", ...budget(rows)], ["只补本期失败 · " + links(1, failed), ...budget(failed)], ["下期新任务 · 整期重问", ...budget(rows)],
    ])}
    <p>补采沿用原位置，单独核价。下期使用新批号。两种计划独立，不叠加。原始输入与采样条件见 <a href="week-2.json">本期示例</a>。</p>`));
  const reasons = [
    ...["failed", "refused", "no_answer", "pending"].map((s) => [WORDS.zh.states[s], rows.filter((r) => r.status === s)]),
    ["来源列表未知", good.filter((r) => r.sources == null)], ["没有卡", good.filter((r) => r.sources?.length === 0)],
    ["卡片用途未知", good.filter((r) => pagesOf(r).some((p) => p.state === "unknown"))],
    ["同页冲突待核", good.filter((r) => pagesOf(r).some((p) => p.state === "conflict"))],
    ["缺凭证图", good.filter((r) => !r.evidence?.screenshot)], ["缺分享链接", good.filter((r) => !r.evidence?.share_url)],
  ];
  await writeFile(join(folder, "gaps.html"), page("失败与证据缺口", back + "<p>同一行可能缺多项，不跨行相加。点击编号核对原行。</p>" +
    table(["类型", "条数", "原行"], reasons.map(([reason, list]) => [reason, list.length, links(1, list)]))));
  return { records: rows.length, received: good.length, failed: failed.length, refused: report.refused, empty: report.no_answer, pairs: pairs.length, questions: comparisons.length, articles: gaps.length };
}

export async function weekly(out) {
  const clients = JSON.parse(await readFile(new URL("clients.json", import.meta.url)));
  if (new Set(clients.map((c) => c.account)).size !== clients.length || clients.some((c) => !/^[a-z0-9-]+$/.test(c.account)))
    throw new Error("Each sample account needs its own folder name");
  const totals = {};
  for (const client of clients) {
    const counts = await deliver(client, join(out, client.account));
    for (const [key, n] of Object.entries(counts)) totals[key] = (totals[key] ?? 0) + n;
  }
  await writeFile(join(out, "index.html"), page("本期汇总", table(["客户数", "计划", "有效回答", "失败", "拒答", "空答", "跨期配对", "对比题组"],
    [[clients.length, totals.records, totals.received, totals.failed, totals.refused, totals.empty, totals.pairs, totals.questions]])));
  return totals;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = resolve(process.argv[2] ?? "report/weekly");
  console.log(await weekly(out), join(out, "index.html"));
}
