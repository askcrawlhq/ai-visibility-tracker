// Getting the answers. Platform IDs such as "chatgpt.web" go to AskCrawl, which asks the real website or app.
// Entries with a base_url go to that company's own model API (OpenAI-compatible), with your key for it.
import { setTimeout as sleep } from "node:timers/promises";
import { createHash } from "node:crypto";
import { AskCrawl, Run } from "askcrawl";
import { UserError, engineId } from "./config.js";
import { answered, stable, uniqueAnswers } from "./evidence.js";
import { parseCsv } from "./csv.js";

export const SOURCE = "ai-visibility-tracker";
export const KEYS_URL = "https://www.askcrawl.com/console/keys/?utm_source=ai-visibility-tracker";
const TIMEOUT_MS = 180_000, AT_ONCE = 4;
const BATCH = 20; // The most answers one judgment request takes.
/** Run a job for every item, a few at a time, results in order. */
async function pool(items, job) {
  const results = [], queue = [...items.entries()];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let next = queue.shift(); next; next = queue.shift()) results[next[0]] = await job(next[1]); }));
  return results;
}
const link = (value) => (typeof value === "string" && /^https?:\/\//i.test(value) ? value : null);
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

function cards(row) {
  const list = row.citations !== undefined ? row.citations : row.sources;
  if (typeof list === "string" && list.trim()) return cards({ sources: list.split(/\s+/) });
  if (!Array.isArray(list)) return null;
  const sources = list.map((card) => typeof card === "string" ? { url: card } : card)
    .filter((card) => link(card?.url)).map(({ url, title, cited, article_id }) =>
      ({ url, title: title ?? null, cited: typeof cited === "boolean" ? cited : null, ...(article_id ? { article_id } : {}) }));
  return list.length && !sources.length ? null : sources;
}

function answerOf(row, brand) {
  const target = Array.isArray(row.brands) && row.brands.find((item) => item?.brand === brand);
  const mentioned = "mentioned" in row ? row.mentioned : target?.mentioned;
  const text = [row.text, row.markdown, row.answer].find((x) => typeof x === "string" && x.trim()) ?? null;
  const status = row.status || (text ? "answered" : "no_answer");
  return {
    id: row.id, engine: row.engine, prompt: row.prompt, prompt_id: row.prompt_id || null, prompt_index: row.prompt_index ?? null,
    sample: Number(row.sample?.index ?? row.sample) || null, samples: Number(row.sample?.of ?? row.samples) || null,
    status: status === "answered" && !text ? "no_answer" : status, failure_reason: row.failure_reason || null, text,
    sources: cards(row), searches: row.search_queries ?? row.searches ?? null, captured_at: row.captured_at ?? row.evidence?.captured_at ?? null,
    conditions: row.conditions ?? null, channel: row.channel ?? null, country: row.country ?? null, region: row.region ?? null,
    mode: row.mode ?? null, tier: row.tier ?? row.channel?.tier ?? null, thinking: row.thinking ?? row.conditions?.thinking ?? null,
    evidence: row.evidence ?? null, mentioned: typeof mentioned === "boolean" ? mentioned : null,
    judgment: row.judgment ?? row.recommendation ?? target?.judgment ?? null, evidence_text: row.evidence_text ?? row.reason ?? null,
    retry_of: row.retry_of ?? null, job_id: row.job_id ?? null,
  };
}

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
    return retrieve(client, job.retry_of ?? job.id);
  }
}

async function retrieve(client, id) {
  const first = await client.job(id), jobs = [first], answers = [];
  for (const retry of first.retry_job_ids ?? []) jobs.push(await client.job(retry));
  for await (const each of client.answers(id, { includeRetries: jobs.length > 1 })) answers.push(each);
  return new Run(client, { jobs, answers, retryError: null, demo: false });
}

async function startJobs({ config, day, round, client, onNote, waitMs }) {
  const { jobs, answers: total, max } = await plan(client, config);
  onNote(`${total} answers on AskCrawl, at most $${usd(max)} (your limit: $${config.max_spend_usd}).`);
  if (max > Number(config.max_spend_usd) + 1e-9)
    throw new UserError(`This run could cost $${usd(max)}, more than the limit of $${config.max_spend_usd}. Nothing was sent. Raise max_spend_usd, or use fewer questions, platforms or samples.`);
  const left = new Map();
  let last = -1;
  const show = (index, job) => { left.set(index, job.counts.pending); const now = [...left.values()].reduce((sum, each) => sum + each, 0); if (now !== last) onNote(`  ${(last = now)} of ${total} still running`); };
  return Promise.all(jobs.map(({ request, quote }, i) => {
    left.set(i, quote.answers);
    // The same questions and settings on the same day give the same job: starting again after a crash picks it up and never charges twice.
    return askFor(client, { ...request, maxPrice: quote.max_charge, idempotencyKey: `avt-${digest(config.account ? [config.account, request] : request)}-${day}-${round}`, onProgress: (job) => show(i, job) }, waitMs);
  }));
}

async function fromAskCrawl(options) {
  const { config, client, onNote, resume } = options;
  if (resume && !resume.run.askcrawl_jobs?.length) throw new UserError("Missing saved job ID. Check the original task before starting a new run.");
  if (resume) onNote("Retrieving saved AskCrawl jobs. No new collection request.");
  const runs = resume ? await Promise.all(resume.run.askcrawl_jobs.map((id) => retrieve(client, id))) : await startJobs(options);
  const answers = runs.flatMap((run) => run.answers.map((row) => ({ ...answerOf(row), retry_of: row.job_id && row.job_id !== run.jobId ? run.jobId : null }))), byId = new Map(answers.map((each) => [each.id, each])), notes = [], names = new Map();
  // The SDK returns a replacement for a failed slot. Keep its original evidence alongside it.
  for (const run of runs.filter((r) => r.jobs.length > 1)) {
    for await (const original of client.answers(run.jobId)) {
      if (original.status !== "failed") continue;
      const retry = answers.find((row) => row.retry_of === run.jobId && row.engine === original.engine &&
        row.prompt === original.prompt && row.sample === original.sample.index);
      if (retry) retry.original = answerOf(original);
    }
  }
  const told = (what) => (error) => { notes.push(`${what}: ${error.message}`); onNote(`${what} is missing from this run: ${error.message}`); return null; };
  onNote("Reading the answers: who is recommended, and in which sentence.");
  const batches = [...Map.groupBy(runs.flatMap((run) => run.answered), (each) => each.job_id)].flatMap(([jobId, list]) => Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) => ({ jobId, answerIds: list.slice(i * BATCH, (i + 1) * BATCH).map((each) => each.id) })));
  const looked = pool(batches, (each) => client.judgments({ ...each, brands: [config.brand] })).catch(told("Recommended or only mentioned"));
  const named = pool(batches, (each) => client.recommendations(each)).then(() => Promise.all([...new Set(batches.map((each) => each.jobId))].map((jobId) => client.recommendations({ jobId })))).catch(told("Names the answers recommend"));
  for (const { answer_id: id, brands: [found] } of (await looked)?.flatMap((each) => each.answers) ?? []) {
    const each = byId.get(id);
    if (each && found) {
      each.mentioned = found.mentioned ?? null;
      each.judgment = found.judgment ?? null;
    }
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
  let refused = false;
  const add = (url, title, cited) => {
    const ok = link(url);
    if (!ok) return;
    const same = sources.find((each) => each.url === ok);
    if (!same) sources.push({ url: ok, title: title ?? null, cited });
    else if (cited === true) same.cited = true;
  };
  const notes = (list) => { for (const each of list ?? []) { const from = each.url_citation ?? each; add(from.url, from.title, true); } };
  for (const item of Array.isArray(reply.output) ? reply.output : []) {
    for (const part of item.content ?? []) {
      if (part.type === "output_text") { parts.push(part.text); notes(part.annotations); }
      if (part.type === "refusal") { refused = true; parts.push(part.refusal); }
    }
    for (const each of item.action?.sources ?? []) add(each.url, each.title, false);
  }
  const message = reply.choices?.[0]?.message;
  if (message?.refusal) { refused = true; parts.push(message.refusal); }
  if (typeof message?.content === "string") parts.push(message.content);
  notes(message?.annotations);
  for (const each of reply.citations ?? []) typeof each === "string" ? add(each, null, null) : add(each?.url, each?.title, null);
  for (const each of reply.search_results ?? []) add(each.url, each.title, null);
  return { ...(refused ? { refused } : {}), text: parts.join("\n").trim() || null, sources: sources.length > 0 ? sources : null };
}

async function askModel(engine, prompt, key, fetchImpl) {
  const path = engine.api === "responses" ? "/responses" : "/chat/completions";
  const body = { model: engine.model, ...(engine.api === "responses" ? { input: prompt } : { messages: [{ role: "user", content: prompt }] }), ...engine.body };
  try {
    const response = await fetchImpl(`${engine.base_url}${path}`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.ok) return readReply(await response.json());
    // A definite request rejection can be resubmitted on the next run. Never retry ambiguous delivery.
    const detail = await response.json().catch(() => null);
    const rejected = [400, 401, 403, 404, 422, 429].includes(response.status) &&
      detail !== null && typeof detail === "object" && !Array.isArray(detail) &&
      [detail, detail.error].every((v) => !v || (
        ["charged", "billed", "accepted", "received", "processed"].every((k) => !Object.hasOwn(v, k) || v[k] === false) &&
        !["usage", "billing", "charge", "cost", "delivery", "choices", "output"].some((k) => Object.hasOwn(v, k))));
    const after = response.headers.get("retry-after");
    const until = /^\d+$/.test(after) ? Date.now() + Number(after) * 1000 : Date.parse(after);
    const retryAt = response.status === 429 ? (Number.isFinite(until) ? until : Date.now() + 1000) : null;
    return { error: `HTTP ${response.status}`, rejected, retryAt };
  } catch (error) {
    return { error: error.name === "TimeoutError" ? "no reply in 3 minutes" : "delivery or charge unknown" };
  }
}

const modelMode = (model) => digest([model.api, model.model, model.base_url, model.body]);

function modelTasks(config, models, resume) {
  const todo = [], saved = [];
  for (const engine of models) for (const prompt of config.prompts) for (let sample = 1; sample <= config.samples; sample++) {
    const prior = resume?.answers.find((row) => row.engine === engine.name && row.prompt === prompt && row.sample === sample);
    const replace = prior?.status === "failed" && prior.rejected === true;
    if (resume && (!prior || (!replace && prior.mode !== modelMode(engine))))
      throw new UserError("Model settings or saved positions differ. Check the original task. No new model request was sent.");
    if (prior && !replace) saved.push(prior);
    else todo.push({ engine, prompt, sample, prior });
  }
  return { todo, saved };
}

// Respect provider cooldowns across workers and invocations. Only a clear 429 gets a second
// attempt in this command. Other definite rejections wait for an explicit same-day run.
async function requestModels(tasks, { env, fetchImpl, waitMs, onNote }) {
  let budget = Math.min(waitMs, 5000);
  for (const group of Map.groupBy(tasks, ({ engine }) => engine.base_url).values()) {
    let until = Math.max(...group.map(({ prior }) => prior?.retry_at ?? 0));
    const queue = [...group];
    while (queue.length) {
      const delay = Math.max(0, until - Date.now());
      if (delay > budget) {
        for (const { row, prior, retried } of queue) {
          if (prior && !retried) {
            for (const key of Object.keys(row)) delete row[key];
            Object.assign(row, prior);
          } else if (!retried) Object.assign(row, { rejected: true, failure_reason: "not sent during provider cooldown", unsent: true });
          row.retry_at = until;
        }
        onNote(`Provider cooldown. ${queue.length} model positions deferred. Run again after Retry-After expires.`);
        break;
      }
      if (delay > 0) {
        budget -= delay;
        await sleep(delay);
      }
      await Promise.all(queue.splice(0, AT_ONCE).map(async (task) => {
        const { engine, prompt, row } = task;
        if (task.retried) {
          const original = row.original ?? { ...row };
          Object.assign(row, { retry_of: original.id, original, id: digest([row.id, "retry"]) });
        }
        const reply = await askModel(engine, prompt, env[engine.key_env], fetchImpl);
        Object.assign(row, { status: reply.error ? "failed" : reply.refused ? "refused" : reply.text ? "answered" : "no_answer",
          failure_reason: reply.error ?? null, rejected: reply.rejected === true, text: reply.text ?? null,
          sources: reply.sources ?? null, captured_at: new Date().toISOString(), retry_at: reply.retryAt ?? null });
        if (reply.retryAt != null) {
          until = Math.max(until, reply.retryAt);
          if (reply.rejected && !task.retried) queue.push({ ...task, retried: true });
        }
      }));
    }
  }
}

const LOOKS = { version: 2 };
export async function collect(config, { round = 1, resume, checkpoint, env = process.env, now = new Date(), fetchImpl = fetch, client, onNote = () => {}, waitMs = 15 * 60_000 } = {}) {
  const hosted = config.engines.filter((each) => typeof each === "string"), models = config.engines.filter((each) => typeof each !== "string");
  const { todo, saved } = modelTasks(config, models, resume);
  const missing = todo.map(({ engine }) => engine.key_env).filter((name) => !env[name]);
  if (hosted.length > 0 && !client && !env.ASKCRAWL_API_KEY) missing.unshift("ASKCRAWL_API_KEY");
  if (missing.length > 0)
    throw new UserError(`Set ${[...new Set(missing)].join(" and ")} first.${missing.includes("ASKCRAWL_API_KEY") ? ` Create a key at ${KEYS_URL}` : ""}\nJust looking? npx ai-visibility-tracker demo needs no key.`);
  const day = now.toISOString().slice(0, 10);
  const asked = hosted.length === 0 ? null : await fromAskCrawl({ config, day, round, resume, onNote, waitMs, client: client ?? new AskCrawl({ apiKey: env.ASKCRAWL_API_KEY, source: SOURCE, ...(env.ASKCRAWL_BASE_URL ? { baseUrl: env.ASKCRAWL_BASE_URL } : {}) }) });
  const pending = todo.map(({ engine, prompt, sample, prior }) => ({
    id: digest([engine.name, prompt, sample, prior?.id]), engine: engine.name, prompt, sample, tier: "model", mode: modelMode(engine),
    status: "failed", failure_reason: "delivery or charge unknown", text: null, sources: null, searches: null, captured_at: null,
    ...(prior && !prior.unsent ? { retry_of: prior.original?.id ?? prior.id, original: prior.original ?? prior } : {}),
  }));
  const answers = [...(asked?.answers ?? []), ...saved, ...pending];
  for (const row of answers) {
    row.account = config.account;
    row.samples ??= config.samples;
  }
  const order = new Map(config.engines.map((each, i) => [engineId(each), i])), asks = new Map(config.prompts.map((each, i) => [each, i]));
  answers.sort((a, b) => order.get(a.engine) - order.get(b.engine) || asks.get(a.prompt) - asks.get(b.prompt) || a.sample - b.sample);
  const result = {
    run: { ...LOOKS, account: config.account, id: round === 1 ? day : `${day}-${round}`, at: resume?.run.at ?? now.toISOString(), samples: config.samples, prompts: config.prompts, engines: config.engines.map(engineId), brand: config.brand, competitors: config.competitors, country: config.country, region: config.region, charged_usd: asked?.charged ?? null, askcrawl_jobs: asked?.jobs ?? [], recommended: asked?.recommended ?? null, notes: asked?.notes ?? [] },
    answers,
  };
  if (saved.length) onNote(`Reusing ${saved.length} model results. Check uncertain requests with your provider before asking again.`);
  if (todo.length) {
    onNote(`${todo.length} ${resume ? "replacement" : "new"} model requests, billed separately by your provider. A rejected HTTP 429 may retry once after the provider delay.`);
    // Save uncertain slots before sending. An interruption cannot turn them into automatic retries.
    await checkpoint?.(result);
    await requestModels(todo.map((task, i) => ({ ...task, row: pending[i] })), { env, fetchImpl, waitMs, onNote });
    const rejected = pending.filter((row) => row.rejected).length;
    if (rejected) onNote(`${rejected} model positions unaccepted. Check settings and cooldowns, then run again today to fill only these positions. Provider charges may apply.`);
  }
  return result;
}

// A JSON export can include the complete schedule, even positions with no returned row.
function importPlan(rows) {
  let list = rows.plan;
  if (list == null && Array.isArray(rows.prompts) && Array.isArray(rows.engines) && rows.samples != null)
    list = rows.prompts.flatMap((prompt) => rows.engines.map((engine) => ({ prompt, engine, samples: rows.samples })));
  if (list == null) return null;
  if (!Array.isArray(list) || !list.length) throw new UserError("Supply the planned questions, platforms and samples.");
  const plan = new Map();
  for (const item of list) {
    const prompt = typeof item?.prompt === "string" && item.prompt.trim();
    const engine = typeof item?.engine === "string" && item.engine.trim(), samples = item?.samples;
    const key = stable([prompt, engine]);
    if (!prompt || !engine || !Number.isSafeInteger(samples) || samples < 1 || plan.has(key))
      throw new UserError("Each planned question and platform needs one positive sample count.");
    plan.set(key, { prompt, engine, samples });
  }
  return plan;
}

/** Answers you already have, from any tool: a CSV or JSON Lines file with prompt, engine, text and, if known, sources. */
export function fromFile(source, name, config, now = new Date()) {
  const rows = /\.(jsonl|ndjson)$/i.test(name) ? source.split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line)) : /\.json$/i.test(name) ? JSON.parse(source) : parseCsv(source);
  const list = Array.isArray(rows) ? rows : (rows.answers ?? rows.data?.items);
  if (!Array.isArray(list) || list.length === 0) throw new UserError(`${name} has no answers`);
  const schedule = importPlan(rows);
  const account = config.account ?? rows.account ?? null;
  if (rows.account && config.account && config.account !== rows.account) throw new UserError("Different batch account. Check your settings.");
  const answers = uniqueAnswers(list.map((row, i) => {
    const prompt = String(row.prompt ?? "").trim(), engine = row.engine?.trim();
    if (!prompt || !engine) throw new UserError(`${name}, row ${i + 1}: prompt and engine are needed`);
    const owner = row.account ?? row.customer_id ?? account;
    if (row.customer_id && row.customer_id !== owner) throw new UserError("Different customer IDs in one row.");
    if (account && account !== owner) throw new UserError("Different account. Check your settings.");
    const value = { ...answerOf(row, config.brand.brand), account: owner, prompt, engine, batch: row.batch_id || rows.batch_id || null };
    if (schedule) {
      const entry = schedule.get(stable([prompt, engine]));
      if (!entry || (value.samples != null && entry.samples !== value.samples) || value.sample > entry.samples)
        throw new UserError("An answer does not match the supplied plan.");
      value.samples = entry.samples;
    } else if (value.samples == null && Number.isSafeInteger(rows.samples) && rows.samples > 0) value.samples = rows.samples;
    if (value.captured_at && !Number.isFinite(Date.parse(value.captured_at))) throw new UserError("Invalid capture time");
    return { ...value, id: String(row.id == null || row.id === "" ? digest(stable(value)) : row.id) };
  }));
  const uniq = (key) => [...new Set(answers.map((row) => row[key]))];
  if (uniq("batch").length > 1) throw new UserError("Import one batch at a time.");
  answers.sort((a, b) => a.engine.localeCompare(b.engine) || a.prompt.localeCompare(b.prompt) || a.sample - b.sample || a.id.localeCompare(b.id));
  const valid = answers.filter(answered);
  const dates = valid.map((row) => row.captured_at).filter(Boolean).sort();
  const date = Array.isArray(rows) ? null : rows.at;
  const period = date ?? dates[0] ?? null;
  if (period && !Number.isFinite(Date.parse(period))) throw new UserError("Invalid batch time");
  const at = period ? new Date(period).toISOString() : now.toISOString();
  const identity = digest(stable([answers[0].account, answers[0].batch ?? answers, period]));
  const common = (key) => uniq(key).length === 1 ? answers[0][key] : null;
  return {
    run: { ...LOOKS, id: `${period ? at.slice(0, 10) : "undated"}-import-${identity}`, at, dated: !!date || (dates.length > 0 && dates.length === valid.length), account: answers[0].account,
      ...(schedule ? { plan: [...schedule.values()].sort((a, b) => a.engine.localeCompare(b.engine) || a.prompt.localeCompare(b.prompt)) } : {}),
      samples: common("samples"), prompts: uniq("prompt"), engines: uniq("engine"), brand: config.brand, competitors: config.competitors,
      country: common("country"), region: common("region"), charged_usd: null, askcrawl_jobs: [], recommended: null, notes: [], imported_from: name.split("/").at(-1) },
    answers,
  };
}
