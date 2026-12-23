// Every word a reader sees, in both languages. Platform names are shown the way people say them.
const NAMES = {
  "chatgpt.web": ["ChatGPT", "ChatGPT"], "gemini.web": ["Gemini", "Gemini"], "perplexity.web": ["Perplexity", "Perplexity"], "perplexity.api": ["Perplexity API", "Perplexity 接口"],
  "claude.web": ["Claude", "Claude"], "claude.api": ["Claude API", "Claude 接口"], "copilot.web": ["Microsoft Copilot", "微软 Copilot"], "grok.web": ["Grok", "Grok"], "meta_ai.web": ["Meta AI", "Meta AI"],
  "google.ai_overview": ["Google AI Overviews", "谷歌 AI 概览"], "google.ai_mode": ["Google AI Mode", "谷歌 AI 模式"], "bing.copilot_search": ["Bing Copilot Search", "必应 Copilot 搜索"],
  "deepseek.web": ["DeepSeek", "DeepSeek 网页"], "deepseek.app": ["DeepSeek app", "DeepSeek App"], "deepseek.api": ["DeepSeek API", "DeepSeek 接口"],
  "doubao.web": ["Doubao", "豆包网页"], "doubao.web_signed_out": ["Doubao (signed out)", "豆包网页（未登录）"], "doubao.app": ["Doubao app", "豆包 App"],
  "yuanbao.web": ["Yuanbao", "元宝网页"], "yuanbao.app": ["Yuanbao app", "元宝 App"], "qwen.web": ["Qwen", "千问网页"], "qwen.app": ["Qwen app", "千问 App"], "ernie.web": ["ERNIE", "文心网页"], "ernie.app": ["ERNIE app", "文心 App"],
  "kimi.web": ["Kimi", "Kimi 网页"], "kimi.app": ["Kimi app", "Kimi App"], "baidu.ai_search": ["Baidu AI Search", "百度 AI 搜索"], "quark.search": ["Quark", "夸克"],
};
export const nameOf = (id, lang) => NAMES[id]?.[lang === "zh" ? 1 : 0] ?? id;
/** What people write in a spreadsheet, to a platform ID. */
export function idOf(text) {
  const plain = text.trim().toLowerCase().replace(/[\s_\-（）()]+/g, "");
  if (/^[a-z0-9_]+\.[a-z0-9_]+$/.test(text.trim())) return text.trim();
  for (const [id, both] of Object.entries(NAMES)) if (both.some((each) => each.toLowerCase().replace(/[\s_\-（）()]+/g, "") === plain)) return id;
  return { 豆包: "doubao.web_signed_out", 千问: "qwen.web", 通义千问: "qwen.web", 通义: "qwen.web", 元宝: "yuanbao.web", 腾讯元宝: "yuanbao.web", 文心: "ernie.web", 文心一言: "ernie.web", 百度ai: "baidu.ai_search", 百度: "baidu.ai_search", kimi: "kimi.web", copilot: "copilot.web", googleaioverview: "google.ai_overview", aioverviews: "google.ai_overview", aioverview: "google.ai_overview", aimode: "google.ai_mode" }[plain] ?? null;
}
export const percent = (value) => (value === null || value === undefined ? "–" : `${Math.round(value * 100)}%`);
export const range = (each) => `${percent(each.low)}–${percent(each.high)}`;
export const share = (count, of) => (of > 0 ? count / of : null);

export const short = (text, max = 60) => { const plain = text.replace(/\s*#\S+/g, "").trim() || text; return plain.length > max ? `${plain.slice(0, max).trimEnd()}…` : plain; };
// A space between Chinese and Latin letters.
const gap = (text) => text.replace(/([\u4e00-\u9fff])([A-Za-z0-9])/g, "$1 $2").replace(/([A-Za-z0-9])([\u4e00-\u9fff])/g, "$1 $2");
const s = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const points = (value) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(Math.round(value * 100))}`;
export const WORDS = {
  en: {
    title: (brand) => `${brand} in AI answers`,
    asked: (r) => `${r.asked} answers: ${s(r.questions, "question")}, ${s(r.engines.length, "AI")}${r.imported_from ? ", imported" : `, asked ${r.samples === 1 ? "once" : `${r.samples} times`} each`}`,
    named: "Name you", recommended: "Recommend you", own: "Use a page of yours",
    of: (count, of) => `${count} of ${of} answers`, ofSources: (count, of) => `${count} of ${of} answers with sources`,
    noDomains: "Add your domains to see this", notJudged: "Not judged in this run",
    change: {
      up: (c) => `Up since ${c.since}: ${c.before.count} of ${c.before.of} then, ${c.now.count} of ${c.now.of} now. The change is larger than normal ups and downs (${points(c.low)} to ${points(c.high)} points).`,
      down: (c) => `Down since ${c.since}: ${c.before.count} of ${c.before.of} then, ${c.now.count} of ${c.now.of} now. The change is larger than normal ups and downs (${points(c.low)} to ${points(c.high)} points).`,
      same: (c) => `No clear change since ${c.since}: ${c.before.count} of ${c.before.of} then, ${c.now.count} of ${c.now.of} now. AI answers vary each time, and this difference could be only that (${points(c.low)} to ${points(c.high)} points).`,
      not_enough: (c) => `Compared with ${c.since}: ${c.before.count} of ${c.before.of} then, ${c.now.count} of ${c.now.of} now. Too few answers to say whether that is a change.`,
    },
    first: "This is the first run. Run it again next week to see what changed.",
    next: "What to do next", engines: "On each AI", rivals: "You and your competitors", lose: "Questions where you are missing", pages: "Pages to get into", sites: "Sites these AIs use most", ownPages: "Your pages they used", trend: "Over time", all: "Every answer", how: "How this was measured",
    enginesNote: "Dot: share of answers that name the brand. Line: where it could land if you asked other questions like these. More questions make the line shorter.",
    you: "You", best: "Strongest competitor", platform: "AI", yours: "You", theirs: "Strongest competitor", brand: "Brand", mention: "Named in", first1: "Named first",
    question: "Question", missingOn: "Never named on", instead: "Named instead", nobody: "None of your competitors", says: (name) => `${name} says`,
    pagesNote: "These pages are behind answers that leave you out. Being covered there is the most direct way into those answers.",
    page: "Page", site: "Site", answers: "Answers", questions: "Questions", onAi: "AIs", shown: "listed as a source", used: "used in the answer", rival: (name) => `${name}'s own site`, yourSite: "yours", without: "Without you",
    actions: {
      lose: (each) => `Write a page that answers “${each.prompt}”. You were in ${each.count} of ${each.of} answers${each.rivals[0] ? `; ${each.rivals[0].brand} was in ${each.rivals[0].count}` : ""}.`,
      page: (each) => `Get covered on ${each.site}: “${short(each.title ?? each.url)}” is behind ${s(each.answers, "answer")} that ${each.answers === 1 ? "leaves" : "leave"} you out.`,
      engine: (each, name) => `Look at ${name} first: it names you in ${each.mention.count} of ${each.mention.of} answers, the lowest of the AIs you track.`,
      more: (r) => `Ask more before you act on the numbers: ${s(r.answered, "answer")} from ${s(r.questions, "question")} is thin. Aim for at least 10 questions and 30 answers on each AI.`,
      also: (list) => `Add ${list.join(", ")} to your competitors: the answers recommend them too.`,
    },
    failed: (n) => `${s(n, "answer")} could not be collected. They are left out of every rate, not counted as “not named”.`,
    pending: (n) => `${s(n, "answer")} had not arrived yet. Run the same command again today to add them, at no extra charge.`,
    method: (r) => [`Collected ${r.at.slice(0, 16).replace("T", " ")} UTC.`, "Every AI is counted on its own, and answers are saved word for word below.", `Intervals are 95%, resampled by question with ai-visibility-stats.`, "“Used” means the AI marked the page in its answer. Some AIs only list sources; those pages are marked “listed”.", ...(r.charged_usd ? [`This run cost $${r.charged_usd}.`] : [])],
    filterAll: "All", hit: "names you", miss: "leaves you out", sources: "Sources", none: "No answer text", failedOne: "Not collected", made: "Made with", show: "Show", menuAi: "AI", menuQ: "Question", menuHit: "Result", more: (n) => `${n} more`,
  },
  zh: {
    title: (brand) => gap(`AI 怎么说${brand}`),
    asked: (r) => `${r.asked} 条回答：${r.questions} 道题，${r.engines.length} 家 AI${r.imported_from ? "，导入的数据" : `，每题各问 ${r.samples} 次`}`,
    named: "提到你", recommended: "推荐你", own: "用了你的网页",
    of: (count, of) => `${of} 条里 ${count} 条`, ofSources: (count, of) => `${of} 条带来源的回答里 ${count} 条`,
    noDomains: "填上你的网站就能看", notJudged: "这一轮没判断",
    change: {
      up: (c) => `比 ${c.since} 涨了：那次 ${c.before.of} 条里 ${c.before.count} 条提到你，这次 ${c.now.of} 条里 ${c.now.count} 条。超出了平时的波动（${points(c.low)} 到 ${points(c.high)} 个百分点）。`,
      down: (c) => `比 ${c.since} 跌了：那次 ${c.before.of} 条里 ${c.before.count} 条提到你，这次 ${c.now.of} 条里 ${c.now.count} 条。超出了平时的波动（${points(c.low)} 到 ${points(c.high)} 个百分点）。`,
      same: (c) => `和 ${c.since} 比看不出变化：那次 ${c.before.of} 条里 ${c.before.count} 条提到你，这次 ${c.now.of} 条里 ${c.now.count} 条。AI 每次回答都不一样，这点差别可能只是波动（${points(c.low)} 到 ${points(c.high)} 个百分点）。`,
      not_enough: (c) => `和 ${c.since} 比：那次 ${c.before.of} 条里 ${c.before.count} 条提到你，这次 ${c.now.of} 条里 ${c.now.count} 条。回答太少，说不准算不算变化。`,
    },
    first: "这是第一轮。下周再跑一次，就能看出变化。",
    next: "接下来做什么", engines: "在每家 AI 上", rivals: "你和对手", lose: "哪些题没有你", pages: "该争取的网页", sites: "这些 AI 最常用的网站", ownPages: "用到了你的哪些网页", trend: "一轮一轮看", all: "每一条回答", how: "怎么测的",
    enginesNote: "圆点是提到这个品牌的比例。横线是换一批同类的题，比例可能落在哪。题越多，横线越短。",
    you: "你", best: "最强的对手", platform: "AI", yours: "你", theirs: "最强的对手", brand: "品牌", mention: "提到", first1: "第一个被提到",
    question: "问题", missingOn: "一次都没提到你的", instead: "提到了谁", nobody: "没提到你列的对手", says: (name) => `${name}的原话`,
    pagesNote: "没提到你的回答，背后用的是这些网页。先让它们写到你，是进入这些回答最直接的路。",
    page: "网页", site: "网站", answers: "回答", questions: "涉及题数", onAi: "AI", shown: "列为来源", used: "正文用了", rival: (name) => `${name}自己的网站`, yourSite: "你的", without: "其中没提到你",
    actions: {
      lose: (each) => `写一页正面回答「${each.prompt}」。这道题 ${each.of} 条回答里 ${each.count} 条提到你${each.rivals[0] ? gap(`，${each.rivals[0].brand}有 ${each.rivals[0].count} 条`) : ""}。`,
      page: (each) => `争取让 ${each.site} 写到你：「${short(each.title ?? each.url, 40)}」出现在 ${each.answers} 条没提到你的回答里。`,
      engine: (each, name) => `${gap(`先看${name}`)}：${each.mention.of} 条里只有 ${each.mention.count} 条提到你，是几家里最低的。`,
      more: (r) => `先多问一些再下结论：${r.questions} 道题、${r.answered} 条回答偏少。至少 10 道题，每家 AI 30 条。`,
      also: (list) => `${gap(`把${list.join("、")}加进对手名单`)}：这些回答也在推荐它们。`,
    },
    failed: (n) => `有 ${n} 条没采到。它们不算进任何比例，也不当成「没提到」。`,
    pending: (n) => `还有 ${n} 条没回来。今天再跑一次同样的命令就会补上，不重复收费。`,
    method: (r) => [`采集时间 ${r.at.slice(0, 16).replace("T", " ")}（UTC）。`, "每家 AI 分开算，下面能看到每条回答的原文。", "区间是 95%，按题重抽样，用开源库 ai-visibility-stats 算。", "「正文用了」指 AI 在回答里标出了这个网页；有的 AI 只列来源不标，写成「列为来源」。", ...(r.charged_usd ? [`这一轮花了 $${r.charged_usd}。`] : [])],
    filterAll: "全部", hit: "提到你", miss: "没提到你", sources: "来源", none: "没有正文", failedOne: "没采到", made: "用它生成：", show: "看", menuAi: "AI", menuQ: "问题", menuHit: "结果", more: (n) => `还有 ${n} 个`,
  },
};

/** A question worth working on: fewer than 8 in 10 answers name the brand. */
export const missing = (each) => each.count / each.of < 0.8;

/** Up to four things to do, most useful first, each with its evidence. */
export function actions(report, lang) {
  const w = WORDS[lang].actions, list = [];
  const thin = report.pending === 0 && (report.engines.some((each) => each.mention.of + each.failed < 30) || report.questions < 5);
  const lost = report.prompts.filter((each) => each.of >= 2 && each.count / each.of < 0.5);
  if (lost[0]) list.push(w.lose(lost[0]));
  const page = report.pages.find((each) => !each.rival && each.answers > 1);
  if (page) list.push(w.page(page));
  const weak = [...report.engines].filter((each) => each.mention.of > 0).sort((a, b) => a.mention.value - b.mention.value)[0];
  if (report.engines.length > 1 && weak && weak.mention.value < 0.8) list.push(w.engine(weak, nameOf(weak.id, lang)));
  if (report.also_recommended.length > 0) list.push(w.also(report.also_recommended.slice(0, 3).map((each) => each.name)));
  return thin ? [...list.slice(0, 3), w.more(report)] : list;
}
