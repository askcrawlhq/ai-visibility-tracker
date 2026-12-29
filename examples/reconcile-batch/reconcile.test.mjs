import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { audit } from "./audit.mjs";
import { clock, example } from "./demo.mjs";

const now = Date.parse(clock);
function run(change = () => {}) {
  const x = example();
  change(x, x.job.data.item, x.pages[0].response.data.items, x.quotes[0].data.item);
  return audit(x, now);
}
function stop(action, ...changes) {
  for (const change of changes) {
    const result = run(change);
    assert.equal(result.action, action, change.toString());
    assert.equal(result.max_usd, undefined);
  }
}

test("two merged pages, repeated prompt ID, original counts and a separate content gap", () => {
  const r = run();
  assert.deepEqual(r.targets, { input: 13, excluded: 1, duplicates: 1, unique: 11, answered: [2, 19] });
  assert.deepEqual([r.refused, r.no_answer, r.unavailable], [[4], [7], [9, 10]]);
  assert.deepEqual(r.quoted, [0, 1, 3, 5, 6, 12, 29]);
  assert.equal(r.row_micros.reduce((a, b) => a + b), 44050);
  assert.deepEqual([r.action, r.max_usd, r.comparison_rows, r.comparison_usd], ["review", "0.04405", 24, "0.1509"]);
  assert.deepEqual([r.balance, r.settled, r.delivered], [null, null, null]);
});

test("single untagged job, full terminal page, no retries or saved quote", () => {
  const job_id = "one";
  const item = { job_id, id: "first", engine: "alpha", position: 0, prompt_index: 1, prompt_id: null,
    sample: { index: 1, of: 1 }, channel: { tier: "full" }, status: "answered", failure_reason: null,
    conditions: { requested: { country: "GB", region: null } } };
  const input = {
    scope: { customer: "local", project: "red", job_id, tier: "full", country: "GB", region: null, untagged: true },
    receipt: "clear", targets: [],
    job: { code: "ok", data: { item: { id: job_id, status: "completed", total: 1, engines: ["alpha"],
      prompt_count: 1, samples: 1, counts: { answered: 1, refused: 0, no_answer: 0, failed: 0, pending: 0 } } } },
    pages: [{ job_id, include_retries: true, cursor: null, response: { code: "ok", data: { items: [item] },
      page: { next_cursor: null, cursor_expires_at: null, has_more: false, returned: 1 } } }],
  };
  assert.equal(audit(input).action, "none");
  delete input.scope.untagged;
  assert.equal(audit(input).action, "owner");
});

test("a failed replacement uses its own answer ID and the original position", () => {
  const replaced = (x, j, a, q) => {
    j.retry_job_ids.push("later");
    a[0].job_id = "later";
    a[0].id = "replacement";
    q.rows[0].answer_id = "replacement";
  };
  assert.equal(run(replaced).retry_jobs, 2);
  stop("range", (x, j, a, q) => { replaced(x, j, a, q); q.rows[0].answer_id = "old-0"; });
  stop("owner", (x, j, a) => a[2].job_id = "foreign", (x, j) => delete j.retry_job_ids,
    (x, j) => j.retry_of = "other", (x, j, a) => a[1].id = a[0].id, (x, j) => j.end_user = "other",
    x => delete x.scope.project, x => x.scope.project = "alien",
    (x, j) => delete j.end_user, x => delete x.targets[0].customer,
    (x, j, a) => a[1].channel.tier = "full", x => x.scope.country = "GB");
  stop("pages", (x, j) => j.retry_job_ids.push("missing"));
  stop("quote", (x, j, a, q) => q.job_id = "child");
});

test("a complete, continuous merged read is mandatory", () => {
  stop("pages", x => x.pages.pop(), x => x.pages.shift(), x => x.pages[1].cursor = null,
    x => x.pages[0].response.page.has_more = false, x => x.pages[1].response.page.next_cursor = "more",
    x => x.pages[0].response.page.returned--, x => x.pages[1].response.page.hidden_answers++,
    x => x.pages[1].include_retries = false, x => x.pages[0].job_id = "child", (x, j) => j.hidden_answers = 1,
    x => x.pages[0].response.page.next_cursor = x.pages[1].cursor = "wrong",
    (x, j, a) => a[12].position = 11,
    x => { x.pages[1].response.page.returned--; x.pages[1].response.data.items.pop(); });
  assert.equal(run(x => { for (const p of x.pages) delete p.response.page.hidden_answers; }).action, "review");
});

test("do not match by prompt, request order or equal totals", () => {
  stop("cell", (x, j, a) => a[0].sample.of++, (x, j, a) => a[0].sample.index = 2,
    (x, j, a) => a[0].prompt_index = 2, (x, j, a) => a[1].engine = "alien");
  stop("targets", x => x.targets.at(-1).sample.index++, x => x.targets[0].prompt_index++,
    x => x.targets[1].position = 500);
  stop("range", x => x.targets.shift(), x => x.targets[0].project = "other",
    (x, j, a, q) => q.rows[0].prompt_index++, (x, j, a, q) => q.rows[0].sample.of++,
    (x, j, a, q) => q.rows[0].engine = "beta", (x, j, a, q) => q.rows[1] = q.rows[0],
    (x, j, a, q) => q.unavailable_rows.pop(), (x, j, a, q) => q.unavailable_rows.push(q.rows[1]));
  assert.equal(run((x, j, a, q) => { x.targets.reverse(); q.rows.reverse(); }).action, "review");
});

test("distinct quotes a millisecond apart count once toward the cap, changed rows stop", () => {
  const again = x => {
    const second = structuredClone(x.quotes[0]);
    second.data.item.quote_id = "offer-b";
    second.data.item.expires_at = "2025-01-15T10:15:00.001Z";
    x.quotes.push(second);
    return second.data.item;
  };
  const r = run(again);
  assert.deepEqual([r.quotes, r.max_usd, r.retry_jobs], [2, "0.04405", 1]);
  stop("range", x => again(x).rows[0].position = 2, x => {
    const q = again(x);
    for (const row of [...q.engines, ...q.rows]) {
      if (row.engine === "alpha") row.price = "0.006251";
      if (row.engine === "beta") row.price = "0.006249";
    }
  });
});

test("validate every amount, count, currency, excluded engine, budget and expiry", () => {
  stop("amount", (x, j, a, q) => q.rows[0].price = "0.006251", (x, j, a, q) => q.engines[0].answers++,
    (x, j, a, q) => q.max_charge = "0.044049", (x, j, a, q) => q.max_charge = 0.04405,
    x => x.budget_usd = "5e-2", x => delete x.budget_usd, x => x.budget_usd = "0.0500000");
  stop("quote", (x, j, a, q) => q.currency = "EUR", (x, j, a, q) => q.answers++,
    (x, j, a, q) => q.unavailable_rows[0].price = "0", (x, j, a, q) => q.unavailable_engines.push("alpha"),
    x => x.quotes[0].code = "error", x => x.quotes[0] = x.quotes[0].data.item);
  stop("expiry", (x, j, a, q) => q.expires_at = clock, (x, j, a, q) => q.expires_at = "2025-01-15T10:17:00.001Z",
    (x, j, a, q) => q.expires_at = "bad");
  stop("budget", x => x.budget_usd = "0.044049");
  assert.equal(run(x => x.budget_usd = "0.044050").action, "review");
});

test("no quote, unknown, pending, canceled, lost receipt and already used quote", () => {
  stop("receipt", x => delete x.receipt, x => { x.receipt = "unknown"; delete x.pages; },
    (x, j, a, q) => q.quote_id = "child");
  stop("unknown", (x, j, a) => a[0].status = "missing", (x, j, a) => a[0].failure_reason = null,
    (x, j, a) => a[0].failure_reason = "other", (x, j) => j.counts.failed++);
  stop("wait", (x, j) => j.status = "running", (x, j, a) => a[2].status = "pending");
  stop("range", (x, j, a) => a[0].failure_reason = "canceled");
  const r = run((x, j, a) => { delete x.quotes; a[0].failure_reason = "canceled"; });
  assert.equal(r.action, "missing");
  assert.deepEqual(r.canceled, [0]);
  assert.equal(r.failed.length, 8);
  const empty = run((x, j, a, q) => {
    for (const p of x.pages) for (const row of p.response.data.items)
      if (row.status === "failed") row.failure_reason = "canceled";
    Object.assign(q, { answers: 0, rows: [], unavailable_rows: [], unavailable_engines: [],
      engines: [], max_charge: "0", quote_id: null, expires_at: null });
  });
  assert.equal(empty.action, "none");
});

test("CLI uses real time for files and never echoes private input, paths or parser errors", t => {
  const dir = mkdtempSync(join(tmpdir(), "offline-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "PRIVATE.json");
  function cli(...args) {
    const p = spawnSync(process.execPath, ["reconcile.mjs", ...args], {
      cwd: import.meta.dirname, encoding: "utf8", env: {},
    });
    assert.equal(p.stderr, "");
    assert.doesNotMatch(p.stdout, /PRIVATE|https?:|Bearer|old-0|offer-a|shared|child|blue/);
    return p;
  }
  assert.match(cli().stdout, /EXERCISE/);
  assert.match(cli("--zh").stdout, /合成练习/);
  assert.equal(cli(path).status, 2);
  writeFileSync(path, "{PRIVATE");
  assert.equal(JSON.parse(cli(path, "--json").stdout).action, "input");
  const input = example();
  input.clock = clock;
  input.job.data.item.first_prompt = "PRIVATE";
  Object.assign(input.pages[0].response.data.items[0], { prompt: "PRIVATE", text: "PRIVATE",
    evidence: { share_url: "https://example.invalid/PRIVATE" }, meta: "Bearer PRIVATE" });
  writeFileSync(path, JSON.stringify(input));
  assert.equal(JSON.parse(cli(path, "--json").stdout).action, "expiry");
  input.quotes[0].data.item.expires_at = new Date(Date.now() + 600000).toISOString();
  writeFileSync(path, JSON.stringify(input));
  assert.equal(cli(path, "--zh").status, 0);
  assert.equal(JSON.parse(cli(path, "--json").stdout).action, "review");
});
