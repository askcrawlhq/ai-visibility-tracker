import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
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
          return { id: `${id.slice(0, 24)}${String(p).padStart(4, "0")}${engines.indexOf(engine)}${String(i).padStart(7, "0")}`, job_id: id, engine, prompt, prompt_index: p + 1, position: 0, prompt_id: null, meta: null, sample: { index: i + 1, of: input.samples ?? 1 }, status: failed ? "failed" : "answered", failure_reason: failed ? "upstream" : null, text: got.text ?? null, markdown: got.text ?? null, citations: got.citations ?? [], search_queries: null, products: null, brands: null, evidence: { captured_at: "2026-12-23T00:00:00Z" } };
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
    assert.equal(report.change.verdict, "same");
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
  assert.equal(seen.submits[0].key, seen.submits[1].key);
  assert.equal(seen.submits[0].max, "0.0160"); // The quote, not the whole limit.
  assert.equal((await cli(["run", "--again"], { cwd, env })).code, 0);
  assert.notEqual(seen.submits[2].key, seen.submits[0].key);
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
  const cwd = await temp(), prompts = Array.from({ length: 10 }, (_, i) => `question ${i}`), old = check({ brand: "Acme", prompts, engines: ["chatgpt.web"], samples: 4 });
  const make = (hit) => prompts.flatMap((prompt, p) => Array.from({ length: 4 }, (_, i) => ({ prompt, engine: "chatgpt.web", text: hit(p, i) ? `Acme works, ${p} ${i}` : `Nothing here, ${p} ${i}` })));
  const before = fromFile(JSON.stringify(make((p) => p < 8)), "a.json", old, new Date("2026-01-01T00:00:00Z"));
  await save(join(cwd, "data"), before);
  await writeFile(join(cwd, "tracker.json"), JSON.stringify({ brand: "Acme", prompts, engines: ["chatgpt.web"], samples: 4 }));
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

test("import, init and quote text", async () => {
  const cwd = await temp();
  const made = await cli(["init", "Acme", "--category", "widgets", "--competitor", "Globex", "--domain", "acme.com", "--github"], { cwd });
  assert.equal(made.code, 0, made.stderr);
  assert.match(await readFile(join(cwd, ".github/workflows/ai-visibility.yml"), "utf8"), /ai-visibility-tracker@0\.1 run/);
  assert.equal((await cli(["init", "Acme", "--category", "widgets"], { cwd })).code, 1); // Never overwrites settings.
  await writeFile(join(cwd, "mine.csv"), 'prompt,engine,text,sources\nWhat is the best widgets?,other-tool,"Acme, clearly","https://a.com/1 https://b.com/2"\n');
  const read = await cli(["import", "mine.csv"], { cwd });
  assert.equal(read.code, 0, read.stderr);
  assert.match(read.stdout, /100% \(1\/1\)/);
  assert.equal(quote("## Heading\n| Acme | 5 stars |\n", (each) => each.includes("Acme")), "Acme · 5 stars");
});
