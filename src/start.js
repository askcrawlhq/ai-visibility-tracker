import { randomUUID } from "node:crypto";
// First settings: ten questions, a few platforms, and a price that is known before anything runs.
export const ENGINES = { en: ["chatgpt.web", "google.ai_overview", "gemini.web"], zh: ["doubao.web_signed_out", "baidu.ai_search", "qwen.web", "gemini.web"] };

const QUESTIONS = {
  en: (c) => [`What is the best ${c}?`, `Which ${c} would you recommend on a small budget?`, `What should I look for when choosing ${c}?`, `Which ${c} do experts recommend?`, `What is the best ${c} for beginners?`, `Which ${c} has the best reviews?`, `Compare the most popular ${c}`, `Which ${c} is worth the money?`, `Which ${c} should I avoid?`, `What are good alternatives to the best-known ${c}?`],
  zh: (c) => [`${c}哪个好？`, `${c}推荐哪几家？`, `预算不多，${c}怎么选？`, `第一次买${c}，要看哪些方面？`, `${c}口碑最好的是哪家？`, `${c}性价比高的有哪些？`, `几个常见的${c}有什么区别？`, `${c}有哪些坑要避开？`, `专业的人一般选什么${c}？`, `除了大牌，${c}还有什么值得买？`],
};
export const questions = (category, lang) => QUESTIONS[lang](category.trim());

export const settings = ({ brand, domains, competitors, prompts, engines, lang }) => ({
  account: randomUUID(), brand: { brand, aliases: [], domains }, competitors: competitors.map((each) => ({ brand: each })),
  prompts, engines: engines.length > 0 ? engines : ENGINES[lang], samples: 3, max_spend_usd: "1.00", language: lang,
});
