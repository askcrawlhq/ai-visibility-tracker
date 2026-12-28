// tracker.json: what to ask, whom to look for, how much a run may cost.
import { readFile } from "node:fs/promises";
import { nameClash } from "ai-visibility-stats";

export class UserError extends Error {}

const list = (value, what) => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new UserError(`${what} has to be a list`);
  return value;
};
const texts = (value, what) => list(value, what).map((each) => {
  if (typeof each !== "string" || each.trim() === "") throw new UserError(`${what} has an empty or non-text entry`);
  return each.trim();
});

function brand(value, what) {
  const given = typeof value === "string" ? { brand: value } : value;
  if (!given || typeof given.brand !== "string" || given.brand.trim() === "") throw new UserError(`${what} needs a name, such as "Acme" or { "brand": "Acme", "domains": ["acme.com"] }`);
  return { brand: given.brand.trim(), aliases: texts(given.aliases, `${what}.aliases`), exclude: texts(given.exclude, `${what}.exclude`), domains: texts(given.domains, `${what}.domains`) };
}

function engine(value) {
  if (typeof value === "string" && /^[a-z0-9_]+\.[a-z0-9_]+$/.test(value.trim())) return value.trim();
  if (typeof value === "string") throw new UserError(`"${value}" is not a platform ID. IDs look like chatgpt.web: https://www.askcrawl.com/engines/`);
  const { name, base_url, model, key_env, api = "chat", body = {} } = value ?? {};
  for (const [key, each] of Object.entries({ name, base_url, model, key_env }))
    if (typeof each !== "string" || each === "") throw new UserError(`A model API in "engines" needs ${key}`);
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base_url)) throw new UserError(`${name}: base_url has to start with https://`);
  if (!["chat", "responses"].includes(api)) throw new UserError(`${name}: api is "chat" or "responses"`);
  if (key_env === "ASKCRAWL_API_KEY") throw new UserError(`${name}: use a platform ID such as "chatgpt.web" for AskCrawl`);
  return { name, base_url: base_url.replace(/\/+$/, ""), model, key_env, api, body };
}

export const engineId = (each) => (typeof each === "string" ? each : each.name);

export function check(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new UserError("The settings file has to be a JSON object");
  const prompts = texts(raw.prompts, "prompts");
  if (prompts.length === 0) throw new UserError('Add at least one question to "prompts"');
  if (new Set(prompts).size < prompts.length) throw new UserError("The same question is in prompts twice");
  const engines = list(raw.engines, "engines").map(engine);
  if (engines.length === 0) throw new UserError('Add at least one platform to "engines", such as "chatgpt.web"');
  const ids = engines.map(engineId);
  if (new Set(ids).size < ids.length) throw new UserError("The same platform is in engines twice");
  const samples = raw.samples ?? 3;
  if (!Number.isInteger(samples) || samples < 1 || samples > 100) throw new UserError("samples has to be a whole number from 1 to 100");
  const max = String(raw.max_spend_usd ?? "1.00");
  if (!/^\d+(\.\d+)?$/.test(max)) throw new UserError('max_spend_usd has to be an amount, such as "1.00"');
  const language = raw.language ?? "en";
  if (!["en", "zh"].includes(language)) throw new UserError('language is "en" or "zh"');
  if (raw.account != null && (typeof raw.account !== "string" || !raw.account.trim())) throw new UserError("account needs a stable, nonempty identifier");
  const config = {
    account: raw.account?.trim() ?? null,
    brand: brand(raw.brand, "brand"), competitors: list(raw.competitors, "competitors").map((each, i) => brand(each, `competitors[${i}]`)),
    prompts, engines, samples, max_spend_usd: max, language, country: raw.country ?? null, region: raw.region ?? null,
  };
  const clash = nameClash([config.brand, ...config.competitors]);
  if (clash) throw new UserError(`"${clash.second.name}" is used for two brands. Give each name to one brand only`);
  return config;
}

export async function load(path) {
  let source;
  try {
    source = await readFile(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") throw new UserError(`No ${path} here. Make one: npx ai-visibility-tracker init "Your brand" --category "what you sell"`);
    throw error;
  }
  try {
    return check(JSON.parse(source));
  } catch (error) {
    if (error instanceof SyntaxError) throw new UserError(`${path} is not valid JSON: ${error.message}`);
    throw error instanceof UserError ? new UserError(`${path}: ${error.message}`) : error;
  }
}
