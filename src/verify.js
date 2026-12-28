// Checking someone else's report: ask the same questions again, several times, and see how often each claim is true.
import { brandMatcher, domainMatcher } from "ai-visibility-stats";
import { answered, measure, mentioned, recommended, sourceState, uniqueAnswers } from "./evidence.js";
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
  const unique = uniqueAnswers(answers), namedIn = (each) => mentioned(each, named);
  const truth = {
    mentioned: namedIn, recommended,
    cited: (each) => {
      const state = sourceState(each, own);
      return state === "cited" ? true : state === "found" ? false : null;
    },
  };
  const checks = new Map();
  const rows = claims.map((claim) => {
    const list = unique.filter((each) => each.prompt === claim.prompt && each.engine === claim.engine);
    const test = truth[claim.claim], good = list.filter(answered), known = good.filter((each) => test(each) !== null);
    const yes = known.filter(test), no = known.find((each) => !test(each));
    const value = known.length > 0 ? yes.length / known.length : null;
    for (const row of list) checks.set(row, test);
    return { ...claim, count: yes.length, of: known.length, received: good.length, records: list.length, value,
      verdict: good.length && !known.length ? (claim.claim === "cited" ? "unverified" : "unknown") :
        new Set(known.map((each) => each.text.trim())).size < FEW ? "few" : value >= HOLDS ? "holds" : value > 0 ? "varies" : "never",
      example: yes[0] ? quote(yes[0].text, named) ?? yes[0].text : null, missed: no?.text ?? null,
      evidence: list.map((row) => ({ id: row.id, status: row.status, result: answered(row) ? test(row) : null,
        ...(claim.claim === "cited" ? { source: sourceState(row, own) } : {}) })) };
  });
  // Different claims about the same answer are separate checks, never additional answers.
  const mixed = new Set(claims.map((row) => row.claim)).size > 1;
  const total = measure(mixed ? [] : [...checks.keys()], (row) => checks.get(row)(row));
  return { rows, mixed, records: checks.size, received: [...checks.keys()].filter(answered).length, ...total,
    tally: Object.fromEntries(["holds", "varies", "never", "few", "unknown", "unverified"].map((each) => [each, rows.filter((row) => row.verdict === each).length])) };
}

const TEXT = {
  en: {
    title: (brand) => `Checked again: ${brand} in AI answers`, asked: (r) => `${r.rows.length} claims · ${r.records} records · ${r.received} answers with text`, claim: "Claim", platform: "AI", seen: "True in", result: "Result", question: "Question",
    lead: (r) => `True in ${r.count} of ${r.of} assessable answers (${percent(r.value)}${r.enough ? `, 95% interval ${percent(r.low)}–${percent(r.high)}` : ""}).`,
    claims: { mentioned: "names the brand", recommended: "recommends the brand", cited: "uses the brand's website" },
    verdict: { holds: "Holds up", varies: "Comes and goes", never: "Not seen", few: "Too few distinct answers", unknown: "Recommendation unknown", unverified: "Cannot verify citation use from these sources" },
    tally: (t) => `${t.holds} hold up, ${t.varies} come and go, ${t.never} were not seen${t.few ? `, ${t.few} had too few distinct answers` : ""}${t.unverified + t.unknown ? `, ${t.unverified + t.unknown} could not be verified` : ""}.`,
    note: "“Holds up” means true in at least 80% of assessable answers (minimum 3 distinct texts). Citation checks use matching pages with explicit flags only. “Comes and goes” means a screenshot of it can be real and still not be what most people see. “Not seen” means none of the new answers showed it: AI answers change, so ask for the date, the full answer and the share link of the original.",
  },
  zh: {
    title: (brand) => `重新核对：AI 怎么说${brand}`, asked: (r) => `${r.rows.length} 条说法 · ${r.records} 条记录 · ${r.received} 条有效回答`, claim: "说法", platform: "AI", seen: "属实", result: "结论", question: "问题",
    lead: (r) => `能判断的 ${r.of} 答中，${r.count} 答属实（${percent(r.value)}${r.enough ? `，95% 区间 ${percent(r.low)}–${percent(r.high)}` : ""}）。`,
    claims: { mentioned: "提到品牌", recommended: "推荐品牌", cited: "用了品牌的网站" },
    verdict: { holds: "站得住", varies: "时有时无", never: "没看到", few: "不同正文太少", unknown: "推荐判断未知", unverified: "来源未明确标出用途，无法核对引用" },
    tally: (t) => `${t.holds} 条站得住，${t.varies} 条时有时无，${t.never} 条没看到${t.few ? `，${t.few} 条不同正文太少` : ""}${t.unverified + t.unknown ? `，${t.unverified + t.unknown} 条无法核对` : ""}。`,
    note: "「站得住」指至少 3 条不同正文可判断，其中至少 80% 属实。引用只核对已列出且状态明确的自有网页。「时有时无」指截图可能是真的，但大多数人未必看得到。「没看到」指这次一条都没出现：AI 的回答会变，可以找对方要当时的日期、完整回答和分享链接。",
  },
};
const MARK = { holds: "up", varies: "", never: "down", few: "soft", unknown: "soft", unverified: "soft" };

const fraction = (row, lang) => row.of || !row.received ? `${row.count}/${row.of}` :
  lang === "zh" ? `收到 ${row.received} 答，均未知` : `${row.received} received, none assessable`;

export function verifyMarkdown(result, { brand, samples, lang }) {
  const t = TEXT[lang], cell = (text) => String(text).replaceAll("|", "\\|");
  return `# ${t.title(brand)}\n\n${t.asked(result, samples)}\n\n${result.of > 0 ? `**${t.lead(result)}** ` : ""}${t.tally(result.tally)}\n\n| ${[t.question, t.platform, t.claim, t.seen, t.result].join(" | ")} |\n|---|---|---|---|---|\n${result.rows.map((each) => `| ${[each.prompt, nameOf(each.engine, lang), t.claims[each.claim], fraction(each, lang), t.verdict[each.verdict]].map(cell).join(" | ")} |`).join("\n")}\n\n${t.note}\n`;
}

export function verifyHtml(result, { brand, samples, lang, at }) {
  const t = TEXT[lang];
  const rows = result.rows.map((each) => `<tr><th scope="row">${esc(each.prompt)}${each.example ? `<blockquote>${esc(each.example)}</blockquote>` : ""}</th><td>${esc(nameOf(each.engine, lang))}</td><td>${esc(t.claims[each.claim])}</td><td><span class="num">${fraction(each, lang)}</span></td><td><span class="${MARK[each.verdict]}"><b class="sign">${esc(t.verdict[each.verdict])}</b></span></td></tr>`).join("");
  return shell({ lang, title: t.title(brand), body: `<h1>${esc(t.title(brand))}</h1><p class="soft">${esc(at.slice(0, 10))} · ${esc(t.asked(result, samples))}</p><p style="font-size:18px;margin-top:22px">${result.of > 0 ? esc(t.lead(result)) : ""}</p><p>${esc(t.tally(result.tally))}</p><div class="card" style="margin-top:20px"><div class="scroll"><table><thead><tr>${[t.question, t.platform, t.claim, t.seen, t.result].map((each) => `<th scope="col">${esc(each)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div></div><p class="soft small" style="margin-top:16px">${esc(t.note)}</p>` });
}
