import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { analyze, check, fromFile, html, judge, markdown, readRuns, save, verifyHtml, verifyMarkdown } from "../src/index.js";
import { readReply } from "../src/collect.js";
import { fixture, weekly } from "../sample/weekly/demo.js";

const brand = { brand: "Pine", domains: ["pine.example"] };
const config = check({ brand, engines: ["doubao.app"], prompts: ["Which one?"], account: "red" });
const card = (cited) => ({ url: "https://pine.example/page", cited });
const row = (id, text, cited, recommendation) => ({
  id, account: "red", text, engine: "doubao.app", mode: "regular", tier: "basic", region: "default",
  sample: 1, samples: 1, prompt: `Question ${id}`, sources: [card(cited)], judgment: { recommendation, evidence: text },
});
const five = [
  row("1", "Avoid Pine. Pick Birch.", false, "not_recommended"),
  row("2", "For writing only, choose Pine.", true, "conditional"),
  row("3", "Birch wins.", true, "absent"),
  row("4", "Compare Pine and Birch.", null, "mentioned"),
  { ...row("5", null, null, null), status: "failed", sources: [] },
];
const claims = five.map(({ prompt, engine }) => ({ prompt, engine, claim: "cited" }));
const batch = (answers, at = "2026-04-01", options = config) => fromFile(JSON.stringify({ at, answers }), "input.json", options);

test("five planned positions, explicit citation only, recommendation separate from order", () => {
  const run = batch(five), report = analyze(run), v = judge(claims, run.answers, brand);
  assert.deepEqual([report.asked, report.answered, report.failed, report.overall.mention.count], [5, 4, 1, 3]);
  assert.deepEqual([report.recommended.count, report.recommended.against, report.labels.conditional, report.labels.first], [1, 1, 1, 0]);
  assert.deepEqual([v.count, v.of, v.records, v.received, v.low, v.high], [2, 3, 5, 4, null, null]);
  assert.deepEqual(v.rows.map((r) => r.evidence[0].source), ["found", "cited", "cited", "unknown", "failed"]);
  assert.deepEqual(report.own_used.bounds, [[2, 4], [3, 4]]);
  assert.deepEqual([report.own_pages[0].answers, report.sites[0].answers], [2, 2]);
  assert.deepEqual(run.answers[1].judgment, five[1].judgment);
  assert.equal(report.overall.mention.low, null);
  const md = verifyMarkdown(v, { brand: "Pine", lang: "en", samples: 10 });
  assert.match(md, /5 records · 4 answers/);
  assert.doesNotMatch(md, /10 times|95%/);
  const mixed = judge([...claims, ...claims.map((c) => ({ ...c, claim: "mentioned" }))], run.answers, brand);
  assert.deepEqual([mixed.records, mixed.received, mixed.value], [5, 4, null]);
});

test("raw cards survive normalization, contradictory flags need review and duplicates never multiply", () => {
  const other = { ...card(true), url: card(true).url + "?utm_source=feed" };
  const run = batch([{ ...five[0], sources: [other, card(false)] }, { ...five[1], sources: [other, card(true)] }]);
  const report = analyze(run), v = judge(claims, run.answers, brand);
  assert.deepEqual([v.count, v.of, report.own_used.conflict, report.own_used.count, report.own_pages[0].answers], [1, 1, 1, 1, 1]);
  assert.equal(run.answers[0].sources.length, 2);
  assert.match(html(report, run, "zh"), /冲突待核/);
  const lists = batch([null, [], [card("false")], [card(null)], [{ url: "https://else.example", cited: true }]].map((sources, i) =>
    ({ ...row(String(i), "Birch", true), sources })));
  const own = analyze(lists).own_used;
  assert.deepEqual([own.unknown, own.empty, own.absent, own.of], [3, 1, 1, 0]);
});

test("refused, blank and failed are separate. A namesake is not a mention, a tie is not first", () => {
  const run = batch([row("1", "Pine (the city)", true, "namesake"), row("2", "Pine and Birch tie.", null, "tied"),
    { ...five[2], status: "refused", text: "Pine" }, { ...five[3], status: "answered", text: "   " }, five[4]],
    "2026-01-01", check({ ...config, brand: "Pine" }));
  const r = analyze(run);
  assert.deepEqual([r.answered, r.failed, r.refused, r.no_answer, r.overall.mention.count], [2, 1, 1, 1, 1]);
  assert.deepEqual([r.recommended.count, r.labels.first, r.labels.tied, r.own_used], [1, 0, 1, null]);
  assert.equal(judge(claims.map((c) => ({ ...c, claim: "mentioned" })), run.answers, brand).count, 1);
  assert.doesNotMatch(html(r, run, "en"), /undefined|NaN/);
  assert.equal(readReply({ choices: [{ message: { refusal: "No." } }] }).refused, true);
  assert.equal(readReply({ output: [{ content: [{ type: "refusal", refusal: "No." }] }] }).refused, true);
  const unjudged = analyze(batch([row("1", "Pine", null, "unclear"), { ...five[1], judgment: null }]));
  assert.equal(unjudged.recommended, null);
});

test("uneven samples: 31/40 by answer, 1/10 by question. Confidence belongs only to the latter", () => {
  const list = Array.from({ length: 40 }, (_, i) => ({ ...row(String(i), (i < 31 ? "Pine " : "Other ") + i), prompt: String(Math.max(0, i - 30)) }));
  const run = batch(list), checks = [...new Set(list.map((r) => r.prompt))].map((prompt) => ({ prompt, engine: list[0].engine, claim: "mentioned" }));
  for (const v of [judge(checks, run.answers, brand), analyze(run).overall.mention]) {
    assert.deepEqual([v.count, v.of, v.value, v.low, v.high, v.by_prompt.value], [31, 40, 31 / 40, null, null, 0.1]);
    assert.ok(v.by_prompt.low <= 0.1 && v.by_prompt.high >= 0.1);
  }
});

test("reimport across dates, shuffled rows, collision protection and separate accounts", async () => {
  const dir = await mkdtemp(join(tmpdir(), "tracker-"));
  const a = batch(five), b = batch(five.slice(1)), shuffled = batch([...five, five[0]].reverse());
  assert.deepEqual(shuffled, a);
  await save(dir, a);
  await save(dir, b);
  await save(dir, shuffled);
  assert.equal((await readRuns(dir)).length, 2);
  assert.equal(analyze(b, [a]).change, null);
  const explicit = (answers) => fromFile(JSON.stringify({ batch_id: "first", at: "2026-04-03", answers }), "input.json", config);
  await save(dir, explicit(five));
  await assert.rejects(save(dir, explicit(five.slice(1))), /Batch ID reused/);
  assert.equal((await readRuns(dir)).at(-1).answers.length, 5);
  assert.throws(() => batch([...five, { ...five[0], account: "blue" }]), /account/);
  assert.throws(() => batch([...five, { ...five[0], text: "Other" }]), /answer ID/);
  const other = batch(five.map((r) => ({ ...r, account: "blue" })), "2026-04-02", { ...config, account: "blue" });
  assert.deepEqual(analyze(a), analyze(shuffled));
  assert.equal(analyze(other, [a]).change, null);
  assert.equal(analyze(other, [a]).history.length, 1);
  const undated = (now) => fromFile(JSON.stringify(five), "a.json", config, new Date(now));
  assert.equal(undated("2026-01-01").run.id, undated("2026-01-02").run.id);
  assert.equal(analyze(undated("2026-01-02"), [a]).change, null);
});

test("only original matching positions pair, including nested AskCrawl conditions", () => {
  const base = { ...five[0], sample: { index: 1, of: 2 }, tier: undefined, channel: { id: "route", tier: "basic" },
    conditions: { surface: "web", requested: { region: "Texas" }, actual: { region: "Texas" }, thinking: false, login: "signed_in" } };
  const before = batch([base]), compare = (props) => analyze(batch([{ ...base, ...props }], "2026-04-08"), [before]).change;
  assert.equal(compare({}).pairs.length, 1);
  for (const props of [
    { country: "CA" }, { region: "Seattle" }, { mode: "thinking" }, { prompt: "other" }, { engine: "doubao.web" },
    { sample: { index: 2, of: 2 } }, { sample: { index: 1, of: 3 } }, { status: "failed" }, { retry_of: "original" },
    { channel: { id: "route", tier: "full" } }, { channel: null }, { conditions: { ...base.conditions, login: "signed_out" } },
    { conditions: { ...base.conditions, actual: { region: "Ohio" } } }, { conditions: { ...base.conditions, thinking: true } },
  ]) assert.equal(compare(props).pairs.length, 0, JSON.stringify(props));
});

test("offline weekly folders: independent count of every pair and every customer, no network", async (t) => {
  t.mock.method(globalThis, "fetch", () => assert.fail("No requests in a weekly report"));
  const dir = await mkdtemp(join(tmpdir(), "weekly-"));
  const clients = JSON.parse(await readFile(new URL("../sample/weekly/clients.json", import.meta.url)));
  assert.deepEqual(await weekly(dir), { records: 270, received: 261, failed: 3, refused: 3, empty: 3, pairs: 261, questions: 30, articles: 3 });
  const summary = await readFile(join(dir, "index.html"), "utf8");
  for (const client of clients) {
    const read = (file) => readFile(join(dir, client.account, file), "utf8");
    const out = JSON.parse(await read("report.json")), page = await read("index.html");
    assert.equal(out.questions, 10);
    assert.equal(out.asked, 90);
    assert.equal(out.charged_usd, null);
    assert.equal(out.change.pairs.length, 87);
    assert.equal(out.change.verdict, "same");
    assert.match(page, /看不出明显变化/);
    assert.ok(!summary.includes(client.brand.brand) && !summary.includes(client.account) && !summary.includes(client.prompts[0]));
    const files = [page, await read("execution.html"), await read("gaps.html"), await read("week-1.html"), await read("week-2.html")];
    assert.match(files[1], /\$1\.81.*\$3\.53.*\$0\.02/s);
    assert.match(files[2], /同页冲突待核/);
    for (const other of clients.filter((c) => c !== client)) {
      for (const text of [...files, await read("report.json")]) assert.ok(!text.includes(other.rival) && !text.includes(other.account));
    }
    const input = [0, 1].map((week) => fixture(client, week).answers);
    for (const prompt of client.prompts) {
      const slots = input[0].filter((r) => r.prompt === prompt && r.status === "answered");
      const pairs = out.change.pairs.filter((p) => p.prompt === prompt);
      assert.equal(pairs.length, slots.length);
      for (const slot of slots) {
        const pair = pairs.find((p) => p.engine === slot.engine && p.sample === slot.sample.index);
        for (const week of [0, 1]) {
          const row = input[week].find((r) => r.id === slot.id);
          assert.equal(pair[week ? "now" : "before"], row.id);
          assert.equal(pair[week ? "is" : "was"], row.text.includes(client.brand.brand) && !row.text.includes("同名书店"));
        }
      }
    }
    for (const text of files) {
      assert.doesNotMatch(text, /<(script|img|link|iframe)[^>]+(src|href)=|undefined|NaN/);
      for (const [, week, row] of text.matchAll(/href="week-([12])\.html#row-(\d+)"/g)) assert.ok(files[Number(week) + 2].includes(`id="row-${row}"`));
    }
  }
});


test("explicit non-mentions count, missing judgments and unmarked sources stay unknown", () => {
  const claim = { prompt: "One?", engine: "doubao.app", claim: "recommended" };
  const make = (yes) => Array.from({ length: 5 }, (_, i) => ({
    ...row(String(i), (i < yes ? "Pine" : "Birch") + " " + i, null), prompt: claim.prompt,
    judgment: null, brands: [{ brand: "Pine", mentioned: i < yes, judgment: i < yes ? { recommendation: "recommended" } : null }],
  }));
  for (const yes of [0, 3]) {
    const input = batch(make(yes)), v = judge([claim], input.answers, brand);
    assert.deepEqual([v.count, v.of, v.rows[0].verdict], [yes, 5, yes ? "varies" : "never"]);
    assert.deepEqual(analyze(input).recommended, { count: yes, of: 5, against: 0 });
    const cited = judge([{ ...claim, claim: "cited" }], input.answers, brand);
    const args = { brand: "Pine", lang: "zh", at: "2026-01-01" };
    for (const out of [verifyHtml(cited, args), verifyMarkdown(cited, args)]) {
      assert.match(out, /收到 5 答，均未知/);
      assert.match(out, /无法核对引用/);
      assert.doesNotMatch(out, /回答太少|0\/0/);
    }
  }
  const unjudged = batch(make(0).map(({ brands, ...r }, i) =>
    i === 0 ? { ...r, mentioned: true, judgment: { recommendation: "unclear" } } : r));
  const unscored = analyze(unjudged);
  assert.equal(unscored.recommended, null);
  assert.deepEqual([unscored.labels.unclear, unscored.labels.unjudged], [1, 4]);
  assert.match(markdown(unscored, "zh"), /推荐判断无法确定/);
  assert.equal(judge([claim], unjudged.answers, brand).rows[0].verdict, "unknown");
});

const period = (day, hits, requested, actual, edit = (r) => r) => {
  const rows = Array.from({ length: 40 }, (_, k) => {
    const p = Math.floor(k / 4);
    return edit({
      id: day + k, engine: "doubao.app", prompt: `Question ${p}`, text: `${p < hits ? "Pine" : "Birch"} ${k}`,
      sample: { index: k % 4 + 1, of: 4 }, channel: { tier: "basic", id: "one", fallback: false },
      conditions: { surface: "app", interface: null, login: "signed_in", thinking: null, requested, actual },
      evidence: { captured_at: day + "T12:00:00Z" },
    }, k);
  });
  return fromFile(JSON.stringify({ data: { items: rows } }), "page.json", config);
};
const blank = { country: null, region: null };
test("country and province targets accept unconfirmed exits, known mismatches stay out", () => {
  const guangdong = { ...blank, region: "广东" }, gz = { country: "CN", region: "广东省-广州市" };
  for (const [req, actual, count] of [
    [{ ...blank, country: "US" }, blank, 40], [guangdong, gz, 40], [guangdong, blank, 40],
    [{ ...blank, country: "US" }, gz, 0], [guangdong, { ...gz, region: "湖南省-长沙市" }, 0],
  ]) {
    const a = period("2026-01-01", 8, req, blank), b = period("2026-01-08", 1, req, actual);
    const c = analyze(b, [a]).change;
    assert.equal(c.pairs.length, count);
    assert.deepEqual(b.answers[0].conditions.actual, actual);
    if (count) {
      assert.deepEqual([c.before.count, c.now.count, c.verdict], [32, 4, "down"]);
      assert.ok(c.pairs.every((p) => p.location_unconfirmed));
    }
  }
  const shenzhen = { ...gz, region: "广东省-深圳市" };
  for (const req of [blank, guangdong]) {
    const a = period("2026-01-01", 8, req, gz), b = period("2026-01-08", 1, req, shenzhen);
    assert.equal(analyze(b, [a]).change.pairs.length, req === blank ? 0 : 40);
  }
});

test("paired changes weight questions equally, use planned coverage and retain four comparable weeks", () => {
  const older = ["01", "08", "15"].map((d) => period("2026-02-" + d, 8, blank, blank));
  const latest = (edit) => analyze(period("2026-02-22", 1, blank, blank, edit), older);
  for (const gap of [{ status: "failed", text: null, evidence: { captured_at: null } }, { retry_of: "original" }]) {
    const r = latest((row, i) => i === 39 ? { ...row, ...gap } : row);
    const c = r.change;
    assert.deepEqual([c.pairs.length, c.before.count, c.now.count, c.verdict], [39, 32, 4, "down"]);
    assert.deepEqual([c.before.by_prompt.value, c.now.by_prompt.value, c.before.low, r.history.length], [0.8, 0.1, null, 4]);
    assert.ok(c.low <= c.value && c.high >= c.value && c.high < 0);
    assert.ok(r.history.every(({ mention }) => mention.unit === "prompt" && mention.enough));
    assert.match(markdown(r, "zh"), /每题等权 80% → 10%/);
  }
  const missing = (n) => latest((row, i) => i % 4 === 3 && i < 4 * n ? { ...row, status: "failed" } : row);
  assert.equal(missing(8).change.verdict, "down");
  const gap = missing(9);
  assert.deepEqual([gap.change.pairs.length, gap.change.reason, gap.change.high], [31, "missing", null]);
  assert.match(html(gap, period("2026-02-22", 1, blank, blank), "zh"), /未配对超过 20%/);
  assert.match(markdown(gap, "en"), /More than 20%/);
  const same = latest((row) => ({ ...row, text: "Pine" }));
  assert.deepEqual([same.change.verdict, same.change.reason, same.change.low], ["not_enough", "distinct", null]);
});

const grid = (hits) => ["doubao.app", "chatgpt.web"].flatMap((engine, lang) => Array.from({ length: 40 }, (_, i) => {
  const p = Math.floor(i / 4), text = `${p < hits ? "Pine" : "Birch"} ${i} ${engine}`;
  return { ...row(`${lang}-${i}`, text), engine, prompt: (lang ? "Question " : "问题 ") + p, sample: i % 4 + 1, samples: 4 };
}));
const compareGrid = (now, before = grid(8)) => analyze(batch(now, "2026-03-08"), [batch(before, "2026-03-01")]);

test("sparse imports use observed combinations including one-sided gaps and failed positions", () => {
  const rows = grid(1), report = compareGrid(rows.concat(rows).reverse());
  assert.deepEqual([report.asked, report.planned, report.change.pairs.length, report.change.before.count,
    report.change.now.count, report.change.verdict], [80, 80, 80, 64, 8, "down"]);
  assert.ok(report.overall.mention.enough);
  assert.ok(report.engines.every((item) => item.planned === 40 && item.mention.planned === 40 && item.mention.enough));
  assert.match(markdown(report, "en"), /80 inferred slots/);
  assert.match(html(report, batch(rows), "zh"), /配对 80 个位置/);
  for (const r of [compareGrid(rows.slice(40)), compareGrid(rows, grid(8).slice(40)),
    compareGrid(rows.map((row, i) => i < 40 ? { ...row, status: "failed" } : row))]) {
    const c = r.change;
    assert.deepEqual([c.pairs.length, c.before.planned, c.now.planned, c.reason], [40, 80, 80, "missing"]);
    assert.equal(r.engines.length, 2);
    assert.equal(r.engines.find((e) => e.id === "doubao.app").planned, 40);
  }
  const gap = compareGrid(rows.slice(4), grid(8).slice(0, -4));
  assert.deepEqual([gap.asked, gap.planned, gap.questions, gap.change.pairs.length], [76, 80, 20, 72]);
  const retry = { ...rows[0], id: "new", retry_of: rows[0].id };
  const replaced = compareGrid([{ ...rows[0], status: "failed" }, retry, ...rows.slice(1)]);
  assert.deepEqual([replaced.asked, replaced.answered, replaced.planned, replaced.change.pairs.length], [81, 80, 80, 79]);
  const duplicates = rows.slice(0, 10).map((item) => ({ ...item, id: item.id + "-extra" }));
  const partial = compareGrid([...duplicates, ...rows.slice(0, 30), ...rows.slice(40)]);
  assert.equal(partial.change.reason, "missing");
  assert.equal(partial.engines.find((e) => e.id === "doubao.app").mention.by_prompt.enough, false);
});

test("explicit plans survive absent rows, reimports and conflicting exports", async () => {
  const rows = grid(1), plan = rows.filter((r) => r.sample === 1).map(({ prompt, engine, samples }) => ({ prompt, engine, samples }));
  const load = (plan, answers = rows.slice(40), at = "2026-04-10") =>
    fromFile(JSON.stringify({ batch_id: at, at, plan, answers }), "batch.json", config);
  const first = load(plan, rows.slice(40), "2026-04-01"), second = load(plan);
  const r = analyze(second, [first]);
  assert.deepEqual([r.planned, r.plan_inferred, r.answered, r.change.reason], [80, false, 40, "missing"]);
  assert.equal(r.engines.find((e) => e.id === "doubao.app").mention.of, 0);
  const folder = await mkdtemp(join(tmpdir(), "plan-"));
  await save(folder, second);
  await save(folder, load(plan.toReversed()));
  await assert.rejects(save(folder, load(plan.slice(10))), /different plan/);
  assert.equal(analyze((await readRuns(folder))[0]).planned, 80);
  assert.throws(() => load(plan.slice(10), rows), /match the supplied plan/);
  assert.throws(() => load([...plan, plan[0]]), /one positive sample count/);
  const rectangular = fromFile(JSON.stringify({ prompts: plan.slice(10).map((p) => p.prompt),
    engines: ["chatgpt.web", "gemini.web"], samples: 4, answers: rows.slice(40) }), "batch.json", config);
  assert.deepEqual([analyze(rectangular).planned, analyze(rectangular).plan_inferred], [80, false]);
  const sampleOnly = fromFile(JSON.stringify({ samples: 4, answers: rows.filter((r) => r.sample === 1)
    .map((r) => ({ ...r, samples: null })) }), "batch.json", config);
  assert.deepEqual([analyze(sampleOnly).asked, analyze(sampleOnly).planned], [20, 80]);
});

test("partial judgments put unknowns next to the confirmed fraction in both headline formats", () => {
  const input = batch(grid(1).slice(0, 40).map((r, i) => ({ ...r, judgment: i < 4 ? "recommended" : null })));
  const r = analyze(input);
  assert.deepEqual([r.recommended.count, r.recommended.of, r.recommendation_known, r.recommendation_unknown], [4, 40, 4, 36]);
  for (const lang of ["en", "zh"]) {
    for (const headline of [html(r, input, lang).split('class="tiles">')[1].split('</div>')[1], markdown(r, lang).split("\n")[4]]) {
      assert.match(headline, /4\/40.*4\/4.*(36 unknown|未知 36)/);
      assert.doesNotMatch(headline, /(?:推荐你|Recommend you)[^·]*10%/);
    }
  }
});
