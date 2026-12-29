import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { UserError, actions, analyze, check, collect, fromFile, html, judge, markdown, readClaims, readRuns, save, verifyMarkdown } from "../src/index.js";
import { pageOf, quote, siteOf } from "../src/analyze.js";
import { readReply } from "../src/collect.js";
import { parseCsv, toCsv } from "../src/csv.js";
import { idOf } from "../src/words.js";

const CLI = fileURLToPath(new URL("../bin/cli.js", import.meta.url)), SAMPLE = fileURLToPath(new URL("../sample/", import.meta.url));
const temp = () => mkdtemp(join(tmpdir(), "avt-"));
const cli = (args, { cwd, env = {} }) => new Promise((done) => {
  const clean = { ...process.env, ...env };
  if (!("ASKCRAWL_API_KEY" in env)) delete clean.ASKCRAWL_API_KEY;
  delete clean.GITHUB_STEP_SUMMARY;
  if (env.GITHUB_STEP_SUMMARY) clean.GITHUB_STEP_SUMMARY = env.GITHUB_STEP_SUMMARY;
  execFile(process.execPath, [CLI, ...args], { cwd, env: clean }, (error, stdout, stderr) => done({ code: error?.code ?? 0, stdout, stderr }));
});
const conditions = ({ country = null, region = null }) => ({
  surface: "web", interface: null, login: "signed_out", thinking: null,
  requested: { country, region }, actual: { country: null, region: null },
});
const channel = { id: "sample", tier: "basic", fallback: false };
const base = (more = {}) => check({ brand: { brand: "Acme", aliases: ["Acme Inc"], domains: ["acme.com"] }, competitors: ["Globex"], prompts: ["best widget?", "cheap widget?"], engines: ["chatgpt.web", "gemini.web"], samples: 2, ...more });

/** A stand-in for the AskCrawl API: remembers what was submitted and answers from a function. */
async function server(t, { price = 0.002, answer, judgments = true, fail = () => false, late = null } = {}) {
  const jobs = new Map(), seen = { submits: [], quotes: 0, auth: new Set() };
  const http = createServer(async (request, response) => {
    let body = ""; for await (const chunk of request) body += chunk;
    const url = new URL(request.url, "http://x"), input = body ? JSON.parse(body) : {}, send = (status, item, more = {}) => { const data = item.items ? item : { item }; response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify({ code: "ok", request_id: "r", data, ...more })); };
    for (const each of late?.on ? jobs.values() : []) { // The second half arrives only after `late.on` is switched off.
      each.job.counts = { ...each.job.counts, pending: 2, answered: each.items.length - 2 }; each.job.status = "running"; each.job.retry_after_seconds = 0.01;
    }
    if (late && !late.on && !late.retry) for (const each of jobs.values()) { each.job.counts = { ...each.job.counts, pending: 0, answered: each.items.length }; each.job.status = "completed"; }
    seen.auth.add(request.headers.authorization);
    const prompts = (Array.isArray(input.prompts) ? input.prompts : [input.prompts]).map((each) => each?.text ?? each), engines = [input.engines].flat(), n = prompts.length * engines.length * (input.samples ?? 1);
    if (url.pathname === "/v1/answers/quote") { seen.quotes += 1; return send(200, { answers: n, max_charge: (n * price).toFixed(4), currency: "USD", engines: [] }); }
    if (url.pathname === "/v1/answers" && request.method === "POST") {
      const key = request.headers["idempotency-key"]; seen.submits.push({ key, input, max: request.headers["x-max-price"] });
      const id = [...jobs.values()].find((each) => each.key === key)?.id ?? `00000000-0000-4000-8000-${String(jobs.size + 1).padStart(12, "0")}`;
      if (!jobs.has(id)) {
        const items = prompts.flatMap((prompt, p) => engines.flatMap((engine) => Array.from({ length: input.samples ?? 1 }, (_, i) => {
          const failed = fail(prompt, engine, i), got = failed ? {} : answer(prompt, engine, i);
          return { id: `${id.slice(0, 24)}${String(p).padStart(4, "0")}${engines.indexOf(engine)}${String(i).padStart(7, "0")}`, job_id: id, engine, prompt, prompt_index: p + 1, position: 0, prompt_id: null, meta: null, sample: { index: i + 1, of: input.samples ?? 1 }, channel, conditions: conditions(input), status: failed ? "failed" : "answered", failure_reason: failed ? "upstream" : null, text: got.text ?? null, markdown: got.text ?? null, citations: got.citations ?? [], search_queries: null, products: null, brands: null, evidence: { captured_at: "2026-12-23T00:00:00Z" } };
        })));
        const failed = items.filter((each) => each.status === "failed").length;
        jobs.set(id, { key, id, items, job: { id, status: "completed", total: items.length, counts: { answered: items.length - failed, no_answer: 0, refused: 0, failed, pending: 0 }, max_charge: "0.1", held: "0", charged: ((items.length - failed) * price).toFixed(4), retry_after_seconds: null, created_at: "2026-12-23T00:00:00Z" } });
      }
      return send(202, jobs.get(id).job);
    }
    if (url.pathname === "/v1/answers") return send(200, { items: jobs.get(url.searchParams.get("job_id")).items.map((each, i, all) => (late?.on && i >= all.length - 2 ? { ...each, status: "pending", text: null, markdown: null, citations: null } : each)) }, { page: { next_cursor: null, has_more: false, returned: 1 } });
    if (url.pathname === "/v1/reports/judgments") return judgments ? send(200, { job_id: input.job_id, hidden: 0, version: "1", answers: input.answer_ids.map((id) => ({ answer_id: id, engine: "", prompt: "", brands: [{ brand: "Acme", mentioned: true, position: 1, cited: null, sentence: null, judgment: { recommendation: "recommended", tone: "positive", evidence: { text: "Acme is good", start: 0, end: 1 }, limits: null } }] })) }) : (response.writeHead(500), response.end("{}"));
    if (url.pathname === "/v1/reports/recommendations") return send(200, { job_id: input.job_id, hidden: 0, version: "1", total: 1, processed: 1, answers: [], summary: [{ name: "Acme", variants: [], count: 3, limited: 0, engines: ["chatgpt.web"], prompts: [], answer_ids: [] }, { name: "Initech", variants: [], count: 2, limited: 0, engines: ["chatgpt.web"], prompts: [], answer_ids: [] }] });
    const one = url.pathname.match(/^\/v1\/jobs\/([^/]+)(\/retry\/quote)?$/);
    if (one?.[2] && late?.retry) return send(200, { job_id: one[1], quote_id: "q1", expires_at: null, rows: [], unavailable_rows: [], answers: 1, max_charge: "0.002", engines: [] });
    if (late?.retry && url.pathname.endsWith("/retry")) { // The failed answer goes into a job of its own, which stays unfinished.
      const from = jobs.get(url.pathname.split("/")[3]), id = "00000000-0000-4000-8000-00000000beef";
      from.job.retry_job_ids = [id];
      jobs.set(id, { key: "retry", id, items: from.items.filter((each) => each.status === "failed").map((each) => ({ ...each, status: "pending", failure_reason: null })), job: { ...from.job, id, retry_of: from.id, retry_job_ids: undefined, status: "running", total: 1, counts: { answered: 0, no_answer: 0, refused: 0, failed: 0, pending: 1 }, charged: "0", retry_after_seconds: 0.01 } });
      return send(202, jobs.get(id).job);
    }
    if (one?.[2]) return send(200, { job_id: one[1], quote_id: null, expires_at: null, rows: [], unavailable_rows: [], answers: 0, max_charge: "0", engines: [] });
    if (one) return send(200, jobs.get(one[1]).job);
    response.writeHead(404); response.end("{}");
  });
  await new Promise((done) => http.listen(0, "127.0.0.1", done));
  t.after(() => http.close());
  return { seen, env: { ASKCRAWL_API_KEY: "ac_test", ASKCRAWL_BASE_URL: `http://127.0.0.1:${http.address().port}` } };
}
const mixed = (prompt, engine, i) => ({ text: engine === "chatgpt.web" ? `Acme is a solid choice, run ${i} for ${prompt}` : `Globex leads here, run ${i} for ${prompt}`, citations: [{ url: "https://review.example/top?utm_source=x", domain: "review.example", title: "Top widgets", cited: true, position: 1 }, { url: "https://unused.example/", domain: "unused.example", title: "Not used", cited: false, position: 2 }] });

test("settings: says what is wrong, in words", () => {
  assert.throws(() => check({ brand: "A", prompts: ["x"], engines: ["chatgpt"] }), /not a platform ID/);
  assert.throws(() => check({ brand: "A", prompts: ["x", "x"], engines: ["chatgpt.web"] }), /twice/);
  assert.throws(() => check({ brand: "A", prompts: ["x"], engines: ["chatgpt.web"], max_spend_usd: "a lot" }), /amount/);
  assert.throws(() => check({ brand: "A", prompts: ["x"], engines: [{ name: "m", base_url: "http://example.com", model: "m", key_env: "K" }] }), /https/);
  assert.throws(() => check({ brand: "A", competitors: ["a"], prompts: ["x"], engines: ["chatgpt.web"] }), /two brands/);
});

test("csv: quotes, line breaks, byte-order mark, and formulas stay text", () => {
  const rows = parseCsv('\uFEFFprompt,engine\r\n"a ""b"", c\nd",chatgpt.web\r\n\r\n');
  assert.deepEqual(rows, [{ prompt: 'a "b", c\nd', engine: "chatgpt.web" }]);
  assert.match(toCsv(["a"], [["=1+1"], [-2]]), /'=1\+1\n-2/);
});

test("pages: tracking tags go, page numbers in the address stay", () => {
  assert.equal(pageOf("https://a.com/x/?utm_source=chatgpt.com&id=2#top"), "https://a.com/x/?id=2");
  assert.equal(pageOf("https://a.com/article.html#!id=7"), "https://a.com/article.html#!id=7");
  assert.equal(pageOf("https://www.youtube.com/watch?pp=abc&v=123&t=9"), "https://www.youtube.com/watch?v=123");
  assert.equal(siteOf("https://union-click.jd.com/jdc?p=x"), "jd.com");
  assert.equal(siteOf("https://www.iesdouyin.com/share/1"), "douyin.com");
});

test("sample reports: numbers match a plain count, both languages render, nothing loads from the network", async () => {
  for (const lang of ["en", "zh"]) {
    const runs = await readRuns(join(SAMPLE, lang)), report = analyze(runs.at(-1), runs.slice(0, -1)), last = runs.at(-1);
    const names = [last.run.brand.brand, ...last.run.brand.aliases].map((each) => each.toLowerCase());
    assert.equal(report.overall.mention.count, last.answers.filter((each) => names.some((name) => each.text.toLowerCase().includes(name))).length);
    assert.deepEqual([report.recommended.count, report.recommended.of, report.recommendation_unknown], lang === "zh" ? [49, 197, 2] : [103, 160, 0]);
    if (lang === "zh") {
      const qwen = last.answers.filter((row) => row.engine === "qwen.web");
      const listed = report.pages.filter((p) => p.by_engine["qwen.web"]);
      assert.deepEqual([qwen.length, qwen.flatMap((r) => r.sources).length, listed.length], [40, 402, 190]);
      assert.ok(listed.every((p) => p.by_engine["qwen.web"].unknown > 0 && p.by_engine["qwen.web"].used === 0));
      assert.deepEqual([report.own_used.count, report.own_used.of, report.own_used.bounds], [3, 15, [[3, 197], [6, 197]]]);
      assert.match(markdown(report, lang), /百度 AI 搜索 10 题、24 条不同正文/);
      assert.match(html(report, last, lang), /列为来源，引用用途未知/);
    }
    assert.equal(report.change, null); // v1 didn't record the account, tier and mode.
    assert.equal(report.comparison_skipped, true);
    // Exercise the same verdict on a balanced subset with explicit synthetic conditions.
    const complete = runs.at(-1).run.engines.filter((id) => runs.every(({ run, answers }) =>
      answers.filter((row) => row.engine === id).length === run.samples * run.prompts.length));
    const periods = runs.map(({ run, answers }) => ({ run: { ...run, engines: complete, account: "fixture" },
      answers: answers.filter((row) => complete.includes(row.engine)).map((row) => ({ ...row, mode: "standard", tier: "basic", country: "default" })) }));
    assert.equal(analyze(periods[1], [periods[0]]).change.verdict, "same");
    assert.equal(report.engines.reduce((sum, each) => sum + each.mention.of, 0), last.answers.length);
    const page = html(report, last, lang);
    assert.doesNotMatch(page, /<(script|img|link|iframe)[^>]+(src|href)=/i);
    assert.doesNotMatch(page + markdown(report, lang), /undefined|NaN|\[object/);
    assert.ok(actions(report, lang).length >= 3);
  }
});

test("report: text from answers cannot run as code", () => {
  const config = base({ prompts: ["<img src=x onerror=alert(1)>"], engines: ["chatgpt.web"], samples: 1 });
  const fresh = fromFile(JSON.stringify([{ prompt: config.prompts[0], engine: "chatgpt.web", text: 'Acme </div><script>alert("x")</script>', citations: [{ url: "javascript:alert(1)", title: "t", cited: true }, { url: 'https://a.com/"><script>1</script>', title: "<b>", cited: true }] }]), "a.json", config);
  const page = html(analyze(fresh), fresh, "en");
  assert.equal(page.match(/<script>/g).length, 1); // Only the filter script.
  assert.doesNotMatch(page, /<img|javascript:|<b>t|alert\("x"\)/);
});

test("run: quotes first, keeps failed answers out of the rate, and starting again is the same job", async (t) => {
  const { seen, env } = await server(t, { answer: mixed, fail: (prompt, engine, i) => engine === "gemini.web" && prompt === "cheap widget?" && i === 1 }), cwd = await temp();
  await writeFile(join(cwd, "tracker.json"), JSON.stringify({ brand: { brand: "Acme", domains: ["acme.com"] }, competitors: ["Globex"], prompts: ["best widget?", "cheap widget?"], engines: ["chatgpt.web", "gemini.web"], samples: 2 }));
  const first = await cli(["run"], { cwd, env });
  assert.equal(first.code, 0, first.stderr);
  const report = JSON.parse(await readFile(join(cwd, "report/report.json"), "utf8"));
  assert.deepEqual([report.overall.mention.count, report.overall.mention.of, report.failed], [4, 7, 1]);
  assert.deepEqual(report.recommended, { count: 7, against: 0, of: 7 });
  assert.deepEqual([report.pages[0].url, report.pages[0].answers, report.pages.length], ["https://review.example/top", 3, 1]);
  assert.deepEqual(report.also_recommended.map((each) => each.name), ["Initech"]);
  assert.equal((await cli(["run"], { cwd, env })).code, 0);
  assert.equal(seen.submits.length, 1); // Retrieve by job ID. No second submit.
  assert.equal(JSON.parse(await readFile(join(cwd, "report/report.json"), "utf8")).id, report.id);
  assert.equal(seen.submits[0].max, "0.0160"); // The quote, not the whole limit.
  assert.equal((await cli(["run", "--again"], { cwd, env })).code, 0);
  assert.notEqual(seen.submits[1].key, seen.submits[0].key);
  assert.equal((await readdir(join(cwd, "data"))).length, 2);
  // Changed settings on the same day never overwrite answers that were paid for.
  assert.equal((await cli(["run", "--first", "1"], { cwd, env })).code, 0);
  assert.equal((await readdir(join(cwd, "data"))).length, 3);
});

test("run: over the limit nothing is submitted, and the key is never printed", async (t) => {
  const { seen, env } = await server(t, { answer: mixed, price: 1 }), cwd = await temp();
  await writeFile(join(cwd, "tracker.json"), JSON.stringify({ brand: "Acme", prompts: ["best widget?"], engines: ["chatgpt.web"] }));
  const result = await cli(["run"], { cwd, env });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /could cost \$3,.*Nothing was sent/s);
  assert.equal(seen.submits.length, 0);
  assert.doesNotMatch(result.stdout + result.stderr, /ac_test/);
});

test("run: long lists are split into jobs, and the limit covers all of them", async (t) => {
  const { seen, env } = await server(t, { answer: mixed }), cwd = await temp(), prompts = Array.from({ length: 120 }, (_, i) => `question ${i}`);
  const put = (max) => writeFile(join(cwd, "tracker.json"), JSON.stringify({ brand: "Acme", prompts, engines: ["chatgpt.web", "gemini.web"], samples: 3, max_spend_usd: max }));
  await put("1.43");
  assert.equal((await cli(["run"], { cwd, env })).code, 1);
  assert.equal(seen.submits.length, 0);
  await put("1.44");
  const result = await cli(["run"], { cwd, env });
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(seen.submits.map((each) => each.input.prompts.length).sort(), [37, 83]);
  assert.equal(JSON.parse(await readFile(join(cwd, "report/report.json"), "utf8")).answered, 720);
});

test("run: slow answers do not hold up the report, and arrive with the same job", async (t) => {
  const late = { on: true }, { seen, env } = await server(t, { answer: mixed, late }), config = base({ samples: 2 });
  const { AskCrawl } = await import("askcrawl"), client = new AskCrawl({ apiKey: env.ASKCRAWL_API_KEY, baseUrl: env.ASKCRAWL_BASE_URL });
  const partial = await collect(config, { client, waitMs: 60 }), report = analyze(partial);
  assert.deepEqual([report.pending, report.overall.mention.of], [2, 6]);
  assert.match(markdown(report, "en"), /2 answers had not arrived yet/);
  late.on = false;
  const full = analyze(await collect(config, { client }));
  assert.deepEqual([full.pending, full.overall.mention.of], [0, 8]);
  assert.equal(new Set(seen.submits.map((each) => each.key)).size, 1);
});

test("run: a wait that ends during a second try still reports on every answer", async (t) => {
  const { env } = await server(t, { answer: mixed, late: { retry: true }, fail: (prompt, engine, i) => engine === "gemini.web" && prompt === "cheap widget?" && i === 1 });
  const { AskCrawl } = await import("askcrawl"), client = new AskCrawl({ apiKey: env.ASKCRAWL_API_KEY, baseUrl: env.ASKCRAWL_BASE_URL });
  const fresh = await collect(base({ samples: 2 }), { client, waitMs: 60 }), report = analyze(fresh);
  assert.deepEqual([report.asked, report.overall.mention.count, report.overall.mention.of, fresh.run.charged_usd], [8, 4, 7, "0.014"]);
});

test("run: a missing judgment does not lose the answers", async (t) => {
  const { env } = await server(t, { answer: mixed, judgments: false }), cwd = await temp();
  await writeFile(join(cwd, "tracker.json"), JSON.stringify({ brand: "Acme", prompts: ["best widget?"], engines: ["chatgpt.web"] }));
  const result = await cli(["run"], { cwd, env });
  assert.equal(result.code, 0, result.stderr);
  const report = JSON.parse(await readFile(join(cwd, "report/report.json"), "utf8"));
  assert.equal(report.recommended, null);
  assert.equal(report.overall.mention.count, 3);
});

test("run --fail-on-drop: code 3 only when the drop is larger than chance", async (t) => {
  const cwd = await temp(), prompts = Array.from({ length: 10 }, (_, i) => `question ${i}`), old = check({ brand: "Acme", account: "fixture", country: "US", prompts, engines: ["chatgpt.web"], samples: 4 });
  const make = (hit) => prompts.flatMap((prompt, p) => Array.from({ length: 4 }, (_, i) => ({ prompt, engine: "chatgpt.web", channel, conditions: conditions(old),
    sample: i + 1, samples: 4, captured_at: "2026-01-01T00:00:00Z", text: hit(p, i) ? `Acme works, ${p} ${i}` : `Nothing here, ${p} ${i}` })));
  const before = fromFile(JSON.stringify(make((p) => p < 8)), "a.json", old, new Date("2026-01-01T00:00:00Z"));
  await save(join(cwd, "data"), before);
  await writeFile(join(cwd, "tracker.json"), JSON.stringify({ brand: "Acme", account: "fixture", country: "US", prompts, engines: ["chatgpt.web"], samples: 4 }));
  const { env } = await server(t, { answer: (prompt, _, i) => ({ text: prompt === "question 0" ? `Acme works again ${i}` : `Nothing here ${prompt} ${i}` }) });
  assert.equal((await cli(["run", "--fail-on-drop"], { cwd, env })).code, 3);
  assert.match(await readFile(join(cwd, "report/report.md"), "utf8"), /Down since 2026-01-01/);
});

test("model APIs: both reply shapes, sources kept, no retry after a timeout or a refusal", async () => {
  assert.deepEqual(readReply({ choices: [{ message: { content: "Hi", annotations: [{ type: "url_citation", url_citation: { url: "https://a.com", title: "A" } }] } }], citations: ["https://b.com"] }), { text: "Hi", sources: [{ url: "https://a.com", title: "A", cited: true }, { url: "https://b.com", title: null, cited: null }] });
  assert.deepEqual(readReply({ output: [{ type: "web_search_call", action: { sources: [{ url: "https://c.com" }] } }, { type: "message", content: [{ type: "output_text", text: "Yo", annotations: [{ type: "url_citation", url: "https://c.com", title: "C" }] }] }] }), { text: "Yo", sources: [{ url: "https://c.com", title: null, cited: true }] });
  const engine = { name: "official", base_url: "https://api.example.com/v1", model: "m", key_env: "MODEL_KEY" };
  let calls = 0;
  const { answers } = await collect(base({ engines: [engine], prompts: ["best widget?"], samples: 1 }), { env: { MODEL_KEY: "secret" }, fetchImpl: async () => { calls += 1; return new Response("{}", { status: 401 }); } });
  assert.deepEqual([calls, answers[0].status, answers[0].failure_reason], [1, "failed", "HTTP 401"]);
  await assert.rejects(collect(base({ engines: [engine] }), { env: {} }), (error) => error instanceof UserError && /MODEL_KEY/.test(error.message));
});

test("verify: only the pairs in the report are asked, and each claim gets its own verdict", async (t) => {
  const { seen, env } = await server(t, { answer: (prompt, engine, i) => ({ text: prompt === "always?" ? `Acme it is, ${i}` : prompt === "sometimes?" && i < 2 ? `Maybe Acme, ${i}` : `Globex, ${engine} ${i}` }) }), cwd = await temp();
  await writeFile(join(cwd, "claims.csv"), "Question,Platform,Claim\nalways?,ChatGPT,mentioned\nsometimes?,ChatGPT,\nnever?,Gemini,named\n");
  const result = await cli(["verify", "claims.csv", "--brand", "Acme"], { cwd, env });
  assert.equal(result.code, 0, result.stderr);
  const report = JSON.parse(await readFile(join(cwd, "report/report.json"), "utf8"));
  assert.deepEqual(report.rows.map((each) => [each.count, each.of, each.verdict]), [[5, 5, "holds"], [2, 5, "varies"], [0, 5, "never"]]);
  assert.deepEqual(seen.submits.map((each) => [each.input.prompts, each.input.engines]).sort((a, b) => b[0].length - a[0].length), [[["always?", "sometimes?"], ["chatgpt.web"]], [["never?"], ["gemini.web"]]]);
  const over = await cli(["verify", "claims.csv", "--brand", "Acme", "--max-spend", "0.01"], { cwd, env });
  assert.equal(over.code, 1);
  assert.equal(seen.submits.length, 2);
});

test("verify: Chinese columns and platform names work, unclear ones are refused", () => {
  assert.deepEqual(readClaims("问题,平台,结果\n哪个好？,豆包,推荐\n哪个好？,豆包,推荐\n", "a.csv"), [{ prompt: "哪个好？", engine: "doubao.web_signed_out", claim: "recommended" }]);
  assert.throws(() => readClaims("prompt,engine\nx,Bard 9\n", "a.csv"), /not a platform we know/);
  assert.throws(() => judge([{ prompt: "x", engine: "chatgpt.web", claim: "cited" }], [], { brand: "Acme", aliases: [], domains: [], exclude: [] }), /--domain/);
  assert.equal(idOf("Google AI Overviews"), "google.ai_overview");
});

test("verify: with no answers the report has no empty headline", () => {
  const claims = [{ prompt: "x", engine: "chatgpt.web", claim: "mentioned" }], target = { brand: "Acme", aliases: [], domains: [], exclude: [] };
  assert.doesNotMatch(verifyMarkdown(judge(claims, [], target), { brand: "Acme", samples: 5, lang: "en" }), /\*{4}/);
});

test("Chinese init points to the editable questions and quotes exactly the first run", async () => {
  const cwd = await temp();
  const made = await cli(["init", "示例", "--category", "扫地机器人"], { cwd });
  assert.equal(made.code, 0, made.stderr);
  assert.match(made.stdout, /tracker\.json.*prompts.*前三题/);
  assert.deepEqual(made.stdout.split("\n").map(line => line.trim()).filter(line => line.startsWith("npx ")), [
    "npx ai-visibility-tracker run --quote --first 3", "npx ai-visibility-tracker run --first 3",
  ]);
  assert.ok(made.stdout.includes("同意扣费后"));
  const saved = JSON.parse(await readFile(join(cwd, "tracker.json")));
  assert.equal(saved.prompts.length, 10);
  assert.equal(3 * saved.samples * saved.engines.length, 36);
});

test("import, init and quote text", async () => {
  const cwd = await temp();
  const made = await cli(["init", "Acme", "--category", "widgets", "--competitor", "Globex", "--domain", "acme.com", "--github"], { cwd });
  assert.equal(made.code, 0, made.stderr);
  const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url)));
  assert.ok((await readFile(join(cwd, ".github/workflows/ai-visibility.yml"), "utf8")).includes(`ai-visibility-tracker@${version} run --wait 45 --fail-on-drop`));
  assert.ok(JSON.parse(await readFile(join(cwd, "tracker.json"))).account);
  assert.equal((await cli(["init", "Acme", "--category", "widgets"], { cwd })).code, 1); // Never overwrites settings.
  await writeFile(join(cwd, "mine.csv"), 'prompt,engine,text,sources\nWhat is the best widgets?,other-tool,"Acme, clearly","https://a.com/1 https://b.com/2"\n');
  const read = await cli(["import", "mine.csv"], { cwd });
  assert.equal(read.code, 0, read.stderr);
  assert.match(read.stdout, /100% \(1\/1\)/);
  assert.equal(quote("## Heading\n| Acme | 5 stars |\n", (each) => each.includes("Acme")), "Acme · 5 stars");
});


test("mixed run retrieves one job and reuses all model successes, only replacing a definite rejection", async (t) => {
  for (const rejected of [false, true]) {
    const late = { on: !rejected }, { seen, env } = await server(t, { answer: mixed, late });
    const model = { name: "custom", model: "demo", key_env: "MODEL_KEY", base_url: "http://localhost:1" };
    const config = base({ engines: ["chatgpt.web", model], account: "one" });
    let calls = 0, saved;
    const fetchImpl = async () => ++calls === 1 && rejected ? new Response("{}", { status: 400 }) :
      Response.json({ choices: [{ message: { content: `Model reply ${calls}` } }] });
    const opts = { env: { ...env, MODEL_KEY: "offline" }, fetchImpl, waitMs: 40,
      checkpoint: (batch) => { saved = structuredClone(batch); } };
    const first = await collect(config, opts);
    late.on = false;
    const second = await collect(config, { ...opts, resume: first });
    const last = await collect(config, { ...opts, env, resume: second });
    assert.deepEqual([last.answers.length, analyze(last).answered, seen.submits.length, calls], [8, 8, 1, rejected ? 5 : 4]);
    assert.deepEqual(last.run.askcrawl_jobs, first.run.askcrawl_jobs);
    for (const row of first.answers.filter((row) => row.engine === "custom" && row.status === "answered"))
      assert.deepEqual(last.answers.find((x) => x.id === row.id), row);
    if (rejected) assert.equal(last.answers.find((r) => r.retry_of).original.failure_reason, "HTTP 400");
    assert.ok(saved.answers.some((r) => r.failure_reason === "delivery or charge unknown"));
  }
});

test("ambiguous model delivery, provider errors, empty answers and refusals never resubmit", async () => {
  const model = { name: "custom", model: "demo", key_env: "MODEL_KEY", base_url: "http://localhost:1" };
  const config = base({ engines: [model], samples: 1, prompts: ["Test"] });
  for (const response of [null, new Response("", { status: 502 }), Response.json({ charged: null }, { status: 400 }),
    Response.json({ error: { charged: true } }, { status: 400 }), Response.json({}), Response.json({ choices: [{ message: { refusal: "No" } }] })]) {
    let calls = 0;
    const opts = { env: { MODEL_KEY: "offline" }, fetchImpl: async () => { calls++; if (!response) throw new Error("connection lost"); return response; } };
    const first = await collect(config, opts);
    const second = await collect(config, { ...opts, resume: first });
    assert.equal(calls, 1);
    assert.deepEqual(second.answers, first.answers);
    await assert.rejects(collect(base({ engines: [{ ...model, model: "other" }] }), { ...opts, resume: first }), /Model settings/);
  }
});

test("legacy adoption requires explicit confirmation, preserves answers and binds the owner", async () => {
  const cwd = await temp(), folder = join(cwd, "data"), file = join(cwd, "tracker.json");
  const legacy = base(), old = fromFile("prompt,engine,text\nQ,chatgpt.web,Acme", "old.csv", legacy);
  delete old.run.account;
  old.run.version = 1;
  await save(folder, old);
  const lines = join(folder, old.run.id, "answers.jsonl"), original = await readFile(lines, "utf8");
  await writeFile(file, JSON.stringify(legacy));
  assert.match((await cli(["report"], { cwd })).stderr, /--adopt-legacy/);
  await writeFile(file, JSON.stringify({ ...legacy, account: "one" }));
  assert.equal((await cli(["report"], { cwd })).code, 0);
  assert.equal((await cli(["run", "--fail-on-drop"], { cwd })).code, 1);
  assert.equal((await cli(["report", "--adopt-legacy"], { cwd })).code, 0);
  assert.equal((await readRuns(folder))[0].run.account, "one");
  assert.equal(await readFile(lines, "utf8"), original);
  await writeFile(file, JSON.stringify({ ...legacy, account: "two" }));
  assert.match((await cli(["report", "--adopt-legacy"], { cwd })).stderr, /another account/);
});

test("import selects the requested snapshot, same-time saves stay ordered, changing only domains keeps decisions", async () => {
  const cwd = await temp(), settings = base({ account: "x" }), file = join(cwd, "tracker.json");
  await writeFile(file, JSON.stringify(settings));
  const answer = (id) => ({ id, prompt: id, engine: "chatgpt.web", text: "Acme", judgment: { recommendation: "conditional", evidence: "For students" } });
  const put = async (batch_id, answers) => {
    const name = batch_id + ".json";
    await writeFile(join(cwd, name), JSON.stringify({ at: "2026-01-01", batch_id, answers }));
    const result = await cli(["import", name], { cwd });
    assert.equal(result.code, 0, result.stderr);
    const report = JSON.parse(await readFile(join(cwd, "report/report.json")));
    assert.equal(report.imported_from, name);
    return report;
  };
  await put("am", [answer("a")]);
  await put("pm", [answer("p")]);
  assert.equal((await put("pm", [answer("q"), answer("p")])).asked, 2);
  assert.equal((await put("am", [answer("a"), answer("a")])).asked, 1);
  const runs = await readRuns(join(cwd, "data"));
  assert.deepEqual(runs.map(({ run }) => run.imported_from), ["am.json", "pm.json"]);
  settings.brand.domains.push("added.example");
  await writeFile(file, JSON.stringify(settings));
  assert.equal((await cli(["report"], { cwd })).code, 0);
  assert.equal(JSON.parse(await readFile(join(cwd, "report/report.json"))).labels.conditional, 2);
  assert.match(await readFile(join(cwd, "report/index.html"), "utf8"), /For students/);
});

test("legacy aliases can change, but rules, different brands and conflicting owners cannot be merged", async (t) => {
  const cwd = await temp(), folder = join(cwd, "data"), settings = base({ account: "one" });
  const set = (config) => writeFile(join(cwd, "tracker.json"), JSON.stringify(config));
  const files = [];
  for (const [index, aliases] of [[], ["Acme Inc"], []].entries()) {
    const config = base({ brand: { brand: "Acme", aliases } });
    const batch = fromFile(JSON.stringify({ at: `2026-02-0${index + 1}`, answers: [{ prompt: "Q", engine: "chatgpt.web", text: "Acme",
      judgment: "first", evidence_text: "Private review", mode: "web", tier: "basic", country: "default", sample: 1, samples: 1 }] }), "old.json", config);
    await save(folder, batch);
    files.push(join(folder, batch.run.id, "answers.jsonl"));
  }
  const lines = () => Promise.all(files.map((f) => readFile(f, "utf8")));
  const saved = await lines(), { env, seen } = await server(t, { answer: mixed });
  const read = async () => JSON.parse(await readFile(join(cwd, "report/report.json")));
  settings.brand.aliases = [];
  await set({ ...settings, account: null });
  const preview = await cli(["report"], { cwd });
  assert.equal(preview.code, 0);
  assert.match(preview.stderr, /aliases.*Acme Inc.*cannot be compared/);
  assert.match(preview.stderr, /--adopt-legacy/);
  assert.ok((await readRuns(folder)).every(({ run }) => !run.account));
  await set({ ...settings, brand: "Other" });
  const adopt = () => cli(["report", "--adopt-legacy"], { cwd });
  assert.equal((await adopt()).code, 1);
  await set(settings);
  await writeFile(files[2], JSON.stringify({ ...JSON.parse(saved[2]), customer_id: "two" }));
  assert.equal((await adopt()).code, 1);
  assert.ok((await readRuns(folder)).every(({ run }) => !run.account));
  assert.equal((await cli(["run"], { cwd, env })).code, 1);
  assert.equal(seen.submits.length, 0);
  await writeFile(files[2], saved[2]);
  assert.equal((await adopt()).code, 0);
  assert.equal((await read()).change, null);
  assert.ok((await readRuns(folder)).every(({ run }) => run.account === "one"));
  assert.doesNotMatch((await cli(["report"], { cwd })).stderr, /--adopt-legacy/);
  assert.equal((await read()).labels.first, 1);
  await set({ ...settings, brand: "Other" });
  assert.equal((await cli(["report"], { cwd })).code, 0);
  assert.equal((await read()).recommended, null);
  assert.doesNotMatch(await readFile(join(cwd, "report/index.html"), "utf8"), /Private review/);
  assert.deepEqual(await lines(), saved);
});

test("rate limiting waits once and repeated rejections recover with the original web job", async (t) => {
  for (const status of [429, 401]) {
    const { seen, env } = await server(t, { answer: mixed });
    const model = { name: "custom", model: "demo", key_env: "MODEL_KEY", base_url: "http://localhost:1" };
    const config = base({ engines: ["chatgpt.web", model], samples: 1, prompts: Array.from({ length: 10 }, (_, i) => `Q${i}`) });
    const done = new Set(), times = [], notes = [];
    const fetchImpl = async (_, init) => {
      const prompt = JSON.parse(init.body).messages[0].content;
      assert.ok(!done.has(prompt));
      times.push(Date.now());
      if (times.length <= (status === 429 ? 4 : 20)) return Response.json({ error: { type: "requests" } },
        { status, headers: { "Retry-After": "1" } });
      done.add(prompt);
      return Response.json({ choices: [{ message: { content: "Result " + prompt } }] });
    };
    const opts = { env: { ...env, MODEL_KEY: "offline" }, fetchImpl, onNote: (text) => notes.push(text) };
    let resume = await collect(config, opts);
    const jobs = resume.run.askcrawl_jobs;
    if (status === 429) {
      assert.equal(times.length, 14);
      assert.ok(times[4] - times[3] >= 990);
    } else {
      assert.equal(done.size, 0);
      resume = await collect(config, { ...opts, resume });
      assert.equal(times.length, 20);
      config.engines[1].model = "corrected";
      resume = await collect(config, { ...opts, resume });
    }
    const final = await collect(config, { ...opts, resume });
    assert.deepEqual([done.size, seen.submits.length, times.length, analyze(final).answered], [10, 1, status === 429 ? 14 : 30, 20]);
    assert.deepEqual(final.run.askcrawl_jobs, jobs);
    assert.match(notes.join(" "), /billed separately/);
    assert.ok(final.answers.filter((r) => r.retry_of).every((r) => r.original.failure_reason === `HTTP ${status}`));
  }
});

test("long Retry-After defers work, persistent 429 is bounded and ambiguous charges never retry", async () => {
  const model = { name: "custom", model: "demo", key_env: "MODEL_KEY", base_url: "http://localhost:1" };
  const config = base({ engines: [model], prompts: ["Test"], samples: 1 });
  for (const [after, error, expected] of [["0", {}, 4], ["3600", {}, 1], [new Date(Date.now() + 3600000).toUTCString(), {}, 1],
    ["0", { accepted: null }, 1], ["0", { billed: true }, 1], ["0", { charged: null }, 1], ["0", { received: true }, 1]]) {
    let calls = 0;
    const opts = { env: { MODEL_KEY: "offline" }, fetchImpl: async () => {
      calls++;
      return Response.json({ error }, { status: 429, headers: { "Retry-After": after } });
    } };
    const resume = await collect(config, opts);
    const next = await collect(config, { ...opts, resume });
    assert.equal(calls, expected);
    assert.equal(next.answers[0].status, "failed");
    if (after !== "0") assert.ok(next.answers[0].retry_at > Date.now());
  }
});

test("drop alerts distinguish first baseline, no change, no pairs, whole-engine loss and the 20% boundary", async (t) => {
  const prompts = Array.from({ length: 10 }, (_, i) => `Q${i}`);
  for (const [gap, code] of [["first", 0], ["same", 0], ["none", 1], ["engine", 1], [8, 3], [9, 1]]) {
    const cwd = await temp(), engines = gap === "engine" ? ["chatgpt.web", "gemini.web"] : ["chatgpt.web"];
    const settings = base({ prompts, engines, samples: 4, account: "test", country: "US" });
    await writeFile(join(cwd, "tracker.json"), JSON.stringify(settings));
    const text = (prompt, engine, i, n) => `${prompts.indexOf(prompt) < n ? "Acme" : "Globex"} ${prompt} ${engine} ${i}`;
    if (gap !== "first") {
      const answers = engines.flatMap((engine) => prompts.flatMap((prompt) => Array.from({ length: 4 }, (_, i) => ({
        prompt, engine, channel, conditions: conditions({ country: gap === "none" ? "CA" : "US" }), sample: i + 1, samples: 4, text: text(prompt, engine, i, 8),
      }))));
      await save(join(cwd, "data"), fromFile(JSON.stringify({ at: "2026-01-01", answers }), "first.json", settings));
    }
    const { env } = await server(t, { answer: (p, e, i) => ({ text: text(p, e, i, gap === "same" ? 8 : 1) }),
      fail: (p, e, i) => e === "gemini.web" || (i === 3 && prompts.indexOf(p) < gap) });
    const result = await cli(["run", "--fail-on-drop"], { cwd, env });
    assert.equal(result.code, code, gap + " " + result.stderr);
    const report = JSON.parse(await readFile(join(cwd, "report/report.json")));
    if (code === 1) assert.match(result.stderr, /Drop alert unavailable/);
    if (gap === "first") assert.equal(report.change, null);
    else assert.equal(report.change.verdict, code === 3 ? "down" : code === 1 ? "not_enough" : "same");
    if (gap === "engine") assert.deepEqual([report.change.pairs.length, report.change.now.planned], [40, 80]);
  }
});

test("weekly run uploads a report only when this run wrote one", async () => {
  const template = await readFile(new URL("../templates/ai-visibility.yml", import.meta.url), "utf8");
  assert.match(template, /if: always\(\) && steps\.collect\.outputs\.fresh == 'true'/);
  const step = template.split("run: |-\n")[1].split("        env:")[0];
  // [what this run writes, exit code] -> is last week's report replaced and offered for upload?
  for (const [writes, code, fresh] of [["", 1, false], ["", 0, false], ["files", 1, false], ["files summary", 0, true], ["files summary", 3, true]]) {
    const cwd = await temp(), bin = join(cwd, "bin"), output = join(cwd, "output"), summary = join(cwd, "summary");
    await mkdir(bin);
    await mkdir(join(cwd, "report"));
    await writeFile(join(cwd, "report/report.md"), "last week");
    await writeFile(output, "");
    await writeFile(summary, "");
    await writeFile(join(bin, "npx"), `#!/bin/bash
out="\${@: -1}"
[[ "${writes}" == *files* ]] && for f in index.html report.md report.json pages.csv; do echo "this week" > "$out/$f"; done
[[ "${writes}" == *summary* ]] && echo done >> "$GITHUB_STEP_SUMMARY"
exit ${code}
`);
    await chmod(join(bin, "npx"), 0o755);
    const env = { PATH: bin + ":" + process.env.PATH, RUNNER_TEMP: cwd, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary };
    const exit = await new Promise((done) => execFile("bash", ["-e", "-c", step], { cwd, env }, (error) => done(error?.code ?? 0)));
    assert.equal(exit, code);
    assert.equal((await readFile(output, "utf8")).trim(), fresh ? "fresh=true" : "");
    assert.equal((await readFile(join(cwd, "report/report.md"), "utf8")).trim(), fresh ? "this week" : "last week");
  }
});

test("weekly save persists a generated account across clean checkouts and stages only named outputs", async (t) => {
  const template = await readFile(new URL("../templates/ai-visibility.yml", import.meta.url), "utf8");
  const saveStep = template.split("run: |\n")[1].split("          git push")[0];
  assert.doesNotMatch(saveStep, /git push|npx|ASKCRAWL_API_KEY/);
  const root = await temp(), env = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: "1" };
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  git(root, "init", "-q");
  await writeFile(join(root, "tracker.json"), JSON.stringify(base()));
  git(root, "add", "--", "tracker.json");
  git(root, "-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-qm", "settings");
  const clock = join(root, "clock.mjs");
  await writeFile(clock, 'globalThis.Date = class extends Date { constructor(...a) { super(...(a.length ? a : [process.env.DAY])); } };');
  const service = await server(t, { answer: mixed });
  let source = root, account;
  for (const day of ["2026-03-01", "2026-03-08"]) {
    const cwd = await temp();
    git(root, "clone", "--local", "-q", source, cwd);
    assert.equal(git(cwd, "status", "--porcelain"), "");
    const result = await cli(["run"], { cwd, env: { ...service.env, NODE_OPTIONS: "--import=" + clock, DAY: day } });
    assert.equal(result.code, 0, result.stderr);
    const config = JSON.parse(await readFile(join(cwd, "tracker.json")));
    assert.ok(config.account);
    account ??= config.account;
    assert.equal(config.account, account);
    await writeFile(join(cwd, "data/unrelated.txt"), "not for git");
    await writeFile(join(cwd, "report/unrelated.txt"), "not for git");
    execFileSync("bash", ["-e", "-o", "pipefail", "-c", saveStep], { cwd, env });
    const files = git(cwd, "ls-files");
    assert.doesNotMatch(files, /unrelated/);
    assert.match(files, /report\/report.json/);
    assert.ok(files.includes(`data/${day}/answers.jsonl`));
    assert.equal(JSON.parse(git(cwd, "show", "HEAD:tracker.json")).account, account);
    await writeFile(join(cwd, "tracker.json"), JSON.stringify({ ...config, unrelated: "do not save" }));
    assert.throws(() => execFileSync("bash", ["-e", "-c", saveStep], { cwd, env, stdio: "pipe" }));
    assert.equal(git(cwd, "diff", "--cached", "--name-only"), "");
    source = cwd;
  }
  assert.equal((await readRuns(join(source, "data"))).length, 2);
  assert.equal(service.seen.submits.length, 2);
});

test("both demos label synthetic data and keep the saved sample layout without live references", async () => {
  assert.doesNotMatch(await readFile(new URL("../README.md", import.meta.url), "utf8"), /\bdemo\b[^.!?\n]*\bhistorical\s+answers\b/i);
  for (const lang of ["en", "zh"]) {
    const cwd = await temp();
    const help = await cli(["--help", "--lang", lang], { cwd });
    assert.equal(help.code, 0);
    assert.match(help.stdout, /synthetic data, no collection.*合成演示，不采集/);
    const result = await cli(["demo", "--lang", lang], { cwd });
    assert.equal(result.code, 0);
    assert.match(result.stderr, /Synthetic answers.*No collection or charge.*合成演示/);
    const report = JSON.parse(await readFile(join(cwd, "report/report.json"), "utf8"));
    const runs = await readRuns(join(SAMPLE, lang));
    assert.equal(runs.length, 2);
    const zh = lang === "zh";
    assert.deepEqual(runs.map(({ answers }) => answers.length), zh ? [200, 197] : [149, 160]);
    assert.deepEqual([report.own_used.count, report.own_used.of, report.own_used.bounds],
      zh ? [3, 15, [[3, 197], [6, 197]]] : [4, 12, [[4, 160], [7, 160]]]);
    assert.match(report.brand, zh ? /合成演示/ : /synthetic demo/);
    for (const { run, answers } of runs) {
      assert.deepEqual(run.askcrawl_jobs, []);
      assert.equal(run.charged_usd, null);
      for (const row of answers) {
        assert.ok(row.id.startsWith("synthetic-"));
        assert.ok(row.text.startsWith(zh ? "【合成示例】" : "[Synthetic example]"));
        for (const { url } of row.sources) {
          const link = new URL(url);
          assert.equal(link.username + link.password + link.search + link.hash, "");
          assert.ok(link.hostname.endsWith(".example"));
        }
      }
    }
  }
});
