#!/usr/bin/env node
import { appendFile, access, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { AskCrawl, AskCrawlError } from "askcrawl";
import { analyze } from "../src/analyze.js";
import { KEYS_URL, SOURCE, collect, fromFile, plan } from "../src/collect.js";
import { UserError, check, engineId, load } from "../src/config.js";
import { toCsv } from "../src/csv.js";
import { html } from "../src/html.js";
import { markdown } from "../src/markdown.js";
import { questions, settings } from "../src/start.js";
import { readRuns, save } from "../src/store.js";
import { judge, readClaims, verifyHtml, verifyMarkdown } from "../src/verify.js";

const HERE = dirname(dirname(fileURLToPath(import.meta.url)));
const VERSION = JSON.parse(await readFile(join(HERE, "package.json"), "utf8")).version;
const HELP = `See how often AIs name your brand, who they name instead, and which pages they use.

  ai-visibility-tracker demo                      a finished report from real saved answers; no key, no cost
  ai-visibility-tracker init "Brand" --category "what you sell" [--domain example.com] [--competitor "Rival"]
  ai-visibility-tracker run                       ask, save the answers, write the report
  ai-visibility-tracker verify claims.csv --brand "Brand"
                                                  check someone else's report by asking its questions again
  ai-visibility-tracker import answers.csv        use answers you already have
  ai-visibility-tracker report                    write the report again from saved answers

init      --lang en|zh   --engine ID (repeat)   --github  also write a weekly GitHub Actions workflow
run       --quote  show the cost and stop       --first N  only the first N questions
          --again  ask again on the same day    --wait MIN  report on what has arrived after this long (default 15)
          --fail-on-drop  exit with code 3 when you are named clearly less often
verify    --alias NAME   --domain example.com   --samples N (default 5)   --max-spend USD (default 1.00)   --lang en|zh
all       --config tracker.json   --data data   --out report

Answers come from the real websites and apps through AskCrawl: set ASKCRAWL_API_KEY (${KEYS_URL}).
Model APIs with your own keys work too. Everything stays in plain files on your machine.`;
const OPTIONS = {
  config: { type: "string", default: "tracker.json" }, data: { type: "string", default: "data" }, out: { type: "string", default: "report" }, lang: { type: "string" },
  category: { type: "string" }, domain: { type: "string", multiple: true, default: [] }, competitor: { type: "string", multiple: true, default: [] }, engine: { type: "string", multiple: true, default: [] }, github: { type: "boolean" },
  quote: { type: "boolean" }, first: { type: "string" }, again: { type: "boolean" }, wait: { type: "string", default: "15" }, "fail-on-drop": { type: "boolean" },
  brand: { type: "string" }, alias: { type: "string", multiple: true, default: [] }, samples: { type: "string", default: "5" }, "max-spend": { type: "string", default: "1.00" },
  help: { type: "boolean", short: "h" }, version: { type: "boolean", short: "v" },
};
const note = (text) => console.error(text);
const exists = (path) => access(path).then(() => true, () => false);
const whole = (text, name) => { if (!/^[1-9]\d*$/.test(text)) throw new UserError(`--${name} has to be a whole number, 1 or more`); return Number(text); };
const language = (value, fallback = "en") => { if (value !== undefined && !["en", "zh"].includes(value)) throw new UserError("--lang is en or zh"); return value ?? fallback; };
const hosted = () => {
  if (!process.env.ASKCRAWL_API_KEY) throw new UserError(`Set ASKCRAWL_API_KEY first. Create a key at ${KEYS_URL}\nJust looking? npx ai-visibility-tracker demo needs no key.`);
  return new AskCrawl({ apiKey: process.env.ASKCRAWL_API_KEY, source: SOURCE, ...(process.env.ASKCRAWL_BASE_URL ? { baseUrl: process.env.ASKCRAWL_BASE_URL } : {}) });
};

async function write(folder, files) {
  await mkdir(folder, { recursive: true });
  for (const [name, text] of Object.entries(files)) await writeFile(join(folder, name), text);
  return pathToFileURL(resolve(folder, "index.html")).href;
}

async function report(runs, lang, out) {
  const latest = runs.at(-1), result = analyze(latest, runs.slice(0, -1)), summary = markdown(result, lang);
  const where = await write(out, {
    "index.html": html(result, latest, lang), "report.md": summary, "report.json": `${JSON.stringify(result, null, 2)}\n`,
    "pages.csv": toCsv(["page", "title", "site", "answers_without_you", "questions", "ais", "competitor_site"], result.pages.map((each) => [each.url, each.title, each.site, each.answers, each.prompts.join("\n"), each.engines.join(" "), each.rival])),
  });
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  console.log(summary.split("\n## ").slice(0, 3).join("\n## ").trim());
  console.log(`\n${where}`);
  return result;
}

const commands = {
  async demo(_, values) {
    const lang = language(values.lang);
    note("DEMO: real answers collected on 2026-12-22 and 2026-12-23, saved in this package. Nothing is asked or charged.\n");
    await report(await readRuns(join(HERE, "sample", lang)), lang, values.out);
  },

  async init([brand], values) {
    const lang = language(values.lang, /[\u3400-\u9fff]/.test(`${brand}${values.category}`) ? "zh" : "en");
    if (!brand || !values.category) throw new UserError('Write: npx ai-visibility-tracker init "Your brand" --category "what you sell"');
    if (await exists(values.config)) throw new UserError(`${values.config} is already here. Edit it, or move it away first`);
    let prompts = questions(values.category, lang), suggested = false;
    if (process.env.ASKCRAWL_API_KEY) try {
      const list = await hosted().suggestQuestions({ brand, category: values.category, language: lang, ...(values.competitor.length > 0 ? { competitors: values.competitor } : {}) });
      if (list.length > 0) [prompts, suggested] = [list, true];
    } catch (error) {
      note(`Could not get suggested questions (${error.message}). Using general ones.`);
    }
    const config = settings({ brand, domains: values.domain, competitors: values.competitor, prompts, engines: values.engine, lang });
    check(config);
    await writeFile(values.config, `${JSON.stringify(config, null, 2)}\n`);
    console.log(`Wrote ${values.config} with ${prompts.length} questions${suggested ? " suggested for your category" : ""}.`);
    if (values.github) {
      const path = ".github/workflows/ai-visibility.yml";
      if (await exists(path)) note(`${path} is already here, so it was left alone.`);
      else {
        await mkdir(dirname(path), { recursive: true });
        await copyFile(join(HERE, "templates", "ai-visibility.yml"), path);
        console.log(`Wrote ${path}: runs every Monday. Add your key as the repository secret ASKCRAWL_API_KEY.`);
      }
    }
    console.log(`\nNext:\n  1. Edit the questions until they sound like your customers.${values.competitor.length === 0 ? " Add your competitors." : ""}\n  2. npx ai-visibility-tracker run --quote   (what it would cost)\n  3. npx ai-visibility-tracker run`);
  },

  async run(_, values) {
    const config = await load(values.config);
    if (values.first) config.prompts = config.prompts.slice(0, whole(values.first, "first"));
    const engines = config.engines.filter((each) => typeof each === "string");
    if (values.quote) {
      if (engines.length > 0) {
        const { answers, max } = await plan(hosted(), config);
        console.log(`${answers} answers, at most $${Number(max.toFixed(6))}. Your limit is $${config.max_spend_usd}. Nothing was asked.`);
      }
      if (engines.length < config.engines.length) console.log(`Plus ${(config.engines.length - engines.length) * config.prompts.length * config.samples} answers from model APIs, billed by those companies.`);
      return 0;
    }
    const today = new Date().toISOString().slice(0, 10), saved = await readRuns(values.data);
    // Today's latest run is picked up again only when the settings are the same. Otherwise it stays, and this one gets the next number.
    const rounds = saved.flatMap(({ run }) => { const found = run.id.match(new RegExp(`^${today}(?:-(\\d+))?$`)); return found ? [{ number: Number(found[1] ?? 1), run }] : []; }).sort((a, b) => a.number - b.number);
    const asked = (each) => JSON.stringify([each.prompts, each.engines.map(engineId), each.samples, each.country, each.region]), last = rounds.at(-1);
    const round = !last ? 1 : !values.again && asked(last.run) === asked(config) ? last.number : last.number + 1;
    const fresh = await collect(config, { round, onNote: note, waitMs: whole(values.wait, "wait") * 60_000 });
    if (!fresh.answers.some((each) => each.status === "answered")) throw new UserError(`No answers came back: ${[...new Set(fresh.answers.map((each) => each.failure_reason).filter(Boolean))].join(", ") || "the platforms gave no answer"}. Nothing was saved.`);
    await save(values.data, fresh);
    if (fresh.run.charged_usd !== null) note(`Charged $${fresh.run.charged_usd}. The same settings today give these same answers at no extra charge; add --again to ask again.\n`);
    const result = await report(await readRuns(values.data), config.language, values.out);
    return values["fail-on-drop"] && result.change?.verdict === "down" ? 3 : 0;
  },

  async report(_, values) {
    const config = await load(values.config), runs = await readRuns(values.data);
    if (runs.length === 0) throw new UserError(`No saved answers in ${values.data}. Start with: npx ai-visibility-tracker run`);
    // Names and competitors may have been edited since: read the saved answers with today's settings.
    for (const { run } of runs) Object.assign(run, { brand: config.brand, competitors: config.competitors });
    await report(runs, config.language, values.out);
  },

  async import([file], values) {
    if (!file) throw new UserError("Write: npx ai-visibility-tracker import answers.csv");
    const config = await load(values.config), fresh = fromFile(await readFile(file, "utf8"), file, config);
    await save(values.data, fresh);
    note(`Read ${fresh.answers.length} answers from ${file}.\n`);
    await report(await readRuns(values.data), config.language, values.out);
  },

  async verify([file], values) {
    if (!file || !values.brand) throw new UserError('Write: npx ai-visibility-tracker verify claims.csv --brand "Brand"');
    const claims = readClaims(await readFile(file, "utf8"), file), samples = whole(values.samples, "samples");
    const lang = language(values.lang, claims.some((each) => /[\u3400-\u9fff]/.test(each.prompt)) ? "zh" : "en");
    const brand = { brand: values.brand, aliases: values.alias, domains: values.domain };
    judge(claims, [], { ...brand, exclude: [] }); // Settings that cannot work are found before anything is paid for.
    // Only the pairs in the report are asked: questions that share the same platforms go together.
    const groups = new Map();
    for (const prompt of new Set(claims.map((each) => each.prompt))) {
      const engines = [...new Set(claims.filter((each) => each.prompt === prompt).map((each) => each.engine))].sort(), key = engines.join(" ");
      groups.set(key, { engines, prompts: [...(groups.get(key)?.prompts ?? []), prompt] });
    }
    const client = hosted(), tasks = [];
    for (const each of groups.values()) {
      const config = check({ ...each, brand, samples, language: lang });
      tasks.push({ config, quote: await plan(client, config) });
    }
    const total = tasks.reduce((sum, each) => sum + each.quote.max, 0), limit = Number(values["max-spend"]);
    if (!/^\d+(\.\d+)?$/.test(values["max-spend"])) throw new UserError("--max-spend has to be an amount, such as 1.00");
    note(`${claims.length} claims, ${tasks.reduce((sum, each) => sum + each.quote.answers, 0)} new answers, at most $${Number(total.toFixed(6))} (your limit: $${limit}).`);
    if (total > limit) throw new UserError(`This could cost $${Number(total.toFixed(6))}, more than --max-spend. Nothing was asked. Raise it, or use fewer rows or --samples 3.`);
    const at = new Date();
    note("Asking. Most answers take under a minute, some platforms take several.");
    const answers = (await Promise.all(tasks.map(({ config, quote }) => collect({ ...config, max_spend_usd: quote.max.toFixed(6) }, { client, now: at, waitMs: whole(values.wait, "wait") * 60_000 })))).flatMap((each) => each.answers);
    const result = judge(claims, answers, { ...brand, exclude: [] }), shown = { brand: values.brand, samples, lang, at: at.toISOString() };
    const summary = verifyMarkdown(result, shown);
    const where = await write(values.out, { "index.html": verifyHtml(result, shown), "report.md": summary, "report.json": `${JSON.stringify({ ...shown, ...result }, null, 2)}\n`, "answers.jsonl": `${answers.map((each) => JSON.stringify(each)).join("\n")}\n` });
    console.log(`${summary}\n${where}`);
  },
};

async function main(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, allowPositionals: true, options: OPTIONS });
  } catch (error) {
    note(`${error.message}\n\n${HELP}`);
    return 2;
  }
  const { values, positionals: [command, ...rest] } = parsed;
  if (values.version) return console.log(VERSION), 0;
  if (values.help || !command) return console.log(HELP), 0;
  if (!Object.hasOwn(commands, command)) return note(`There is no "${command}" command.\n\n${HELP}`), 2;
  try {
    return (await commands[command](rest, values)) ?? 0;
  } catch (error) {
    if (error instanceof AskCrawlError) {
      const { problems = [] } = error.payload ?? {};
      note([error.message, ...problems.map((each) => `  ${each}`), ...(error.charged === false ? ["Nothing was charged."] : [])].join("\n"));
    } else if (error instanceof UserError) note(error.message);
    else if (error.code === "ENOENT") note(`No such file: ${error.path}`);
    else note(`${error.message}\nRun the same command again: it picks up the same job and is not charged twice.`);
    return 1;
  }
}
process.exitCode = await main(process.argv.slice(2));
