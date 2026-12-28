// The report as one HTML file: no requests, no trackers, opens offline, prints, follows light and dark mode.
import { brandMatcher, readableText } from "ai-visibility-stats";
import { answered, mentioned, pagesOf, uniqueAnswers } from "./evidence.js";
import { WORDS, actions, comparison, missing, pageUse, nameOf, percent, range, recommendation, share, short } from "./words.js";

export const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const link = (url, text) => (/^https?:\/\//i.test(url) ? `<a href="${esc(url)}" rel="noopener noreferrer nofollow" target="_blank">${esc(text)}</a>` : esc(text));
export const STYLE = `
:root{color-scheme:light;--bg:#f7f7f5;--card:#fff;--ink:#191919;--soft:#5f5f5c;--line:#e4e4e0;--you:#257de0;--them:#8d8d88;--wash:#eef5fd;--up:#008a17;--down:#c93334}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#121212;--card:#191919;--ink:#efefef;--soft:#a3a3a0;--line:#2e2e2c;--you:#338ced;--them:#8d8d88;--wash:#152536;--up:#0aac23;--down:#eb6263}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:980px;margin:0 auto;padding:40px 20px 64px}h1{font-size:30px;line-height:1.25;margin:0 0 6px;letter-spacing:-.01em}h2{font-size:19px;margin:44px 0 12px}p{margin:0 0 12px}a{color:inherit;text-decoration-color:var(--them);text-underline-offset:3px}a:hover{text-decoration-color:currentColor}
.soft{color:var(--soft)}.small{font-size:13px}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:24px 0 12px}.tile b{display:block;font-size:36px;line-height:1.15;font-weight:650;margin:2px 0 4px}
.change{display:flex;gap:10px;align-items:baseline}.sign{flex:none;font-weight:650}.up .sign{color:var(--up)}.down .sign{color:var(--down)}
ol.todo{margin:0;padding:0;list-style:none;counter-reset:n}ol.todo li{counter-increment:n;display:flex;gap:12px;padding:12px 0;border-top:1px solid var(--line)}ol.todo li:first-child{border-top:0;padding-top:2px}ol.todo li:last-child{padding-bottom:2px}ol.todo li::before{content:counter(n);flex:none;width:24px;height:24px;border-radius:50%;background:var(--wash);color:var(--you);font-weight:650;font-size:13px;display:grid;place-items:center}
.plot{display:grid;grid-template-columns:minmax(96px,170px) 1fr minmax(150px,auto);column-gap:16px;align-items:center}.plot .row{display:contents}.plot .row>div{padding:7px 0}.plot .cut{grid-column:1/-1;height:1px;background:var(--line);padding:0;margin:4px 0}
.track{position:relative;height:26px}.track::before{content:"";position:absolute;inset:0;background:linear-gradient(to right,var(--line) 1px,transparent 1px) 0 0/25% 100%;border-right:1px solid var(--line)}
.bar{position:absolute;top:50%;height:2px;margin-top:-1px;background:currentColor;opacity:.55;border-radius:2px}.dot{position:absolute;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;background:currentColor;box-shadow:0 0 0 2px var(--card)}
.is-you{color:var(--you)}.is-them{color:var(--them)}.num{font-variant-numeric:tabular-nums;white-space:nowrap}.num b{font-weight:650}.axis{display:flex;justify-content:space-between;font-size:12px;color:var(--soft)}
.key{display:flex;gap:18px;flex-wrap:wrap;margin:0 0 6px}.key i{display:inline-block;width:10px;height:10px;border-radius:50%;background:currentColor;margin-right:7px}.key span span{color:var(--ink)}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:600px}th,td{text-align:left;vertical-align:top;padding:10px 14px 10px 0;border-top:1px solid var(--line)}thead th{border-top:0;font-size:13px;font-weight:500;color:var(--soft);padding-top:0;white-space:nowrap}tbody th{font-weight:500}td:last-child,th:last-child{padding-right:0}tr:last-child>*{padding-bottom:0}
blockquote{margin:6px 0 0;padding-left:10px;border-left:2px solid var(--line);color:var(--soft);font-size:13px}.page{overflow-wrap:anywhere}
.filters{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 12px}select{font:inherit;font-size:14px;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:7px 10px;max-width:100%}
details{border-top:1px solid var(--line)}details:first-of-type{border-top:0}summary{cursor:pointer;padding:10px 0;display:flex;gap:10px;align-items:baseline;list-style:none}summary::-webkit-details-marker{display:none}summary::before{content:"+";color:var(--soft);width:12px;flex:none}details[open] summary::before{content:"–"}summary .q{flex:1;min-width:0}summary .tag{flex:none;font-size:13px;color:var(--soft)}summary .tag.yes{color:var(--you);font-weight:600}
.body{padding:0 0 16px 22px;overflow-wrap:anywhere}.body .text{white-space:pre-wrap;max-width:74ch}.body ul{margin:10px 0 0;padding-left:18px;font-size:13px}mark{background:var(--wash);color:inherit;border-radius:3px;padding:0 2px;box-shadow:inset 0 -2px var(--you)}
footer{margin-top:44px;font-size:13px;color:var(--soft)}svg text{font:12px system-ui,sans-serif;fill:var(--soft)}:focus-visible{outline:2px solid var(--you);outline-offset:2px}[hidden]{display:none!important}
@media (max-width:640px){main{padding-top:26px}h1{font-size:25px}.tiles{grid-template-columns:1fr}.tile{display:grid;grid-template-columns:1fr auto;align-items:center;padding:12px 16px}.tile b{grid-row:1/3;grid-column:2;font-size:28px}.plot{display:block}.plot .row{display:grid;grid-template-columns:1fr auto;padding:5px 0}.plot .row>div{padding:0}.plot .where{grid-column:1/-1;grid-row:2}.plot .axisrow:empty{display:none}.card{padding:14px 16px}summary{flex-wrap:wrap}summary .q{flex-basis:80%}summary .tag{margin-left:22px}}
details:target{background:var(--wash)}.filters label{max-width:100%}
@media print{body{background:#fff}.filters{display:none}.card{break-inside:avoid}}`;

const mark = (rate, kind, label) => (rate?.value === null || !rate ? "" : `<div class="where"><div class="track ${kind}" role="img" aria-label="${esc(label)}: ${percent(rate.value)}, ${range(rate)}" title="${esc(label)}: ${percent(rate.value)} (${range(rate)})">${rate.enough ? `<span class="bar" style="left:${rate.low * 100}%;width:${Math.max(0, rate.high - rate.low) * 100}%"></span>` : ""}<span class="dot" style="left:${rate.value * 100}%"></span></div></div>`);
const row = (label, rate, kind, name) => `<div class="row"><div class="name">${label}</div>${mark(rate, kind, name) || '<div class="where"></div>'}${num(rate)}</div>`;
const num = (rate) => `<div class="num"><b>${percent(rate.value)}</b> <span class="soft small">${rate.count}/${rate.of}</span></div>`;
const axis = '<div class="axisrow"></div><div class="axisrow"><div class="axis"><span>0%</span><span>50%</span><span>100%</span></div></div><div class="axisrow"></div>';
const tile = (title, big, small) => `<div class="card tile"><span class="soft">${esc(title)}</span><b>${big}</b><span class="soft small">${esc(small)}</span></div>`;
const table = (head, rows) => `<div class="scroll" tabindex="0" role="region" aria-label="${esc(head[0])}"><table><thead><tr>${head.map((each) => `<th scope="col">${esc(each)}</th>`).join("")}</tr></thead><tbody>${rows.map(([first, ...rest]) => `<tr><th scope="row">${first}</th>${rest.map((each) => `<td>${each}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

function trend(history) {
  const w = 900, h = 200, left = 44, right = 60, top = 12, bottom = 28;
  const x = (i) => left + (i * (w - left - right)) / (history.length - 1), y = (value) => top + (1 - value) * (h - top - bottom);
  const at = (key) => history.map((each, i) => `${x(i).toFixed(1)},${y(each.mention[key]).toFixed(1)}`);
  const step = Math.ceil(history.length / 8), last = history.at(-1);
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(history.map((each) => `${each.id}: ${percent(each.mention.value)}`).join(", "))}">${[0, 0.5, 1].map((value) => `<line x1="${left}" x2="${w - right}" y1="${y(value)}" y2="${y(value)}" stroke="var(--line)"/><text x="${left - 8}" y="${y(value) + 4}" text-anchor="end">${percent(value)}</text>`).join("")}<polygon points="${[...at("high"), ...at("low").reverse()].join(" ")}" fill="var(--you)" opacity=".1"/><polyline points="${at("value").join(" ")}" fill="none" stroke="var(--you)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${history.map((each, i) => `<circle cx="${x(i)}" cy="${y(each.mention.value)}" r="5" fill="var(--you)" stroke="var(--card)" stroke-width="2"><title>${esc(each.id)}: ${percent(each.mention.value)} (${range(each.mention)})</title></circle>${i % step === 0 || i === history.length - 1 ? `<text x="${x(i)}" y="${h - 8}" text-anchor="${i === 0 ? "start" : "middle"}">${esc(each.id.slice(5, 10))}</text>` : ""}`).join("")}<text x="${x(history.length - 1) + 12}" y="${y(last.mention.value) + 4}" style="fill:var(--ink);font-weight:650">${percent(last.mention.value)}</text></svg>`;
}

/** The answer as text with every spelling of the brand marked. */
function marked(text, names) {
  const pattern = names.filter(Boolean).sort((a, b) => b.length - a.length).map((each) => each.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const parts = readableText(text).trim().split(new RegExp(`(${pattern})`, "gi"));
  return parts.map((each, i) => (i % 2 === 1 ? `<mark>${esc(each)}</mark>` : esc(each))).join("");
}

const SCRIPT = `function showRow(){const row=document.getElementById(location.hash.slice(1));if(row?.matches("details")){row.open=true;row.scrollIntoView()}}addEventListener("hashchange",showRow);showRow();const f=[...document.querySelectorAll("[data-filter]")],d=[...document.querySelectorAll("details[data-e]")];f.forEach(s=>s.addEventListener("change",()=>d.forEach(x=>{x.hidden=f.some(s=>s.value&&x.dataset[s.dataset.filter]!==s.value)})));`;
const FOOT = "https://github.com/askcrawlhq/ai-visibility-tracker";

export const shell = ({ lang, title, body, script = "" }) => `<!doctype html>
<html lang="${lang === "zh" ? "zh-CN" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${STYLE}</style></head>
<body><main>${body}<footer><p>${esc(WORDS[lang].made)} <a href="${FOOT}">ai-visibility-tracker</a></p></footer></main>${script ? `<script>${script}</script>` : ""}</body></html>
`;

export function html(report, { run, answers }, lang) {
  const w = WORDS[lang], name = (id) => nameOf(id, lang), ids = (list) => list.map(name).join(lang === "zh" ? "、" : ", ");
  const matcher = brandMatcher(run.brand), names = [run.brand.brand, ...run.brand.aliases];
  const best = (each) => [...each.brands].slice(1).sort((a, b) => (b.mention.value ?? 0) - (a.mention.value ?? 0))[0];
  const all = report.overall.mention, own = report.own_used, sign = { up: "↑", down: "↓", same: "=", not_enough: "?" };
  const out = [`<h1>${esc(w.title(report.brand))}</h1><p class="soft">${esc(report.id)} · ${esc(w.asked(report))}</p>`];
  if (report.pending > 0) out.push(`<p class="card">${esc(w.pending(report.pending))}</p>`);
  out.push(`<div class="tiles">${tile(w.named, percent(all.value), w.of(all.count, all.of))}${tile(w.recommended, ...recommendation(report, lang))}${tile(w.own, own && own.of > 0 ? percent(share(own.count, own.of)) : "–", own ? w.ofSources(own.count, own.of) : w.noDomains)}</div>`);
  out.push(`<p>${esc(w.counts(report))}</p>`);
  if (own) out.push(`<p>${esc(w.sourcesNote(own))}</p>`);
  out.push(report.comparison_skipped ? `<p class="soft">${esc(w.skipped)}</p>` : report.change ? `<p class="change ${report.change.verdict}"><span class="sign" aria-hidden="true">${sign[report.change.verdict]}</span><span>${esc(comparison(report.change, lang))}</span></p>` : `<p class="soft">${esc(w.first)}</p>`);
  const todo = actions(report, lang);
  if (todo.length > 0) out.push(`<h2>${esc(w.next)}</h2><div class="card"><ol class="todo">${todo.map((each) => `<li><span>${esc(each)}</span></li>`).join("")}</ol></div>`);
  if (report.history.length > 2) out.push(`<h2>${esc(w.trend)}</h2><div class="card">${trend(report.history)}</div>`);

  const rivals = report.overall.brands.length > 1;
  const key = `<div class="key small"><span class="is-you"><i></i><span>${esc(report.brand)}</span></span>${rivals ? `<span class="is-them"><i></i><span>${esc(w.best)}</span></span>` : ""}</div>`;
  out.push(`<h2>${esc(w.engines)}</h2><div class="card">${key}<div class="plot">${report.engines.map((each) => {
    const top = best(each);
    return row(`${esc(name(each.id))}<div class="soft small">${w.planned} ${each.planned}</div>`, each.mention, "is-you", report.brand) + (top?.mention.value ? row(`<span class="soft small">${esc(top.brand)}</span>`, top.mention, "is-them", top.brand) : "");
  }).join('<div class="cut"></div>')}${axis}</div><p class="soft small" style="margin:12px 0 0">${esc(w.enginesNote)}</p></div>`);
  if (rivals) {
    const rows = [...report.overall.brands].sort((a, b) => b.mention.value - a.mention.value);
    out.push(`<h2>${esc(w.rivals)}</h2><div class="card"><div class="plot">${rows.map((each) => row(each.brand === report.brand ? `<b>${esc(each.brand)}</b>` : esc(each.brand), each.mention, each.brand === report.brand ? "is-you" : "is-them", each.brand)).join("")}${axis}</div></div>`);
  }
  const shown = report.prompts.filter(missing).slice(0, 10);
  if (shown.length > 0) out.push(`<h2>${esc(w.lose)}</h2><div class="card">${table([w.question, w.yours, w.instead, w.missingOn], shown.map((each) => [
    `${esc(each.prompt)}${each.example?.text ? `<blockquote>${esc(w.says(name(each.example.engine)))}${lang === "zh" ? "：" : ": "}${esc(each.example.text)}</blockquote>` : ""}`,
    `<span class="num">${each.count}/${each.of}</span>`, esc(each.rivals.slice(0, 3).map((one) => `${one.brand} ${one.count}`).join(lang === "zh" ? "，" : ", ") || w.nobody), esc(ids(each.engines_missing)) || "–"]))}</div>`);
  const pages = report.pages.slice(0, 15);
  if (pages.length > 0) out.push(`<h2>${esc(w.pages)}</h2><p class="soft">${esc(w.pagesNote)}</p><div class="card">${table([w.page, w.answers, w.questions, w.onAi], pages.map((each) => [
    `<span class="page">${link(each.url, short(each.title ?? each.url, 90))}<br><span class="soft small">${esc(each.site)} · ${esc(pageUse(each, lang))}${each.rival ? ` · ${esc(w.rival(each.rival))}` : ""}</span></span>`,
    `<span class="num">${each.answers}</span>`, `<span class="num">${each.prompts.length}</span>`, esc(ids(each.engines))]))}</div>`);
  if (report.own_pages.length > 0) out.push(`<h2>${esc(w.ownPages)}</h2><div class="card">${table([w.page, w.answers, w.questions, w.onAi], report.own_pages.slice(0, 10).map((each) => [`<span class="page">${link(each.url, short(each.title ?? each.url, 90))}</span>`, `<span class="num">${each.answers}</span>`, `<span class="num">${each.prompts.length}</span>`, esc(ids(each.engines))]))}</div>`);
  if (report.sites.length > 0) out.push(`<h2>${esc(w.sites)}</h2><div class="card">${table([w.site, w.answers, w.without, w.onAi], report.sites.slice(0, 12).map((each) => [`${esc(each.site)}${each.own ? ` <span class="soft small">${esc(w.yourSite)}</span>` : each.rival ? ` <span class="soft small">${esc(w.rival(each.rival))}</span>` : ""}`, `<span class="num">${each.answers}</span>`, `<span class="num">${each.without}</span>`, esc(ids(each.engines))]))}</div>`);

  const choose = (field, label, list) => `<label><span class="small soft">${esc(label)}</span><br><select data-filter="${field}"><option value="">${esc(w.filterAll)}</option>${list.map(([value, text]) => `<option value="${esc(value)}">${esc(text)}</option>`).join("")}</select></label>`;
  const asks = run.prompts.map((each, i) => [String(i), each]);
  out.push(`<h2>${esc(w.all)}</h2><div class="filters">${choose("e", w.menuAi, run.engines.map((id) => [id, name(id)]))}${choose("q", w.menuQ, asks)}${choose("h", w.menuHit, [["1", w.hit], ["0", w.miss]])}</div><div class="card">${uniqueAnswers(answers).map((each, index) => {
    const good = answered(each), hit = good && mentioned(each, matcher), listed = pagesOf(each);
    const tag = !good ? w.states[each.status] ?? w.none : hit ? w.hit : w.miss;
    const judgment = good ? each.judgment : null, reason = judgment?.evidence?.text ?? judgment?.evidence ?? each.evidence_text;
    const choice = judgment?.recommendation ?? judgment;
    const review = [lang === "zh" && typeof choice === "string" ? w.labels[choice] ?? choice : choice, reason, judgment?.limits?.text].filter((x) => typeof x === "string").join(" · ");
    return `<details id="row-${index + 1}" data-e="${esc(each.engine)}" data-q="${run.prompts.indexOf(each.prompt)}" data-h="${good ? Number(hit) : ""}"><summary><span class="q">${index + 1} · ${esc(each.prompt)}</span><span class="tag">${esc(name(each.engine))} · ${each.sample ?? "–"}</span><span class="tag${hit ? " yes" : ""}">${esc(tag)}</span></summary><div class="body"><div class="text">${good ? marked(each.text, names) : esc(each.failure_reason ?? each.text ?? w.none)}</div>${review ? `<blockquote>${esc(review)}</blockquote>` : ""}${good && !listed.length ? esc(w.states[each.sources ? "empty" : "unknown"]) : ""}${listed.length > 0 ? `<ul>${listed.map((source) => `<li>${esc(w.states[source.state])} · ${link(source.url, short(source.title ?? source.url, 90))}</li>`).join("")}</ul>` : ""}</div></details>`;
  }).join("")}</div>`);
  out.push(`<h2>${esc(w.how)}</h2><p class="soft">${[...w.method(report), ...(report.failed > 0 ? [w.failed(report.failed)] : [])].map(esc).join(lang === "zh" ? "" : " ")}</p>`);
  return shell({ lang, title: `${w.title(report.brand)} · ${report.id}`, body: out.join("\n"), script: SCRIPT });
}
