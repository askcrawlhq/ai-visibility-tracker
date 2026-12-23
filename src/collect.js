// Getting the answers. Platform IDs such as "chatgpt.web" go to AskCrawl, which asks the real website or app.
// Entries with a base_url go to that company's own model API (OpenAI-compatible), with your key for it.
import { createHash } from "node:crypto";
import { AskCrawl, Run } from "askcrawl";
import { UserError, engineId } from "./config.js";
import { parseCsv } from "./csv.js";

export const SOURCE = "ai-visibility-tracker";
export const KEYS_URL = "https://www.askcrawl.com/console/keys/?utm_source=ai-visibility-tracker";
const TIMEOUT_MS = 180_000, AT_ONCE = 4, TRIES = 3;
const BATCH = 20; // The most answers one judgment request takes.
/** Run a job for every item, a few at a time, results in order. */
async function pool(items, job) {
  const results = [], queue = [...items.entries()];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let next = queue.shift(); next; next = queue.shift()) results[next[0]] = await job(next[1]); }));
  return results;
}
const link = (value) => (typeof value === "string" && /^https?:\/\//i.test(value) ? value : null);
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

const answerOf = (each) => ({
  id: each.id, engine: each.engine, prompt: each.prompt, sample: each.sample?.index ?? 1, status: each.status, failure_reason: each.failure_reason ?? null,
  text: each.markdown ?? each.text ?? null,
  sources: each.citations === null || each.citations === undefined ? null : each.citations.filter((source) => link(source.url)).map(({ url, title, cited }) => ({ url, title: title ?? null, cited: cited ?? null })),
  searches: each.search_queries ?? null, captured_at: each.evidence?.captured_at ?? null,
});

const JOB_ANSWERS = 500, JOB_PROMPTS = 100; // The most one AskCrawl job takes. Longer lists are split into several.
const usd = (value) => String(Number(value.toFixed(6)));

/** What the run can cost at most, split into jobs. Free: nothing is asked. */
export async function plan(client, config) {
  const engines = config.engines.filter((each) => typeof each === "string"), size = Math.min(JOB_PROMPTS, Math.floor(JOB_ANSWERS / (engines.length * config.samples)));
  if (size < 1) throw new UserError(`${engines.length} platforms × ${config.samples} samples is more than ${JOB_ANSWERS} answers for one question. Use fewer of either.`);
  const jobs = [];
  for (let i = 0; i < config.prompts.length; i += size) {
    const request = { prompts: config.prompts.slice(i, i + size), engines, samples: config.samples, ...(config.country ? { country: config.country } : {}), ...(config.region ? { region: config.region } : {}) };
    jobs.push({ request, quote: await client.quote(request) });
  }
  return { jobs, answers: jobs.reduce((sum, each) => sum + each.quote.answers, 0), max: jobs.reduce((sum, each) => sum + Number(each.quote.max_charge), 0) };
}

/** Ask, and after `waitMs` take what has arrived. The job goes on: the same request later picks up the rest. */
async function askFor(client, request, waitMs) {
  let job = null;
  try {
    return await client.askMany({ ...request, timeoutMs: waitMs, onProgress: (now) => { job = now; request.onProgress(now); } });
  } catch (error) {
    if (!job || !/pending answers$/.test(error.message)) throw error;
    // The wait may have ended while failed answers were being collected again, in a job of their own: read from the first one.
    const first = await client.job(job.retry_of ?? job.id), answers = [], again = [];
    for await (const each of client.answers(first.id, { includeRetries: (first.retry_job_ids ?? []).length > 0 })) answers.push(each);
    for (const id of first.retry_job_ids ?? []) again.push(await client.job(id));
    return new Run(client, { jobs: [first, ...again], answers, retryError: null, demo: false });
  }
}

async function fromAskCrawl({ config, day, round, client, onNote, waitMs }) {
  const { jobs, answers: total, max } = await plan(client, config);
  onNote(`${total} answers on AskCrawl, at most $${usd(max)} (your limit: $${config.max_spend_usd}).`);
  if (max > Number(config.max_spend_usd) + 1e-9)
    throw new UserError(`This run could cost $${usd(max)}, more than the limit of $${config.max_spend_usd}. Nothing was sent. Raise max_spend_usd, or use fewer questions, platforms or samples.`);
  const left = new Map();
  let last = -1;
  const show = (index, job) => { left.set(index, job.counts.pending); const now = [...left.values()].reduce((sum, each) => sum + each, 0); if (now !== last) onNote(`  ${(last = now)} of ${total} still running`); };
  const runs = await Promise.all(jobs.map(({ request, quote }, i) => {
    left.set(i, quote.answers);
    // The same questions and settings on the same day give the same job: starting again after a crash picks it up and never charges twice.
    return askFor(client, { ...request, maxPrice: quote.max_charge, idempotencyKey: `avt-${digest(request)}-${day}-${round}`, onProgress: (job) => show(i, job) }, waitMs);
  }));
  const answers = runs.flatMap((run) => run.answers.map(answerOf)), byId = new Map(answers.map((each) => [each.id, each])), notes = [], names = new Map();
  const told = (what) => (error) => { notes.push(`${what}: ${error.message}`); onNote(`${what} is missing from this run: ${error.message}`); return null; };
  onNote("Reading the answers: who is recommended, and in which sentence.");
  const batches = [...Map.groupBy(runs.flatMap((run) => run.answered), (each) => each.job_id)].flatMap(([jobId, list]) => Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) => ({ jobId, answerIds: list.slice(i * BATCH, (i + 1) * BATCH).map((each) => each.id) })));
  const looked = pool(batches, (each) => client.judgments({ ...each, brands: [config.brand] })).catch(told("Recommended or only mentioned"));
  const named = pool(batches, (each) => client.recommendations(each)).then(() => Promise.all([...new Set(batches.map((each) => each.jobId))].map((jobId) => client.recommendations({ jobId })))).catch(told("Names the answers recommend"));
  for (const { answer_id: id, brands: [found] } of (await looked)?.flatMap((each) => each.answers) ?? []) {
    const each = byId.get(id);
    if (each && found) each.judgment = found.judgment ? { recommendation: found.judgment.recommendation, tone: found.judgment.tone, evidence: found.judgment.evidence?.text ?? null } : null;
  }
  for (const { name, count, engines } of (await named)?.flatMap((each) => each.summary) ?? []) {
    const row = names.get(name.toLowerCase()) ?? { name, count: 0, engines: [] };
    names.set(name.toLowerCase(), { ...row, count: row.count + count, engines: [...new Set([...row.engines, ...engines])] });
  }
  return { answers, notes, recommended: (await named) ? [...names.values()].sort((a, b) => b.count - a.count) : null, charged: usd(runs.reduce((sum, run) => sum + Number(run.charged), 0)), jobs: runs.map((run) => run.jobId) };
}

/** Text and sources from an OpenAI-compatible reply: Chat Completions or Responses. */
export function readReply(reply) {
  const parts = [], sources = [];
  const add = (url, title, cited) => {
    const ok = link(url);
    if (!ok) return;
    const same = sources.find((each) => each.url === ok);
    if (!same) sources.push({ url: ok, title: title ?? null, cited });
    else if (cited === true) same.cited = true;
  };
  const notes = (list) => { for (const each of list ?? []) { const from = each.url_citation ?? each; add(from.url, from.title, true); } };
  for (const item of Array.isArray(reply.output) ? reply.output : []) {
    for (const part of item.content ?? []) if (part.type === "output_text") { parts.push(part.text); notes(part.annotations); }
    for (const each of item.action?.sources ?? []) add(each.url, each.title, false);
  }
  const message = reply.choices?.[0]?.message;
  if (typeof message?.content === "string") parts.push(message.content);
  notes(message?.annotations);
  for (const each of reply.citations ?? []) typeof each === "string" ? add(each, null, null) : add(each?.url, each?.title, null);
  for (const each of reply.search_results ?? []) add(each.url, each.title, null);
  return { text: parts.join("\n").trim() || null, sources: sources.length > 0 ? sources : null };
}

async function askModel(engine, prompt, key, fetchImpl) {
  const path = engine.api === "responses" ? "/responses" : "/chat/completions";
  const body = { model: engine.model, ...(engine.api === "responses" ? { input: prompt } : { messages: [{ role: "user", content: prompt }] }), ...engine.body };
  let reason = "";
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    try {
      const response = await fetchImpl(`${engine.base_url}${path}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.ok) return readReply(await response.json());
      reason = `HTTP ${response.status}`;
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      // A timeout may already have been billed by that company, so it is not sent again.
      reason = error.name === "TimeoutError" ? "no reply in 3 minutes" : "no connection";
      if (error.name === "TimeoutError") break;
    }
    if (attempt < TRIES) await new Promise((done) => setTimeout(done, attempt * 2000));
  }
  return { error: reason };
}

async function fromModels({ config, engines, env, fetchImpl, onNote }) {
  const tasks = engines.flatMap((engine) => config.prompts.flatMap((prompt) => Array.from({ length: config.samples }, (_, i) => ({ engine, prompt, sample: i + 1 }))));
  onNote(`${tasks.length} answers from model APIs, billed by those companies.`);
  const answers = [];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let task = tasks.shift(); task; task = tasks.shift()) {
      const { engine, prompt, sample } = task;
      const reply = await askModel(engine, prompt, env[engine.key_env], fetchImpl);
      answers.push({ id: digest([engine.name, prompt, sample]), engine: engine.name, prompt, sample, status: reply.error ? "failed" : reply.text ? "answered" : "no_answer", failure_reason: reply.error ?? null, text: reply.text ?? null, sources: reply.sources ?? null, searches: null, captured_at: new Date().toISOString() });
    }
  }));
  return answers;
}

const LOOKS = { version: 1 };
export async function collect(config, { round = 1, env = process.env, now = new Date(), fetchImpl = fetch, client, onNote = () => {}, waitMs = 15 * 60_000 } = {}) {
  const hosted = config.engines.filter((each) => typeof each === "string"), models = config.engines.filter((each) => typeof each !== "string");
  const missing = models.map((each) => each.key_env).filter((name) => !env[name]);
  if (hosted.length > 0 && !client && !env.ASKCRAWL_API_KEY) missing.unshift("ASKCRAWL_API_KEY");
  if (missing.length > 0)
    throw new UserError(`Set ${[...new Set(missing)].join(" and ")} first.${missing.includes("ASKCRAWL_API_KEY") ? ` Create a key at ${KEYS_URL}` : ""}\nJust looking? npx ai-visibility-tracker demo needs no key.`);
  const day = now.toISOString().slice(0, 10);
  const asked = hosted.length === 0 ? null : await fromAskCrawl({ config, day, round, onNote, waitMs, client: client ?? new AskCrawl({ apiKey: env.ASKCRAWL_API_KEY, source: SOURCE, ...(env.ASKCRAWL_BASE_URL ? { baseUrl: env.ASKCRAWL_BASE_URL } : {}) }) });
  const answers = [...(asked?.answers ?? []), ...(models.length > 0 ? await fromModels({ config, engines: models, env, fetchImpl, onNote }) : [])];
  const order = new Map(config.engines.map((each, i) => [engineId(each), i])), asks = new Map(config.prompts.map((each, i) => [each, i]));
  answers.sort((a, b) => order.get(a.engine) - order.get(b.engine) || asks.get(a.prompt) - asks.get(b.prompt) || a.sample - b.sample);
  return {
    run: { ...LOOKS, id: round === 1 ? day : `${day}-${round}`, at: now.toISOString(), samples: config.samples, prompts: config.prompts, engines: config.engines.map(engineId), brand: config.brand, competitors: config.competitors, country: config.country, region: config.region, charged_usd: asked?.charged ?? null, askcrawl_jobs: asked?.jobs ?? [], recommended: asked?.recommended ?? null, notes: asked?.notes ?? [] },
    answers,
  };
}

/** Answers you already have, from any tool: a CSV or JSON Lines file with prompt, engine, text and, if known, sources. */
export function fromFile(source, name, config, now = new Date()) {
  const rows = /\.(jsonl|ndjson)$/i.test(name) ? source.split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line)) : /\.json$/i.test(name) ? JSON.parse(source) : parseCsv(source);
  const list = Array.isArray(rows) ? rows : (rows.answers ?? rows.data?.items);
  if (!Array.isArray(list) || list.length === 0) throw new UserError(`${name} has no answers`);
  const seen = new Map();
  const answers = list.map((row, i) => {
    const prompt = row.prompt?.trim(), engine = row.engine?.trim(), text = row.markdown ?? row.text ?? row.answer ?? null;
    if (!prompt || !engine) throw new UserError(`${name}, row ${i + 1}: prompt and engine are needed`);
    const sources = Array.isArray(row.citations) ? answerOf(row).sources
      : Array.isArray(row.sources) ? row.sources.map((each) => (typeof each === "string" ? { url: each, title: null, cited: null } : { url: each.url, title: each.title ?? null, cited: each.cited ?? null })).filter((each) => link(each.url))
      : typeof row.sources === "string" && row.sources.trim() ? row.sources.split(/\s+/).filter(link).map((url) => ({ url, title: null, cited: null })) : null;
    const key = JSON.stringify([prompt, engine]);
    seen.set(key, (seen.get(key) ?? 0) + 1);
    return { id: String(row.id || digest([i, prompt, engine])), engine, prompt, sample: seen.get(key), status: row.status || (text ? "answered" : "no_answer"), failure_reason: row.failure_reason || null, text: text || null, sources, searches: Array.isArray(row.search_queries) ? row.search_queries : null, captured_at: row.captured_at ?? row.evidence?.captured_at ?? null };
  });
  const day = now.toISOString().slice(0, 10), uniq = (key) => [...new Set(answers.map((each) => each[key]))];
  return { run: { ...LOOKS, id: `${day}-import`, at: now.toISOString(), samples: Math.max(...seen.values()), prompts: uniq("prompt"), engines: uniq("engine"), brand: config.brand, competitors: config.competitors, country: null, region: null, charged_usd: null, askcrawl_jobs: [], recommended: null, notes: [], imported_from: name.split("/").at(-1) }, answers };
}
