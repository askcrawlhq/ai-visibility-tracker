// Validate saved evidence only. Never interpolate input in errors or reports.
const reasons = new Set(["upstream_failed", "timeout", "invalid_content", "region_mismatch",
  "account_closed", "key_closed", "engine_unavailable", "canceled"]);
const text = v => typeof v === "string" && v.trim().length > 0;
const positive = v => Number.isSafeInteger(v) && v > 0;
const visible = v => v.hidden_answers === undefined || v.hidden_answers === 0;
const positions = rows => rows.map(r => r.position).sort((a, b) => a - b);
class Stop extends Error {}
function check(ok, reason) {
  if (!ok) throw new Stop(reason);
}
function names(list, reason) {
  check(Array.isArray(list) && list.every(text) && new Set(list).size === list.length, reason);
  return new Set(list);
}
function micros(value) {
  check(typeof value === "string" && /^(0|[1-9]\d{0,6})(\.\d{1,6})?$/.test(value), "amount");
  const [whole, part = ""] = value.split(".");
  return Number(whole) * 1_000_000 + Number(part.padEnd(6, "0"));
}
const usd = n => (n / 1_000_000).toFixed(6).replace(/\.?0+$/, "");
const same = (a, b) => a && a.position === b.position && a.engine === b.engine &&
  a.prompt_index === b.prompt_index && a.prompt_id === b.prompt_id &&
  a.sample.index === b.sample?.index && a.sample.of === b.sample.of;

function snapshot({ scope, job, pages }) {
  const root = job?.data?.item;
  check(job?.code === "ok" && root && !("retry_of" in root) && text(scope.customer) &&
    text(scope.project) && text(scope.job_id) && root.id === scope.job_id &&
    (root.end_user == null ? scope.untagged === true : root.end_user === scope.customer) &&
    ["basic", "full"].includes(scope.tier) && [scope.country, scope.region].every(v => v === null || text(v)), "owner");
  check(visible(root) && Array.isArray(pages) && pages.length, "pages");
  check(!["queued", "running"].includes(root.status) && root.counts?.pending === 0, "wait");
  const engines = names(root.engines, "owner");
  const retries = names(root.retry_job_ids === undefined ? [] : root.retry_job_ids, "owner");
  check(!retries.has(root.id) && positive(root.total) && root.total <= 500 &&
    positive(root.samples) && root.samples <= 100 && positive(root.prompt_count) &&
    root.total === engines.size * root.samples * root.prompt_count, "owner");

  const rows = new Map(), ids = new Set(), slots = new Set(), prompts = new Map();
  const counts = { answered: 0, no_answer: 0, refused: 0, failed: 0 };
  let cursor = null;
  for (const [i, request] of pages.entries()) {
    const { response } = request;
    const page = response?.page, items = response?.data?.items;
    const more = i + 1 < pages.length;
    check(request.job_id === root.id && request.include_retries === true && request.cursor === cursor &&
      response?.code === "ok" && page && visible(page) && Array.isArray(items) && items.length > 0 &&
      items.length <= 100 && page.returned === items.length && page.has_more === more &&
      (more ? text(page.next_cursor) : page.next_cursor === null), "pages");
    for (const r of items) {
      const place = r.conditions?.requested;
      check(text(r.id) && !ids.has(r.id) && (r.job_id === root.id || retries.has(r.job_id)) &&
        r.channel?.tier === scope.tier && place?.country === scope.country && place.region === scope.region, "owner");
      check(Number.isInteger(r.position) && r.position === rows.size && r.position < root.total, "pages");
      check(engines.has(r.engine) && positive(r.prompt_index) && r.prompt_index <= root.prompt_count &&
        (r.prompt_id === null || typeof r.prompt_id === "string") &&
        (!prompts.has(r.prompt_index) || prompts.get(r.prompt_index) === r.prompt_id) &&
        positive(r.sample?.index) && r.sample.index <= root.samples && r.sample.of === root.samples, "cell");
      const slot = JSON.stringify([r.prompt_index, r.engine, r.sample.index]);
      check(!slots.has(slot), "cell");
      slots.add(slot);
      prompts.set(r.prompt_index, r.prompt_id);
      check(r.status !== "pending", "wait");
      check(typeof r.status === "string" && Object.hasOwn(counts, r.status) &&
        (r.status === "failed" ? reasons.has(r.failure_reason) : r.failure_reason === null), "unknown");
      // Each replacement occupied a failed slot on the original job.
      counts[r.job_id === root.id ? r.status : "failed"]++;
      ids.add(r.id);
      rows.set(r.position, r);
    }
    cursor = page.next_cursor;
    if (more) check(cursor === Buffer.from("p" + items.at(-1).position).toString("base64url"), "pages");
  }
  check(rows.size === root.total, "pages");
  check(Object.entries(counts).every(([k, n]) => root.counts[k] === n) &&
    root.status === (counts.failed === 0 ? "completed" : counts.failed === root.total ? "failed" : "partial"), "unknown");
  const all = [...rows.values()];
  // Earlier attempts can be completely superseded. The newest one must still be visible.
  check(!retries.size || all.some(r => r.job_id === root.retry_job_ids.at(-1)), "pages");
  return { root: root.id, rows, all, retries };
}

function matchTargets({ targets, scope }, rows) {
  check(Array.isArray(targets), "targets");
  const seen = new Set();
  let excluded = 0, duplicates = 0;
  for (const t of targets) {
    check(text(t.customer) && text(t.project) && text(t.job_id), "owner");
    if (t.customer !== scope.customer || t.project !== scope.project || t.job_id !== scope.job_id) {
      excluded++;
      continue;
    }
    check(same(rows.get(t.position), t), "targets");
    if (seen.has(t.position)) duplicates++;
    seen.add(t.position);
  }
  check(!targets.length || seen.size, "owner");
  const selected = [...rows.values()].filter(r => seen.has(r.position));
  return { seen, summary: { input: targets.length, excluded, duplicates, unique: seen.size,
    answered: positions(selected.filter(r => r.status === "answered")) } };
}

function offer(response, batch, now) {
  const q = response?.data?.item;
  check(response?.code === "ok" && q?.job_id === batch.root && q.currency === "USD" && Array.isArray(q.rows) &&
    Array.isArray(q.unavailable_rows) && q.answers === q.rows.length && Array.isArray(q.engines), "quote");
  const off = names(q.unavailable_engines, "quote");
  const terms = new Map(), seen = new Set();
  for (const e of q.engines) {
    check(text(e.engine) && !terms.has(e.engine) && !off.has(e.engine) &&
      e.available === true && positive(e.answers), "quote");
    const price = micros(e.price);
    check(price > 0, "amount");
    terms.set(e.engine, { price, left: e.answers });
  }
  let total = 0;
  for (const [priced, list] of [[true, q.rows], [false, q.unavailable_rows]]) {
    for (const r of list) {
      const current = batch.rows.get(r.position);
      check(same(current, r) && current.id === r.answer_id && batch.failed.has(r.position) &&
        !seen.has(r.position), "range");
      seen.add(r.position);
      if (priced) {
        const term = terms.get(r.engine);
        check(term && --term.left >= 0 && micros(r.price) === term.price, "amount");
        total += term.price;
      } else check(off.has(r.engine) && !("price" in r), "quote");
    }
  }
  check(seen.size === batch.failed.size && new Set(q.unavailable_rows.map(r => r.engine)).size === off.size, "range");
  check([...terms.values()].every(t => !t.left) && total === micros(q.max_charge), "amount");
  if (!q.answers) {
    check(q.quote_id === null && q.expires_at === null && !off.size, "quote");
    return null;
  }
  check(text(q.quote_id) && q.quote_id !== batch.root, "quote");
  check(!batch.retries.has(q.quote_id), "receipt");
  const end = Date.parse(q.expires_at);
  check(Number.isFinite(end) && new Date(end).toISOString() === q.expires_at && end > now && end - now <= 900_000, "expiry");
  const comparison = batch.all.filter(r => terms.has(r.engine));
  return { quoted: positions(q.rows), unavailable: positions(q.unavailable_rows),
    max_usd: usd(total), comparison_rows: comparison.length,
    comparison_usd: usd(comparison.reduce((sum, r) => sum + terms.get(r.engine).price, 0)),
    row_micros: q.rows.slice().sort((a, b) => a.position - b.position).map(r => micros(r.price)) };
}

export function audit(input, now = Date.now()) {
  const report = { balance: null, settled: null, delivered: null };
  try {
    check(input && typeof input === "object" && !Array.isArray(input), "input");
    check(input.receipt === "clear", "receipt");
    const batch = snapshot(input);
    const { seen, summary } = matchTargets(input, batch.rows);
    const failed = batch.all.filter(r => r.status === "failed" && r.failure_reason !== "canceled");
    batch.failed = new Set(positions(failed));
    Object.assign(report, { targets: summary, retry_jobs: batch.retries.size,
      refused: positions(batch.all.filter(r => r.status === "refused")),
      no_answer: positions(batch.all.filter(r => r.status === "no_answer")),
      canceled: positions(batch.all.filter(r => r.failure_reason === "canceled")),
      failed: positions(failed) });
    check(failed.every(r => seen.has(r.position)), "range");
    const quotes = input.quotes === undefined ? [] : input.quotes;
    check(Array.isArray(quotes), "quote");
    check(quotes.length || !failed.length, "missing");
    const offers = quotes.map(q => offer(q, batch, now));
    if (!failed.length) return { ...report, action: "none" };
    const first = offers[0];
    check(offers.every(o => JSON.stringify(o) === JSON.stringify(first)), "range");
    check(micros(first.max_usd) <= micros(input.budget_usd), "budget");
    return { ...report, ...first, quotes: quotes.length, action: "review" };
  } catch (error) {
    return { ...report, action: error instanceof Stop ? error.message : "input" };
  }
}
