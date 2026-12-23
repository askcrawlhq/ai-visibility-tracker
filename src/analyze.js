// From saved answers to numbers. Rates and 95% intervals come from ai-visibility-stats; nothing here calls the network.
import { MIN_PROMPTS, MIN_SAMPLES, brandMatcher, differenceInterval, domainMatcher, hostname, readableText, visibility } from "ai-visibility-stats";

const SHORT = 160;
// Phone share links and sub-sites of one site.
const SAME_SITE = { "iesdouyin.com": "douyin.com", "youtu.be": "youtube.com", "xhslink.com": "xiaohongshu.com", "b23.tv": "bilibili.com", "union-click.jd.com": "jd.com", "s.click.taobao.com": "taobao.com" };
// Buy links shown next to an answer. They count for the site, but there is no page to be covered on.
const BUY_LINK = /^https?:\/\/(union-click\.jd\.com|s\.click\.taobao\.com|[^/]*amazon\.[a-z.]+\/sspa|[^/]*doubleclick\.net)\b/i;
export const siteOf = (url) => {
  const host = hostname(url)?.replace(/^(www|m|wap|mobile|amp)\./, "") ?? null;
  return host && (SAME_SITE[host] ?? host);
};
/** One page, whatever tracking tags were on the link. */
export function pageOf(url) {
  try {
    const link = new URL(url), video = /(^|\.)youtube\.com$/.test(link.hostname) && link.searchParams.get("v");
    if (video) return `https://www.youtube.com/watch?v=${video}`;
    if (!/^#[!/]|=/.test(link.hash)) link.hash = ""; // "#!id=1" names the page on some sites; "#section" does not.
    for (const name of [...link.searchParams.keys()]) if (/^(utm_|fbclid|gclid|msclkid|srsltid|ref$|spm$|from$)/i.test(name)) link.searchParams.delete(name);
    return link.href.replace(/\/$/, "");
  } catch {
    return url;
  }
}
const answered = (each) => each.status === "answered" && each.text;
// Conditions are the same within a run, so rows are per platform only.
const plain = (each, engine = each.engine) => ({ prompt: each.prompt, engine, status: each.status, text: each.text, citations: each.sources });
// Shown as a plain share of answers, so anyone can check it by hand.
const rate = (each) => each && { count: each.count, of: each.sample_size, value: each.sample_size > 0 ? each.count / each.sample_size : null, low: each.low, high: each.high, enough: each.enough };

/** Rate per question on both sides, for the platforms and questions both runs asked. */
function change(now, before, matcher) {
  if (!before) return null;
  const pair = (each) => JSON.stringify([each.engine, each.prompt]);
  const usable = (list) => list.filter(answered), there = new Set(usable(before).map(pair)), here = new Set(usable(now).map(pair));
  const both = (list) => usable(list).filter((each) => there.has(pair(each)) && here.has(pair(each)));
  const [a, b] = [both(before), both(now)];
  const per = (list) => {
    const map = new Map();
    for (const each of list) { const row = map.get(each.prompt) ?? { hit: 0, n: 0 }; row.n += 1; row.hit += matcher(each.text) ? 1 : 0; map.set(each.prompt, row); }
    return map;
  };
  const [old, fresh] = [per(a), per(b)], prompts = [...old.keys()].filter((each) => fresh.has(each));
  const total = (list) => ({ count: list.filter((each) => matcher(each.text)).length, of: list.length });
  const result = { before: total(a), now: total(b), low: null, high: null, verdict: "not_enough" };
  if (prompts.length < MIN_PROMPTS || a.length < MIN_SAMPLES || b.length < MIN_SAMPLES) return result;
  const side = (map) => prompts.map((each) => ({ rate: map.get(each).hit / map.get(each).n, n: map.get(each).n }));
  const { low, high } = differenceInterval(side(old), side(fresh));
  return { ...result, low, high, verdict: low > 0 ? "up" : high < 0 ? "down" : "same" };
}

/** The sentence around the first place a brand is named, for reading, not for scoring. */
export function quote(text, matcher) {
  const lines = readableText(text).split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9"“])|(?<=[。！？])/).map((each) => each.replace(/^[\s#>*|\-•]+|[\s|*]+$/g, "").replace(/\s*\|\s*/g, " · ").replace(/\*\*/g, "").trim()).filter(Boolean);
  const long = (each) => each.length > (/[\u3400-\u9fff]/.test(each) ? 18 : 45); // A sentence says more than a heading.
  const found = lines.find((each) => long(each) && matcher(each)) ?? lines.find((each) => matcher(each));
  return found ? (found.length > SHORT ? `${found.slice(0, SHORT).trimEnd()}…` : found) : null;
}

export function analyze({ run, answers }, earlier = []) {
  const all = [run.brand, ...run.competitors], [mine, ...theirs] = all.map((each) => brandMatcher(each));
  const own = domainMatcher(run.brand.domains), rivalSites = run.competitors.map((each) => ({ brand: each.brand, has: domainMatcher(each.domains) }));
  const isOwn = (url) => own?.({ url }) === true, rivalOf = (url) => rivalSites.find((each) => each.has?.({ url }) === true)?.brand ?? null;
  const good = answers.filter(answered), hits = new Set(good.filter((each) => mine(each.text)).map((each) => each.id));
  const target = { ...run.brand }, options = { competitors: run.competitors };

  const summary = (list) => visibility(list, target, options).rows;
  const line = (row) => ({ mention: rate(row.mention_rate), brands: (row.brands ?? []).map((each) => ({ brand: each.brand, mention: rate(each.mention_rate), first: rate(each.first_share) })) });
  const [whole] = summary(answers.map((each) => plain(each, "all")));
  const rows = new Map(summary(answers.map((each) => plain(each))).map((row) => [row.engine, row]));
  const engines = run.engines.filter((id) => rows.has(id)).map((id) => ({ id, failed: answers.filter((each) => each.engine === id && each.status === "failed").length, asked: answers.filter((each) => each.engine === id).length, ...line(rows.get(id)) }));

  // Recommended or only mentioned was judged when the answers were collected.
  const judged = good.filter((each) => each.judgment !== undefined);
  const recommended = judged.length === 0 ? null : { count: judged.filter((each) => each.judgment?.recommendation === "recommended").length, against: judged.filter((each) => each.judgment?.recommendation === "not_recommended").length, of: judged.length };

  const prompts = run.prompts.map((prompt) => {
    const list = good.filter((each) => each.prompt === prompt), hit = list.filter((each) => hits.has(each.id));
    const rivals = run.competitors.map((each, i) => ({ brand: each.brand, count: list.filter((one) => theirs[i](one.text)).length })).filter((each) => each.count > 0).sort((a, b) => b.count - a.count);
    const example = list.find((each) => !hits.has(each.id) && theirs.some((has) => has(each.text)));
    const who = example && theirs.findIndex((has) => has(example.text));
    return { prompt, count: hit.length, of: list.length, engines_missing: run.engines.filter((id) => list.some((each) => each.engine === id) && !hit.some((each) => each.engine === id)), rivals, example: example ? { engine: example.engine, brand: run.competitors[who].brand, text: quote(example.text, theirs[who]) } : null };
  }).filter((each) => each.of > 0).sort((a, b) => a.count / a.of - b.count / b.of);

  // Pages behind the answers that leave the brand out. "used" is true only where the platform shows it.
  const pages = new Map(), sites = new Map(), mineUsed = new Map();
  let withSources = 0, ownUsed = 0;
  for (const each of good) {
    if (each.sources?.length) withSources += 1;
    if (each.sources?.some((source) => source.cited !== false && isOwn(source.url))) ownUsed += 1;
    const seenPages = new Set(), seenSites = new Set();
    for (const source of [...(each.sources ?? [])].sort((a, b) => Number(b.cited === true) - Number(a.cited === true))) {
      const key = pageOf(source.url), site = siteOf(source.url);
      if (!site || seenPages.has(key)) continue;
      seenPages.add(key);
      if (source.cited === false) continue; // Found while searching and not used.
      if (!seenSites.has(site)) {
        seenSites.add(site);
        const row = sites.get(site) ?? { site, answers: 0, without: 0, engines: new Set(), own: isOwn(source.url), rival: rivalOf(source.url) };
        row.answers += 1; row.without += hits.has(each.id) ? 0 : 1; row.engines.add(each.engine); sites.set(site, row);
      }
      const into = isOwn(source.url) ? mineUsed : hits.has(each.id) ? null : pages;
      if (!into || BUY_LINK.test(source.url)) continue;
      const row = into.get(key) ?? { url: key, title: source.title, site, answers: 0, used: 0, prompts: new Set(), engines: new Set(), rival: rivalOf(source.url) };
      row.answers += 1; row.used += source.cited === true ? 1 : 0; row.title ??= source.title; row.prompts.add(each.prompt); row.engines.add(each.engine); into.set(key, row);
    }
  }
  const flat = (map) => [...map.values()].map((each) => ({ ...each, ...(each.prompts ? { prompts: [...each.prompts] } : {}), engines: [...each.engines] }));
  const byReach = (a, b) => (b.answers - a.answers) || (b.prompts.length - a.prompts.length) || (a.url < b.url ? -1 : 1);
  const known = [...all].map((each) => brandMatcher(each));
  const before = earlier.at(-1) ?? null;
  const history = [...earlier, { run, answers }].map((each) => {
    const list = each.answers.filter(answered);
    const [row] = list.length === 0 ? [] : visibility(list.map((one) => plain(one, "all")), target).rows;
    return { id: each.run.id, at: each.run.at, mention: row ? rate(row.mention_rate) : null };
  }).filter((each) => each.mention?.value !== null && each.mention);

  return {
    id: run.id, at: run.at, brand: run.brand.brand, asked: answers.length, answered: good.length, failed: answers.filter((each) => each.status === "failed").length, pending: answers.filter((each) => each.status === "pending").length,
    questions: run.prompts.length, samples: run.samples, charged_usd: run.charged_usd, imported_from: run.imported_from ?? null, notes: run.notes ?? [],
    overall: line(whole), recommended, change: change(answers, before?.answers, mine) && { since: before.run.id, ...change(answers, before.answers, mine) },
    engines, prompts, pages: flat(pages).sort(byReach), own_pages: flat(mineUsed).sort(byReach), sites: flat(sites).sort((a, b) => b.answers - a.answers || (a.site < b.site ? -1 : 1)), with_sources: withSources, own_used: own ? { count: ownUsed, of: withSources } : null,
    also_recommended: (run.recommended ?? []).filter((each) => each.count > 1 && !known.some((has) => has(each.name))).slice(0, 8), history,
  };
}
