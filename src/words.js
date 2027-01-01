// Every word a reader sees, in both languages. Platform names are shown the way people say them.
const NAMES = {
  "chatgpt.web": ["ChatGPT", "ChatGPT"], "gemini.web": ["Gemini", "Gemini"], "perplexity.web": ["Perplexity", "Perplexity"], "perplexity.api": ["Perplexity API", "Perplexity 接口"],
  "claude.web": ["Claude", "Claude"], "claude.api": ["Claude API", "Claude 接口"], "copilot.web": ["Microsoft Copilot", "微软 Copilot"], "grok.web": ["Grok", "Grok"], "meta_ai.web": ["Meta AI", "Meta AI"],
  "google.ai_overview": ["Google AI Overviews", "谷歌 AI 概览"], "google.ai_mode": ["Google AI Mode", "谷歌 AI 模式"], "bing.copilot_search": ["Bing Copilot Search", "必应 Copilot 搜索"],
  "deepseek.web": ["DeepSeek", "DeepSeek 网页"], "deepseek.app": ["DeepSeek app", "DeepSeek App"], "deepseek.api": ["DeepSeek API", "DeepSeek 接口"],
  "doubao.web": ["Doubao", "豆包网页"], "doubao.web_signed_out": ["Doubao (signed out)", "豆包网页（未登录）"], "doubao.app": ["Doubao app", "豆包 App"],
  "yuanbao.web": ["Yuanbao", "元宝网页"], "yuanbao.app": ["Yuanbao app", "元宝 App"], "qwen.web": ["Qwen", "千问网页"], "qwen.app": ["Qwen app", "千问 App"], "ernie.web_screenshot": ["ERNIE", "文心网页"], "ernie.app": ["ERNIE app", "文心 App"],
  "kimi.web": ["Kimi", "Kimi 网页"], "kimi.app": ["Kimi app", "Kimi App"], "baidu.ai_search": ["Baidu AI Search", "百度 AI 搜索"], "quark.search": ["Quark", "夸克"],
};
export const nameOf = (id, lang) => NAMES[id]?.[lang === "zh" ? 1 : 0] ?? id;
/** What people write in a spreadsheet, to a platform ID. */
export function idOf(text) {
  const plain = text.trim().toLowerCase().replace(/[\s_\-（）()]+/g, "");
  if (/^[a-z0-9_]+\.[a-z0-9_]+$/.test(text.trim())) return text.trim();
  for (const [id, both] of Object.entries(NAMES)) if (both.some((each) => each.toLowerCase().replace(/[\s_\-（）()]+/g, "") === plain)) return id;
  return { 豆包: "doubao.web_signed_out", 千问: "qwen.web", 通义千问: "qwen.web", 通义: "qwen.web", 元宝: "yuanbao.web", 腾讯元宝: "yuanbao.web", 文心: "ernie.web_screenshot", 文心一言: "ernie.web_screenshot", 百度ai: "baidu.ai_search", 百度: "baidu.ai_search", kimi: "kimi.web", copilot: "copilot.web", googleaioverview: "google.ai_overview", aioverviews: "google.ai_overview", aioverview: "google.ai_overview", aimode: "google.ai_mode" }[plain] ?? null;
}
export const percent = (value) => (value === null || value === undefined ? "–" : `${Math.round(value * 100)}%`);
export const range = (each) => each.enough ? `${percent(each.low)}–${percent(each.high)}` : "–";
export const share = (count, of) => (of > 0 ? count / of : null);

export const short = (text, max = 60) => { const plain = text.replace(/\s*#\S+/g, "").trim() || text; return plain.length > max ? `${plain.slice(0, max).trimEnd()}…` : plain; };
// A space between Chinese and Latin letters.
const gap = (text) => text.replace(/([\u4e00-\u9fff])([A-Za-z0-9])/g, "$1 $2").replace(/([A-Za-z0-9])([\u4e00-\u9fff])/g, "$1 $2");
const s = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const points = (value) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(Math.round(value * 100))}`;
export const WORDS = {
  en: {
    title: (brand) => `${brand} in AI answers`,
    asked: (r) => `${r.asked} records, ${r.answered} with text, ${r.planned} ${r.plan_inferred ? "inferred" : "planned"} slots · ${s(r.questions, "question")}, ${s(r.engines.length, "AI")}${r.imported_from ? ", imported" : `, asked ${r.samples === 1 ? "once" : `${r.samples} times`} each`}`,
    planned: "Planned slots", named: "Name you", recommended: "Recommend you", own: "Use a page of yours",
    of: (count, of) => `${count} of ${of} answers`, ofSources: (count, of) => `${count} of ${of} with known use of your listed pages`,
    noDomains: "Add your domains to see this", notJudged: "Not judged in this run", unclear: "No clear recommendation judgment",
    change: { up: "Up since", down: "Down since", same: "No clear change since", not_enough: "Compared with" },
    skipped: "No matching slots across dated periods. Check the account, dates, conditions and sample numbers. At least 80% of planned slots must pair.",
    counts: (r) => `Refusals ${r.refused} · Empty answers ${r.no_answer} · Conditional ${r.labels.conditional} · Tied ${r.labels.tied} · Explicit first choice ${r.labels.first} · Recommendation unknown ${r.recommendation_unknown} (unclear ${r.labels.unclear}, unjudged ${r.labels.unjudged})`,
    sourcesNote: (s) => `Your pages · Cited ${s.count} · Found only ${s.found} · Unknown ${s.unknown} · Check conflicts ${s.conflict} · Empty list ${s.empty} · Other pages only ${s.absent}. Across all answers with text: ${s.bounds.map((p) => p.join("/")).join(" to ")}.`,
    states: { cited: "Cited", found: "Found only", unknown: "Unknown", conflict: "Conflict · review", empty: "No cards", refused: "Refused", no_answer: "Empty answer", failed: "Failed", pending: "Pending" },
    first: "This is the first run. Save a second dated run with the same account and settings to compare.",
    next: "What to do next", engines: "On each AI", rivals: "You and your competitors", lose: "Questions where you are missing", pages: "Pages to get into", sites: "Sites these AIs use most", ownPages: "Your pages they used", trend: "Over time · equal weight per question", all: "Every answer", how: "How this was measured",
    enginesNote: "Dot: share of answers that name the brand. Line: where it could land if you asked other questions like these. More questions make the line shorter.",
    you: "You", best: "Strongest competitor", platform: "AI", yours: "You", theirs: "Strongest competitor", brand: "Brand", mention: "Named in", first1: "Named first",
    question: "Question", missingOn: "Never named on", instead: "Named instead", nobody: "None of your competitors", says: (name) => `${name} says`,
    pagesNote: "These pages appeared alongside answers that left you out. Check which pages the AI explicitly cited.",
    page: "Page", site: "Site", answers: "Answers", questions: "Questions", onAi: "AIs", shown: "listed as a source, citation use unknown", used: "used in the answer", rival: (name) => `${name}'s own site`, yourSite: "yours", without: "Without you",
    actions: {
      lose: (each) => `Write a page that answers “${each.prompt}”. You were in ${each.count} of ${each.of} answers${each.rivals[0] ? `; ${each.rivals[0].brand} was in ${each.rivals[0].count}` : ""}.`,
      page: (each) => `Get covered on ${each.site}: “${short(each.title ?? each.url)}” is behind ${s(each.answers, "answer")} that ${each.answers === 1 ? "leaves" : "leave"} you out.`,
      engine: (each, name) => `Look at ${name} first: it names you in ${each.mention.count} of ${each.mention.of} answers, the lowest of the AIs you track.`,
      more: (r) => `Intervals need 10 questions and 30 distinct answers per AI. Shortfalls after removing repeated text within each question: ${shortfalls(r, "en")}.`,
      also: (list) => `Add ${list.join(", ")} to your competitors: the answers recommend them too.`,
    },
    failed: (n) => `${s(n, "answer")} could not be collected. They are left out of every rate, not counted as “not named”.`,
    pending: (n) => `${s(n, "answer")} had not arrived yet. Repeat run today to retrieve the same job. Your model provider may charge separately for replacements after a rejected request.`,
    method: (r) => [`${r.imported_from ? "Batch" : "Collected"} ${r.at.slice(0, 16).replace("T", " ")} UTC.`, "Every AI is counted on its own, and answers are saved word for word below.", `The recommendation rate counts confirmed recommendations across all answers with text, including non-mentions. Unknown decisions are shown separately. Comparisons weight questions equally. Answer rates show the same interval only for balanced groups.`, "“Used” means the AI marked the page in its answer. Some AIs only list sources; those pages are marked “listed”.", ...(r.charged_usd ? [`AskCrawl charged $${r.charged_usd}.`] : [])],
    filterAll: "All", hit: "names you", miss: "leaves you out", sources: "Sources", none: "No answer text", failedOne: "Not collected", made: "Made with", show: "Show", menuAi: "AI", menuQ: "Question", menuHit: "Result", more: (n) => `${n} more`,
  },
  zh: {
    title: (brand) => gap(`AI 怎么说${brand}`),
    asked: (r) => `${r.asked} 条记录，${r.answered} 条有效回答，${r.plan_inferred ? "推算计划" : "计划"} ${r.planned} 个位置 · ${r.questions} 道题，${r.engines.length} 家 AI${r.imported_from ? "，导入的数据" : `，每题各问 ${r.samples} 次`}`,
    planned: "计划位置", named: "提到你", recommended: "推荐你", own: "用了你的网页",
    of: (count, of) => `${of} 条里 ${count} 条`, ofSources: (count, of) => `自有网页用途明确的 ${of} 答中 ${count} 答`,
    noDomains: "填上你的网站就能看", notJudged: "这一轮没判断", unclear: "推荐判断无法确定",
    change: { up: "提及率上升", down: "提及率下降", same: "提及率看不出明显变化", not_enough: "暂不判断涨跌" },
    skipped: "两期没有可比位置。请核对客户、日期、采集条件和采样编号。至少要配对 80% 的计划位置。",
    counts: (r) => `拒答 ${r.refused} · 空答 ${r.no_answer} · 有条件推荐 ${r.labels.conditional} · 并列推荐 ${r.labels.tied} · 明确首选 ${r.labels.first} · 推荐判断未知 ${r.recommendation_unknown}（无法确定 ${r.labels.unclear}，未判断 ${r.labels.unjudged}）`,
    sourcesNote: (s) => `自有网页 · 明引 ${s.count} · 仅检索 ${s.found} · 未知 ${s.unknown} · 冲突待核 ${s.conflict} · 无卡 ${s.empty} · 只列其他页 ${s.absent}。占所有有效回答的范围为 ${s.bounds.map((p) => p.join("/")).join(" 至 ")}。`,
    labels: { recommended: "推荐", first: "明确首选", conditional: "有条件推荐", tied: "并列推荐", namesake: "同名", not_recommended: "明确排除", mentioned: "仅提及", absent: "未提及", unclear: "未判定" },
    states: { cited: "明确引用", found: "仅检索", unknown: "未知", conflict: "冲突待核", empty: "无卡", refused: "拒答", no_answer: "无正文", failed: "没采到", pending: "等待中" },
    first: "这是第一轮。下期请沿用客户编号和采集条件。",
    next: "接下来做什么", engines: "在每家 AI 上", rivals: "你和对手", lose: "哪些题没有你", pages: "该争取的网页", sites: "这些 AI 最常用的网站", ownPages: "用到了你的哪些网页", trend: "各期提及率 · 每题等权", all: "每一条回答", how: "怎么测的",
    enginesNote: "圆点是提到这个品牌的比例。横线是换一批同类的题，比例可能落在哪。题越多，横线越短。",
    you: "你", best: "最强的对手", platform: "AI", yours: "你", theirs: "最强的对手", brand: "品牌", mention: "提到", first1: "第一个被提到",
    question: "问题", missingOn: "一次都没提到你的", instead: "提到了谁", nobody: "没提到你列的对手", says: (name) => `${name}的原话`,
    pagesNote: "没提到你的回答列出了这些网页。先核对哪些页面有明确引用。",
    page: "网页", site: "网站", answers: "回答", questions: "涉及题数", onAi: "AI", shown: "列为来源，引用用途未知", used: "正文用了", rival: (name) => `${name}自己的网站`, yourSite: "你的", without: "其中没提到你",
    actions: {
      lose: (each) => `写一页正面回答「${each.prompt}」。这道题 ${each.of} 条回答里 ${each.count} 条提到你${each.rivals[0] ? gap(`，${each.rivals[0].brand}有 ${each.rivals[0].count} 条`) : ""}。`,
      page: (each) => `争取让 ${each.site} 写到你：「${short(each.title ?? each.url, 40)}」出现在 ${each.answers} 条没提到你的回答里。`,
      engine: (each, name) => `${gap(`先看${name}`)}：${each.mention.of} 条里只有 ${each.mention.count} 条提到你，是几家里最低的。`,
      more: (r) => `每端至少需要 10 题、30 条不同回答才能估计区间。同题正文去重后，以下入口仍不足。${shortfalls(r, "zh")}。`,
      also: (list) => `${gap(`把${list.join("、")}加进对手名单`)}：这些回答也在推荐它们。`,
    },
    failed: (n) => `有 ${n} 条没采到。它们不算进任何比例，也不当成「没提到」。`,
    pending: (n) => `还有 ${n} 条没回来。同日用原配置再跑 run 可取回原任务。自带模型接口明确拒收后补问，可能另收费。`,
    method: (r) => [`${r.imported_from ? "批次时间" : "采集时间"} ${r.at.slice(0, 16).replace("T", " ")}（UTC）。`, "每家 AI 分开算，下面能看到每条回答的原文。", "明确推荐数除以有效回答数，含未提及的回答。未判断和无法确定的另列。跨期按题等权，每题有效数相同时按答比例才共用该区间。", "「正文用了」指 AI 在回答里标出了这个网页；有的 AI 只列来源不标，写成「列为来源」。", ...(r.charged_usd ? [`AskCrawl 实收 $${r.charged_usd}。`] : [])],
    filterAll: "全部", hit: "提到你", miss: "没提到你", sources: "来源", none: "没有正文", failedOne: "没采到", made: "用它生成：", show: "看", menuAi: "AI", menuQ: "问题", menuHit: "结果", more: (n) => `还有 ${n} 个`,
  },
};

/** A question worth working on: fewer than 8 in 10 answers name the brand. */
const insufficient = ({ mention }) => mention.distinct < 30 || mention.by_prompt.of < 10;
const shortfalls = (r, lang) => r.engines.filter(insufficient).map(({ id, mention: m }) => lang === "zh"
  ? `${nameOf(id, lang)} ${m.by_prompt.of} 题、${m.distinct} 条不同正文`
  : `${nameOf(id, lang)} (${m.by_prompt.of} questions, ${m.distinct} distinct texts)`).join(lang === "zh" ? "，" : ", ");

export function pageUse(page, lang) {
  const w = WORDS[lang];
  return [page.used && `${w.used} ${page.used}`, page.unknown && `${w.shown} ${page.unknown}`].filter(Boolean).join(" · ");
}

export function recommendation(report, lang) {
  const w = WORDS[lang], rec = report.recommended, unknown = report.recommendation_unknown;
  if (!rec) return ["–", report.labels.unclear ? w.unclear : w.notJudged];
  const fraction = `${rec.count}/${rec.of}`;
  if (!unknown) return [percent(share(rec.count, rec.of)), fraction];
  const known = `${rec.count}/${report.recommendation_known}`;
  return [fraction, lang === "zh" ? `确认推荐 · 在已判回答中占 ${known} · 未知 ${unknown}` : `Confirmed · ${known} among assessed answers · ${unknown} unknown`];
}

export function comparison(c, lang) {
  const { before: a, now: b } = c, title = WORDS[lang].change[c.verdict];
  const unknown = c.pairs.filter((p) => p.location_unconfirmed).length;
  const raw = `${a.count}/${a.of} → ${b.count}/${b.of}`;
  const rates = `${percent(a.by_prompt.value)} → ${percent(b.by_prompt.value)}`;
  const interval = `${points(c.low)} ~ ${points(c.high)}`;
  if (lang === "zh") {
    const result = c.reason === "missing" ? `计划位置未配对超过 20%（上期 ${a.of}/${a.planned}，本期 ${b.of}/${b.planned} 配对）。` :
      c.reason ? "每期配对后至少需要 10 题、30 条不同正文。" : `每题等权 ${rates}，变化的 95% 区间为 ${interval} 个百分点。`;
    return `${title}。与 ${c.since} 配对 ${c.pairs.length} 个位置，提及次数 ${raw}。${result}` +
      (unknown ? `${unknown} 对的实际出口未确认，不能据此认定同城。` : "");
  }
  const result = c.reason === "missing" ? `More than 20% of planned slots unmatched (${a.of}/${a.planned} and ${b.of}/${b.planned} paired).` :
    c.reason ? "Each side needs at least 10 paired questions and 30 distinct answers." :
    `Equal weight per question ${rates}. 95% interval for the change ${interval} percentage points.`;
  return `${title} ${c.since}. ${c.pairs.length} paired slots. Paired mentions ${raw}. ${result}` +
    (unknown ? ` Actual exit unconfirmed for ${unknown} pairs. These do not establish a same-city comparison.` : "");
}

export const missing = (each) => each.count / each.of < 0.8;

/** Up to four things to do, most useful first, each with its evidence. */
export function actions(report, lang) {
  const w = WORDS[lang].actions, list = [];
  const thin = report.pending === 0 && report.engines.some(insufficient);
  const lost = report.prompts.filter((each) => each.of >= 2 && each.count / each.of < 0.5);
  if (lost[0]) list.push(w.lose(lost[0]));
  const page = report.pages.find((each) => !each.rival && each.used > 1 && !each.unknown);
  if (page) list.push(w.page(page));
  const weak = [...report.engines].filter((each) => each.mention.of > 0).sort((a, b) => a.mention.value - b.mention.value)[0];
  if (report.engines.length > 1 && weak && weak.mention.value < 0.8) list.push(w.engine(weak, nameOf(weak.id, lang)));
  if (report.also_recommended.length > 0) list.push(w.also(report.also_recommended.slice(0, 3).map((each) => each.name)));
  return thin ? [...list.slice(0, 3), w.more(report)] : list;
}
