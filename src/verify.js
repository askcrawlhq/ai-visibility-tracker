// Checking someone else's report: ask the same questions again, several times, and see how often each claim is true.
import { MIN_PROMPTS, MIN_SAMPLES, brandMatcher, domainMatcher, rateInterval, wilson } from "ai-visibility-stats";
import { UserError } from "./config.js";
import { parseCsv } from "./csv.js";
import { quote } from "./analyze.js";
import { esc, shell } from "./html.js";
import { idOf, nameOf, percent } from "./words.js";

const CLAIMS = { mentioned: "mentioned", named: "mentioned", 提到: "mentioned", 提及: "mentioned", 收录: "mentioned", 出现: "mentioned", "": "mentioned", recommended: "recommended", 推荐: "recommended", cited: "cited", 引用: "cited" };
const FIELDS = { prompt: ["prompt", "question", "问题", "题目", "关键词"], engine: ["engine", "ai", "platform", "平台", "ai平台"], claim: ["claim", "result", "结果", "说法"] };
const HOLDS = 0.8, FEW = 3;

export function readClaims(source, name) {
  const rows = parseCsv(source);
  if (rows.length === 0) throw new UserError(`${name} has no rows. It needs the columns prompt and engine, and claim if you have it`);
  const pick = (row, field) => FIELDS[field].map((each) => row[each]).find((each) => each !== undefined);
  const seen = new Set();
  return rows.flatMap((row, i) => {
    const prompt = pick(row, "prompt"), platform = pick(row, "engine"), said = (pick(row, "claim") ?? "").toLowerCase();
    if (!prompt || !platform) throw new UserError(`${name}, row ${i + 2}: prompt and engine are needed`);
    const engine = idOf(platform);
    if (!engine) throw new UserError(`${name}, row ${i + 2}: "${platform}" is not a platform we know. Use a platform ID such as chatgpt.web: https://www.askcrawl.com/engines/`);
    if (!(said in CLAIMS)) throw new UserError(`${name}, row ${i + 2}: claim has to be mentioned, recommended or cited, not "${said}"`);
    const claim = { prompt, engine, claim: CLAIMS[said] }, key = JSON.stringify(claim);
    return seen.has(key) ? [] : (seen.add(key), [claim]);
  });
}

export function judge(claims, answers, brand) {
  const named = brandMatcher(brand), own = domainMatcher(brand.domains);
  if (claims.some((each) => each.claim === "cited") && !own) throw new UserError('To check "cited", add your website: --domain example.com');
  const truth = {
    mentioned: (each) => named(each.text),
    recommended: (each) => (each.judgment === undefined ? null : each.judgment?.recommendation === "recommended"),
    cited: (each) => (each.sources === null ? null : each.sources.some((source) => source.cited !== false && own({ url: source.url }) === true)),
  };
  const rows = claims.map((claim) => {
    const list = answers.filter((each) => each.prompt === claim.prompt && each.engine === claim.engine && each.status === "answered" && each.text);
    const known = list.map((each) => ({ each, is: truth[claim.claim](each) })).filter((each) => each.is !== null), yes = known.filter((each) => each.is), no = known.find((each) => !each.is);
    const value = known.length > 0 ? yes.length / known.length : null;
    return { ...claim, count: yes.length, of: known.length, value, verdict: known.length < FEW ? "few" : value >= HOLDS ? "holds" : value > 0 ? "varies" : "never", example: yes[0] ? quote(yes[0].each.text, named) : null, missed: no?.each.text ?? null };
  });
  const rated = rows.filter((each) => each.of > 0), count = rated.reduce((sum, each) => sum + each.count, 0), of = rated.reduce((sum, each) => sum + each.of, 0);
  const interval = of === 0 ? null : rated.length >= MIN_PROMPTS && of >= MIN_SAMPLES ? rateInterval(rated.map((each) => each.value)) : wilson(count / of, of);
  return { rows, count, of, value: of > 0 ? count / of : null, low: interval?.low ?? null, high: interval?.high ?? null, tally: Object.fromEntries(["holds", "varies", "never", "few"].map((each) => [each, rows.filter((row) => row.verdict === each).length])) };
}

const TEXT = {
  en: {
    title: (brand) => `Checked again: ${brand} in AI answers`, asked: (r, n) => `${r.rows.length} claims, each asked again ${n} times`, claim: "Claim", platform: "AI", seen: "True in", result: "Result", question: "Question",
    lead: (r) => `The claims were true in ${r.count} of ${r.of} new answers (${percent(r.value)}, 95% interval ${percent(r.low)}–${percent(r.high)}).`,
    claims: { mentioned: "names the brand", recommended: "recommends the brand", cited: "uses the brand's website" },
    verdict: { holds: "Holds up", varies: "Comes and goes", never: "Not seen", few: "Too few answers" },
    tally: (t) => `${t.holds} hold up, ${t.varies} come and go, ${t.never} were not seen${t.few ? `, ${t.few} had too few answers` : ""}.`,
    note: "“Holds up” means true in at least 8 of 10 new answers. “Comes and goes” means a screenshot of it can be real and still not be what most people see. “Not seen” means none of the new answers showed it: AI answers change, so ask for the date, the full answer and the share link of the original.",
  },
  zh: {
    title: (brand) => `重新核对：AI 怎么说${brand}`, asked: (r, n) => `${r.rows.length} 条说法，每条重新问了 ${n} 次`, claim: "说法", platform: "AI", seen: "属实", result: "结论", question: "问题",
    lead: (r) => `重新问的 ${r.of} 条回答里，${r.count} 条和说法一致（${percent(r.value)}，95% 区间 ${percent(r.low)}–${percent(r.high)}）。`,
    claims: { mentioned: "提到品牌", recommended: "推荐品牌", cited: "用了品牌的网站" },
    verdict: { holds: "站得住", varies: "时有时无", never: "没看到", few: "回答太少" },
    tally: (t) => `${t.holds} 条站得住，${t.varies} 条时有时无，${t.never} 条没看到${t.few ? `，${t.few} 条回答太少` : ""}。`,
    note: "「站得住」指重新问 10 次至少 8 次属实。「时有时无」指截图可能是真的，但大多数人未必看得到。「没看到」指这次一条都没出现：AI 的回答会变，可以找对方要当时的日期、完整回答和分享链接。",
  },
};
const MARK = { holds: "up", varies: "", never: "down", few: "soft" };

export function verifyMarkdown(result, { brand, samples, lang }) {
  const t = TEXT[lang], cell = (text) => String(text).replaceAll("|", "\\|");
  return `# ${t.title(brand)}\n\n${t.asked(result, samples)}\n\n${result.of > 0 ? `**${t.lead(result)}** ` : ""}${t.tally(result.tally)}\n\n| ${[t.question, t.platform, t.claim, t.seen, t.result].join(" | ")} |\n|---|---|---|---|---|\n${result.rows.map((each) => `| ${[each.prompt, nameOf(each.engine, lang), t.claims[each.claim], `${each.count}/${each.of}`, t.verdict[each.verdict]].map(cell).join(" | ")} |`).join("\n")}\n\n${t.note}\n`;
}

export function verifyHtml(result, { brand, samples, lang, at }) {
  const t = TEXT[lang];
  const rows = result.rows.map((each) => `<tr><th scope="row">${esc(each.prompt)}${each.example ? `<blockquote>${esc(each.example)}</blockquote>` : ""}</th><td>${esc(nameOf(each.engine, lang))}</td><td>${esc(t.claims[each.claim])}</td><td><span class="num">${each.count}/${each.of}</span></td><td><span class="${MARK[each.verdict]}"><b class="sign">${esc(t.verdict[each.verdict])}</b></span></td></tr>`).join("");
  return shell({ lang, title: t.title(brand), body: `<h1>${esc(t.title(brand))}</h1><p class="soft">${esc(at.slice(0, 10))} · ${esc(t.asked(result, samples))}</p><p style="font-size:18px;margin-top:22px">${result.of > 0 ? esc(t.lead(result)) : ""}</p><p>${esc(t.tally(result.tally))}</p><div class="card" style="margin-top:20px"><div class="scroll"><table><thead><tr>${[t.question, t.platform, t.claim, t.seen, t.result].map((each) => `<th scope="col">${esc(each)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div></div><p class="soft small" style="margin-top:16px">${esc(t.note)}</p>` });
}
