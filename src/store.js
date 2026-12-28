// Runs are plain files: data/<date>/run.json and answers.jsonl. Easy to read, diff, back up and commit.
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { stable } from "./evidence.js";
import { UserError } from "./config.js";

async function put(path, text) {
  // Write next to the file, then swap: a run cut off half way never leaves a broken file.
  await writeFile(`${path}.tmp`, text);
  await rename(`${path}.tmp`, path);
}

export async function save(folder, { run, answers }) {
  const target = join(folder, run.id);
  const prior = await readRun(folder, run.id).catch((error) => { if (error.code !== "ENOENT") throw error; });
  if (prior && (prior.run.account ?? null) !== (run.account ?? null)) throw new UserError("Cannot replace another account's run.");
  if (prior && run.imported_from) {
    if (stable(prior.run.plan) !== stable(run.plan)) throw new UserError("Batch ID reused with a different plan.");
    if (stable(prior.answers) === stable(answers)) return;
    const newer = new Map(answers.map((row) => [stable([row.job_id, row.id]), row]));
    for (const old of prior.answers) {
      const next = newer.get(stable([old.job_id, old.id]));
      if (next && stable(old) === stable(next)) continue;
      if (old.status === "pending" && next && next.status !== "pending" &&
          old.engine === next.engine && old.prompt === next.prompt && old.sample === next.sample) continue;
      throw new UserError("Batch ID reused for different answers. Check the export.");
    }
  }
  const sequence = (!run.imported_from ? prior?.run.sequence : null) ?? 1 + (await readRuns(folder)).reduce((n, item) => Math.max(n, item.run.sequence ?? 0), 0);
  await mkdir(target, { recursive: true });
  await put(join(target, "answers.jsonl"), `${answers.map((each) => JSON.stringify(each)).join("\n")}\n`);
  await put(join(target, "run.json"), `${JSON.stringify({ ...run, sequence }, null, 2)}\n`); // Last: a folder with run.json is complete.
}

export async function readRun(folder, id) {
  const run = JSON.parse(await readFile(join(folder, id, "run.json"), "utf8"));
  if (run.id !== id) throw new UserError("Saved batch ID differs from its folder name.");
  const answers = (await readFile(join(folder, id, "answers.jsonl"), "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line));
  return { run, answers };
}

// Assign only the batch owner. Keep the original answer lines intact.
export async function adopt(folder, runs, account) {
  for (const { run } of runs) {
    run.account = account;
    await put(join(folder, run.id, "run.json"), `${JSON.stringify(run, null, 2)}\n`);
  }
}

/** Every saved run, oldest first. */
export async function readRuns(folder) {
  let names;
  try {
    names = await readdir(folder, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const runs = [];
  for (const each of names) {
    if (!each.isDirectory()) continue;
    try {
      runs.push(await readRun(folder, each.name));
    } catch (error) {
      if (error.code !== "ENOENT") throw new Error(`Could not read ${join(folder, each.name)}: ${error.message}`);
    }
  }
  return runs.sort((a, b) => (a.run.at < b.run.at ? -1 : a.run.at > b.run.at ? 1 : (a.run.sequence ?? 0) - (b.run.sequence ?? 0) || a.run.id.localeCompare(b.run.id)));
}
