// The short version: for a pull request, a chat message or the GitHub Actions summary page.
import { WORDS, actions, comparison, missing, pageUse, nameOf, percent, recommendation, short } from "./words.js";

const cell = (text) => String(text).replaceAll("|", "\\|").replaceAll("\n", " ");
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`)].join("\n");

export function markdown(report, lang) {
  const w = WORDS[lang], best = (each) => [...each.brands].slice(1).sort((a, b) => (b.mention.value ?? 0) - (a.mention.value ?? 0))[0];
  const rate = (each) => (each ? `${percent(each.value)} (${each.count}/${each.of})` : "–");
  const out = [`# ${w.title(report.brand)}`, `${report.id} · ${w.asked(report)}`, `**${w.named}: ${rate(report.overall.mention)}** · ${w.recommended}: ${recommendation(report, lang).join(" · ")}`, w.counts(report), ...(report.own_used ? [w.sourcesNote(report.own_used)] : []), report.comparison_skipped ? w.skipped : report.change ? comparison(report.change, lang) : w.first];
  const todo = actions(report, lang);
  if (todo.length > 0) out.push(`## ${w.next}`, todo.map((each, i) => `${i + 1}. ${each}`).join("\n"));
  out.push(`## ${w.engines}`, table([w.platform, w.planned, w.yours, w.theirs], report.engines.map((each) => [nameOf(each.id, lang), each.planned, rate(each.mention), best(each) ? `${best(each).brand} ${rate(best(each).mention)}` : "–"])));
  const lost = report.prompts.filter(missing).slice(0, 5);
  if (lost.length > 0) out.push(`## ${w.lose}`, table([w.question, w.yours, w.instead], lost.map((each) => [each.prompt, `${each.count}/${each.of}`, each.rivals.slice(0, 3).map((one) => `${one.brand} ${one.count}`).join(", ") || w.nobody])));
  if (report.pages.length > 0) out.push(`## ${w.pages}`, table([w.page, w.answers, w.questions, w.sources], report.pages.slice(0, 8).map((each) => [`[${short(each.title ?? each.url).replace(/[[\]]/g, "")}](${each.url.replaceAll("(", "%28").replaceAll(")", "%29")})`, each.answers, each.prompts.length, pageUse(each, lang)])));
  if (report.pending > 0) out.splice(2, 0, w.pending(report.pending));
  if (report.failed > 0) out.push(w.failed(report.failed));
  return `${out.join("\n\n")}\n`;
}
