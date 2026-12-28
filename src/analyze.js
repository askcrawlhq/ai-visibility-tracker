// From saved answers to numbers. Rates and 95% intervals come from ai-visibility-stats; nothing here calls the network.
import { MAX_MISSING_SHARE, bodyText, brandMatcher, brandsFinder, differenceInterval, domainMatcher, hostname, readableText } from "ai-visibility-stats";
import { adoption, answered, label, measure, mentioned, pagesOf, recommended, stable, uniqueAnswers } from "./evidence.js";
import { UserError } from "./config.js";

const SHORT = 160;
// Phone share links and sub-sites of one site.
const SAME_SITE = { "iesdouyin.com": "douyin.com", "youtu.be": "youtube.com", "xhslink.com": "xiaohongshu.com", "b23.tv": "bilibili.com", "union-click.jd.com": "jd.com", "s.click.taobao.com": "taobao.com" };
// Buy links shown next to an answer. They count for the site, but there is no page to be covered on.
const BUY_LINK = /^https?:\/\/(union-click\.jd\.com|s\.click\.taobao\.com|[^/]*amazon\.[a-z.]+\/sspa|[^/]*doubleclick\.net)\b/i;
export const siteOf = (url) => {
  const host = hostname(url)?.replace(/^(www|m|wap|mobile|amp)\./, "") ?? null;
  return host && (SAME_SITE[host] ?? host);
};
export { pageOf } from "./evidence.js";
// Match the requested granularity. Never replace an unknown observed exit with the request.
const clean = (s) => s?.trim().toLowerCase();
const place = (s) => clean(s)?.replace(/(?:壮族|回族|维吾尔)?自治区$|省$|市$/, "");
function location(row, run) {
  const c = row.conditions;
  const country = clean(c?.requested?.country ?? row.country ?? run.country);
  const region = place(c?.requested?.region ?? row.region ?? run.region);
  const actual = c?.actual;
  if (c && (!c.requested || !actual)) return null;
  if (country && country !== "default" && actual?.country && country !== clean(actual.country)) return null;
  if (region && region !== "default" && actual?.region &&
      !actual.region.split(/[-/·]/).some((part) => place(part) === region)) return null;
  const requested = (country && country !== "default") || (region && region !== "default");
  if (!requested && !c && !country && !region && row.tier !== "model") return null;
  // No location filter: a change of observed exit is a mismatch, even within one province.
  return { key: [country, region, requested ? null : actual],
    unconfirmed: requested ? !!((country && !actual?.country) || (region && !actual?.region)) : !actual?.region };
}

function slot(row, run) {
  const c = row.conditions, tier = row.channel?.tier ?? row.tier, mode = row.mode ?? c?.surface;
  const samples = row.samples ?? run.samples, where = location(row, run);
  if (!where || !answered(row) || row.retry_of || !Number.isInteger(row.sample) || row.sample < 1 ||
      !Number.isInteger(samples) || row.sample > samples || !tier || !mode) return null;
  return stable([row.engine, row.prompt, row.prompt_id, row.sample, samples, mode, tier, row.thinking, where.key,
    row.country, row.region, c?.thinking, c?.surface, c?.interface, c?.login, row.channel?.id, row.channel?.fallback]);
}

// A hosted run has a rectangular plan. An export may assign different questions to each platform.
function positions({ run, answers }) {
  const inferred = !!run.imported_from && !run.plan;
  const plan = new Map();
  const add = (prompt, engine, samples) => {
    const key = stable([prompt, engine]);
    if (!plan.has(key) || plan.get(key).samples < samples) plan.set(key, { prompt, engine, samples });
  };
  if (run.plan) {
    for (const { prompt, engine, samples } of run.plan) add(prompt, engine, samples);
  } else if (!inferred) {
    for (const prompt of run.prompts) for (const engine of run.engines) add(prompt, engine, run.samples);
  } else {
    for (const rows of Map.groupBy(answers, (row) => stable([row.prompt, row.engine])).values()) {
      const { prompt, engine } = rows[0];
      const numbered = rows.some((row) => row.samples || row.sample);
      const samples = numbered ? Math.max(...rows.map((row) => Math.max(row.samples ?? 0, row.sample ?? 0))) :
        rows.filter((row) => !row.retry_of).length;
      add(prompt, engine, Math.max(1, samples));
    }
  }
  const slots = new Map();
  for (const row of answers) {
    const key = slot(row, run);
    if (key) slots.set(key, slots.has(key) ? null : row);
  }
  for (const [key, row] of slots) if (!row) slots.delete(key);
  return { run, slots, plan, inferred };
}

// Missing entire questions or platforms leave no row. Include evidence from the other period.
function coverage(period, others) {
  const plan = new Map(period.plan);
  if (period.inferred) for (const other of others) {
    for (const [key, item] of other.plan)
      if (!plan.has(key) || plan.get(key).samples < item.samples) plan.set(key, item);
  }
  const engines = new Map(), prompts = new Set();
  let total = 0;
  for (const { prompt, engine, samples } of plan.values()) {
    prompts.add(prompt);
    engines.set(engine, (engines.get(engine) ?? 0) + samples);
    total += samples;
  }
  return { total, engines, questions: prompts.size };
}

function change(current, previous, hit, planned) {
  const pairs = [];
  for (const [key, now] of current.slots) {
    const before = previous.slots.get(key);
    if (before) pairs.push({ before, now });
  }
  const before = measure(pairs.map((p) => p.before), hit, coverage(previous, [current]).total);
  const now = measure(pairs.map((p) => p.now), hit, planned);
  const tooManyMissing = [before, now].some((side) => side.planned - pairs.length > MAX_MISSING_SHARE * side.planned);
  const result = { since: previous.run.id, before, now, unit: "prompt", low: null, high: null, verdict: "not_enough",
    pairs: pairs.map((p) => ({ prompt: p.now.prompt, engine: p.now.engine, sample: p.now.sample, before: p.before.id, now: p.now.id,
      location_unconfirmed: location(p.before, previous.run).unconfirmed || location(p.now, current.run).unconfirmed,
      was: hit(p.before), is: hit(p.now) })),
    unmatched: { before: before.planned - pairs.length, now: now.planned - pairs.length } };
  if (!before.by_prompt.enough || !now.by_prompt.enough) return { ...result, reason: tooManyMissing ? "missing" : "distinct" };
  const grouped = [...Map.groupBy(pairs, (p) => p.now.prompt)].sort(([a], [b]) => a.localeCompare(b));
  const side = (key) => grouped.map(([, list]) => ({ rate: list.filter((p) => hit(p[key])).length / list.length, n: list.length }));
  const { low, high } = differenceInterval(side("before"), side("now"));
  return { ...result, low, high, value: now.by_prompt.value - before.by_prompt.value, verdict: low > 0 ? "up" : high < 0 ? "down" : "same" };
}

// All points on a chart describe the same positions. A gap removes a slot across the series.
function trend(current, earlier, hit) {
  const series = [current], keys = new Set(current.slots.keys());
  for (const past of earlier.reverse()) {
    const common = [...keys].filter((key) => past.slots.has(key));
    const next = [...series, past];
    if (!next.every((period) => measure(common.map((key) => period.slots.get(key)), hit, coverage(period, next).total).by_prompt.enough)) continue;
    series.unshift(past);
    for (const key of keys) if (!past.slots.has(key)) keys.delete(key);
  }
  return series.map((period) => ({ id: period.run.id, at: period.run.at,
    mention: measure([...keys].map((key) => period.slots.get(key)), hit, coverage(period, series).total).by_prompt }));
}

export const brandRules = ({ brand, aliases, exclude }) => stable([brand, aliases, exclude]);

/** The sentence around the first place a brand is named, for reading, not for scoring. */
export function quote(text, matcher) {
  const lines = readableText(text).split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9"“])|(?<=[。！？])/).map((each) => each.replace(/^[\s#>*|\-•]+|[\s|*]+$/g, "").replace(/\s*\|\s*/g, " · ").replace(/\*\*/g, "").trim()).filter(Boolean);
  const long = (each) => each.length > (/[\u3400-\u9fff]/.test(each) ? 18 : 45); // A sentence says more than a heading.
  const found = lines.find((each) => long(each) && matcher(each)) ?? lines.find((each) => matcher(each));
  return found ? (found.length > SHORT ? `${found.slice(0, SHORT).trimEnd()}…` : found) : null;
}

export function analyze({ run, answers }, earlier = []) {
  answers = uniqueAnswers(answers);
  if (answers.some((row) => row.account != null && row.account !== run.account)) throw new UserError("Wrong account for this batch.");
  const all = [run.brand, ...run.competitors], [mine, ...theirs] = all.map((each) => brandMatcher(each));
  const own = domainMatcher(run.brand.domains), rivalSites = run.competitors.map((each) => ({ brand: each.brand, has: domainMatcher(each.domains) }));
  const isOwn = (url) => own?.({ url }) === true, rivalOf = (url) => rivalSites.find((each) => each.has?.({ url }) === true)?.brand ?? null;
  const good = answers.filter(answered), hit = (row) => mentioned(row, mine);
  const find = brandsFinder(all), order = new Map(good.map((row) => [row, find(bodyText(row.text)).filter((item) => item.index || hit(row))[0]?.index]));
  const line = (list, planned) => {
    // Multiple records for one position are still records, but cannot fill unrelated gaps.
    const covered = new Set(list.filter((row) => answered(row) && !row.retry_of)
      .map((row) => row.sample ? stable([row.prompt, row.engine, row.sample]) : row)).size;
    const brands = all.map((brand, i) => ({
      brand: brand.brand, mention: measure(list, i ? (row) => theirs[i - 1](row.text) : hit, planned, covered),
      first: measure(list.filter((row) => order.has(row) && order.get(row) != null), (row) => order.get(row) === i),
    }));
    return { mention: brands[0].mention, brands };
  };

  // v1 stored an explicit null for non-matches but did not save the mentioned flag.
  // Recover only for judged, hosted v1 batches with the original brand rules.
  if (run.version === 1 && !run.imported_from && !run.notes?.length && good.some((row) => row.judgment)) {
    for (let i = 0; i < good.length; i++) {
      const row = good[i];
      if (row.judgment === null && !("mentioned" in row) && !mine(row.text)) good[i] = { ...row, mentioned: false };
    }
  }
  const judged = good.filter((row) => recommended(row) != null);
  const rec = judged.length ? { count: judged.filter(recommended).length, against: judged.filter((row) => label(row) === "not_recommended").length, of: good.length } : null;
  const labels = Object.fromEntries(["conditional", "first", "tied", "mentioned", "namesake", "absent", "unclear", "unjudged"].map((key) => [key, good.filter((row) => label(row) === key).length]));

  const prompts = run.prompts.map((prompt) => {
    const list = good.filter((each) => each.prompt === prompt), hit = list.filter((each) => mentioned(each, mine));
    const rivals = run.competitors.map((each, i) => ({ brand: each.brand, count: list.filter((one) => theirs[i](one.text)).length })).filter((each) => each.count > 0).sort((a, b) => b.count - a.count);
    const example = list.find((each) => !mentioned(each, mine) && theirs.some((has) => has(each.text)));
    const who = example && theirs.findIndex((has) => has(example.text));
    return { prompt, count: hit.length, of: list.length, engines_missing: run.engines.filter((id) => list.some((each) => each.engine === id) && !hit.some((each) => each.engine === id)), rivals, example: example ? { engine: example.engine, brand: run.competitors[who].brand, text: quote(example.text, theirs[who]) } : null };
  }).filter((each) => each.of > 0).sort((a, b) => a.count / a.of - b.count / b.of);

  // Pages behind the answers that leave the brand out. "used" is true only where the platform shows it.
  const pages = new Map(), sites = new Map(), mineUsed = new Map();
  let withSources = 0;
  for (const each of good) {
    if (each.sources?.length) withSources += 1;
    const seenSites = new Set();
    for (const source of pagesOf(each)) {
      const key = source.url, site = siteOf(key);
      if (!site || !["cited", "unknown"].includes(source.state)) continue;
      if (source.state === "cited" && !seenSites.has(site)) {
        seenSites.add(site);
        const row = sites.get(site) ?? { site, answers: 0, without: 0, engines: new Set(), own: isOwn(source.url), rival: rivalOf(source.url) };
        row.answers += 1; row.without += mentioned(each, mine) ? 0 : 1; row.engines.add(each.engine); sites.set(site, row);
      }
      const into = isOwn(source.url) ? mineUsed : mentioned(each, mine) ? null : pages;
      if (!into || (into === mineUsed && source.state !== "cited") || BUY_LINK.test(source.url)) continue;
      const row = into.get(key) ?? { url: key, title: source.title, site, answers: 0, used: 0, unknown: 0, by_engine: Object.create(null), prompts: new Set(), engines: new Set(), rival: rivalOf(source.url) };
      const field = source.state === "cited" ? "used" : "unknown";
      row.by_engine[each.engine] ??= { used: 0, unknown: 0 };
      row.by_engine[each.engine][field]++;
      row.answers++;
      row[field]++;
      row.title ??= source.title; row.prompts.add(each.prompt); row.engines.add(each.engine); into.set(key, row);
    }
  }
  const flat = (map) => [...map.values()].map((each) => ({ ...each, ...(each.prompts ? { prompts: [...each.prompts] } : {}), engines: [...each.engines] }));
  const byReach = (a, b) => (b.answers - a.answers) || (b.prompts.length - a.prompts.length) || (a.url < b.url ? -1 : 1);
  const known = [...all].map((each) => brandMatcher(each));
  const compatible = earlier.filter(({ run: past, answers: rows }) => run.account && run.account === past.account &&
    run.dated !== false && past.dated !== false && run.at.slice(0, 10) > past.at.slice(0, 10) &&
    rows.every((row) => row.account == null || row.account === run.account)).sort((a, b) => a.run.at.localeCompare(b.run.at));
  // A rule change starts a new baseline, even if the new rules match a much older batch.
  const start = compatible.findLastIndex((item) => brandRules(run.brand) !== brandRules(item.run.brand)) + 1;
  const current = positions({ run, answers }), past = compatible.slice(start).map((item) => positions({ run: item.run, answers: uniqueAnswers(item.answers) }));
  const plan = coverage(current, past.slice(-1));
  const comparison = past.length ? change(current, past.at(-1), hit, plan.total) : null;
  const overall = line(answers, plan.total);
  const engines = [...new Set([...run.engines, ...plan.engines.keys()])].map((id) => {
    const list = answers.filter((each) => each.engine === id), planned = plan.engines.get(id) ?? 0;
    return { id, failed: list.filter((row) => row.status === "failed").length, asked: list.length, planned, ...line(list, planned) };
  });
  const history = past.length ? trend(current, past, hit) : [];
  if (overall.mention.value != null && history.length < 2) history[0] = { id: run.id, at: run.at, mention: overall.mention.by_prompt };

  return {
    id: run.id, at: run.at, brand: run.brand.brand, asked: answers.length, answered: good.length, failed: answers.filter((each) => each.status === "failed").length, pending: answers.filter((each) => each.status === "pending").length,
    questions: plan.questions, planned: plan.total, plan_inferred: current.inferred, samples: run.samples, charged_usd: run.charged_usd, imported_from: run.imported_from ?? null, notes: run.notes ?? [],
    overall, recommended: rec, recommendation_known: judged.length, recommendation_unknown: good.length - judged.length, labels, change: comparison, comparison_skipped: earlier.length > 0 && !comparison?.pairs.length,
    refused: answers.filter((row) => row.status === "refused").length, no_answer: answers.filter((row) => row.status === "no_answer").length,
    engines, prompts, pages: flat(pages).sort(byReach), own_pages: flat(mineUsed).sort(byReach), sites: flat(sites).sort((a, b) => b.answers - a.answers || (a.site < b.site ? -1 : 1)), with_sources: withSources, own_used: own ? adoption(good, own) : null,
    also_recommended: (run.recommended ?? []).filter((each) => each.count > 1 && !known.some((has) => has(each.name))).slice(0, 8), history,
  };
}
