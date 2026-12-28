import { MAX_MISSING_SHARE, MAX_UNKNOWN_SHARE, MIN_PROMPTS, MIN_SAMPLES, rateInterval } from "ai-visibility-stats";
import { UserError } from "./config.js";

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
export const answered = (row) => row.status === "answered" && !!row.text?.trim();

// Object property order is immaterial when re-importing JSON.
export const stable = (value) => JSON.stringify(value, (_, x) =>
  x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((key) => [key, x[key]])) : x);

export function uniqueAnswers(rows) {
  const seen = new Map();
  for (const row of rows) {
    const key = row.id ? stable([row.job_id, row.id]) : stable(row);
    if (seen.has(key) && stable(seen.get(key)) !== stable(row)) throw new UserError("Different rows share an answer ID. Check the batch and account.");
    seen.set(key, row);
  }
  if (new Set(rows.map((row) => row.account ?? null)).size > 1) throw new UserError("Use one account per batch.");
  return [...seen.values()];
}

// Keep all raw cards. Only explicit, consistent evidence counts as a citation.
export function pagesOf(row) {
  return [...Map.groupBy(row.sources ?? [], (card) => pageOf(card.url))].map(([url, cards]) => {
    const yes = cards.some((c) => c.cited === true), no = cards.some((c) => c.cited === false);
    const state = yes && no ? "conflict" : yes ? "cited" : no ? "found" : "unknown";
    return { url, state, title: cards.find((c) => c.title)?.title ?? null, article: cards.find((c) => c.article_id)?.article_id ?? null };
  });
}

export function sourceState(row, matches) {
  if (!answered(row)) return row.status;
  if (row.sources == null) return "unknown";
  if (!row.sources.length) return "empty";
  const states = pagesOf(row).filter(matches).map((page) => page.state);
  return ["cited", "conflict", "unknown", "found"].find((state) => states.includes(state)) ?? "absent";
}

export function adoption(rows, matches) {
  const counts = { cited: 0, found: 0, unknown: 0, conflict: 0, empty: 0, absent: 0 };
  for (const row of rows) counts[sourceState(row, matches)]++;
  const { cited, found, unknown, conflict } = counts;
  return { ...counts, count: cited, of: cited + found, bounds: [[cited, rows.length], [cited + unknown + conflict, rows.length]] };
}

// A label is a reviewer's decision about this brand. Word order is never a vote.
const labels = new Map(Object.entries({
  首选: "first", 无条件首选: "first", 有条件推荐: "conditional", 有条件优先: "conditional", 并列: "tied", 并列推荐: "tied",
  并列首选: "tied", 首推: "first", 推荐: "recommended", 仅提及: "mentioned", 重名: "namesake", 劝退: "not_recommended",
  明确排除: "not_recommended", 仅列候选: "mentioned", 未提及: "absent", 同名: "namesake",
}));
export function label(row) {
  const raw = typeof row.judgment === "string" ? row.judgment : row.judgment?.recommendation;
  return labels.get(raw) ?? raw ?? (row.mentioned === false ? "absent" : "unjudged");
}
export function recommended(row) {
  const choice = label(row);
  if (["first", "recommended", "conditional", "tied"].includes(choice)) return true;
  if (["mentioned", "not_recommended", "absent", "namesake"].includes(choice)) return false;
  return null;
}
export const mentioned = (row, match) => label(row) !== "namesake" && match(row.text);

// Share of answers and mean of prompt shares differ for uneven samples.
// The cluster interval belongs to the latter. Show it on both only for balanced groups.
export function measure(rows, test, planned = rows.length, covered) {
  const good = rows.filter(answered), known = good.map((row) => ({ row, hit: test(row) })).filter((x) => x.hit != null);
  const count = known.filter((x) => x.hit).length, of = known.length;
  const groups = [...Map.groupBy(known, (x) => x.row.prompt)].sort(([a], [b]) => a.localeCompare(b)).map(([, list]) => list);
  const distinct = groups.reduce((n, list) => n + new Set(list.map((x) => x.row.text.trim())).size, 0);
  const rates = groups.map((list) => list.filter((x) => x.hit).length / list.length);
  const enough = distinct >= MIN_SAMPLES && groups.length >= MIN_PROMPTS &&
    planned - (covered ?? good.length) <= MAX_MISSING_SHARE * planned && good.length - of <= MAX_UNKNOWN_SHARE * good.length;
  const interval = enough ? rateInterval(rates) : null;
  const balanced = enough && groups.every((list) => list.length === groups[0].length);
  return {
    count, of, planned, value: of ? count / of : null, unit: "answer", distinct,
    low: balanced ? interval.low : null, high: balanced ? interval.high : null, enough: balanced,
    by_prompt: { unit: "prompt", of: rates.length, value: rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : null,
      low: interval?.low ?? null, high: interval?.high ?? null, enough },
  };
}
