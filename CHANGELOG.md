# Changelog

## 0.2.1 (2026-12-29)

The weekly workflow uploads a report only when that run wrote one. Before, a run that stopped early could attach last week's files. To update an existing workflow, copy the `collect` step and the upload condition from [`templates/ai-visibility.yml`](templates/ai-visibility.yml).

每周自动跑的那份流程，只有这次真写出新报告才会上传。以前中途停下的那次，可能把上周的报告当成本周的附上。已经在用的，照 [`templates/ai-visibility.yml`](templates/ai-visibility.yml) 换掉 `collect` 那一步和上传条件。

## 0.2.0 (2026-12-29)

- Quote and collect the same questions. The Chinese first run uses only the first three. The English and Chinese guides each assume a separate unused trial. A full Chinese run requires paid credit.

- Check alias changes before assigning older batches. Weekly checkouts retain the generated account. Imported plans follow the assigned questions on each platform, including missing slots. Drop alerts exit 1 when more than 20% of positions cannot pair. Model requests rejected by the provider can resume without restarting web jobs.

- Compare older exports offline before changing versions. See [migration instructions](README.md#upgrading-from-012).
- The bundled demos and screenshots now use fictional headphone brands and synthetic rows. The dates and platform labels illustrate a saved report. They do not describe real results. Confirmed recommendations use all answers with text as the denominator. Unknown judgments are shown separately.
- Changes and trends now weight paired questions equally. A missing answer or replacement removes its position. Unconfirmed exits stay visible when comparing a requested region. Import shows the selected batch even at identical timestamps. Same-day retrieval keeps original job IDs and model successes.

- Recompute older reports from the original rows. A confirmed citation needs an explicit true flag. The known-use denominator includes confirmed and search-only answers with matching pages. Answers with unknown use are shown separately.
- Repeated imports preserve a single batch. The comparison requires matching account, date order, sample and collection conditions. The bundled v1 samples open with no change verdict. Missing past conditions cannot be recovered from a percentage.
- Counts use actual records. Intervals on unequal samples appear with the prompt-weighted rate only. Manual recommendations retain their evidence. Conflicting page flags need review.
- 包内中英文演示和配图改用合成数据。核对旧报告时，请用原始行重算。只有明确引用和仅列为搜索结果的回答计入用途已知的分母，用途未知另列。

## 0.1.2

`verify` no longer prints an empty headline when no answer could be collected.

## 0.1.1

Clearer introduction in English and Chinese. No change to the commands.

## 0.1.0

First release: `demo`, `init`, `run`, `verify`, `import` and `report`; reports in English and Chinese; a weekly GitHub Actions workflow; a skill for Claude Code and Codex.
