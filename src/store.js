// Runs are plain files: data/<date>/run.json and answers.jsonl. Easy to read, diff, back up and commit.
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

async function put(path, text) {
  // Write next to the file, then swap: a run cut off half way never leaves a broken file.
  await writeFile(`${path}.tmp`, text);
  await rename(`${path}.tmp`, path);
}

export async function save(folder, { run, answers }) {
  const target = join(folder, run.id);
  await mkdir(target, { recursive: true });
  await put(join(target, "answers.jsonl"), `${answers.map((each) => JSON.stringify(each)).join("\n")}\n`);
  await put(join(target, "run.json"), `${JSON.stringify(run, null, 2)}\n`); // Last: a folder with run.json is complete.
}

export async function readRun(folder, id) {
  const run = JSON.parse(await readFile(join(folder, id, "run.json"), "utf8"));
  const answers = (await readFile(join(folder, id, "answers.jsonl"), "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line));
  return { run, answers };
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
  return runs.sort((a, b) => (a.run.at < b.run.at ? -1 : a.run.at > b.run.at ? 1 : 0));
}
