# Which failed answers still need a retry?

[简体中文](README.zh-CN.md)

Use this AskCrawl example to check a saved batch against a retry quote before paying again. It reads local JSON and prints positions and a cost ceiling. Node.js 22+, no install, API key, network or purchase.

## Try it from this directory

```sh
node reconcile.mjs
```

In the synthetic exercise (clock fixed at 2025-01-15 10:02 UTC), 13 targets include one other project and one duplicate. Of 11 distinct gaps, positions 2 and 19 already have answers. Set aside 9 and 10 for a later quote.

```text
Quoted positions 7  [0, 1, 3, 5, 6, 12, 29]
Per quote cap USD 0.04405 · quotes 1
Same engines, all 24 rows at quoted rates · USD 0.1509
```

The estimate uses **only engines priced in this quote**, at the same unit rates. It excludes unpriced engines on both sides. A refusal (4) and no answer (7) are content gaps outside retry failures. Canceled rows stay separate.

## Check a saved batch

```sh
node demo.mjs > template.json
# Assemble a separate, private batch.json using the structure below.
node reconcile.mjs batch.json --json > report.json
node --test
```

Keep inputs outside version control. Replace all exercise data. Save response bodies as nested JSON objects, without headers. The template shows just the fields used. The outer file is your local record, with one original job per file.

| Field | What to supply |
| --- | --- |
| `scope` | Your original customer, project, job_id, tier and requested country and region (null for defaults). Match customer to `end_user`. If untagged, confirm ownership from your ledger and add `"untagged": true`. Project is always a local mapping. |
| `targets` | Your original gap list. Keep customer, project, job_id, position (zero-based), engine, prompt_index (one-based), prompt_id (nullable, repeats allowed) and sample.index/of. Preserve the original coordinates independently of the new quote. |
| `job` | Saved `GET /v1/jobs/{id}` for the original job, with counts and any `retry_job_ids`. |
| `pages` | Every page of `GET /v1/answers?job_id={id}&include_retries=true`. Record the request's job_id, include_retries and cursor (null first, then the previous page.next_cursor) alongside each `response`. Keep data.items and page through the terminal null cursor. |
| `quotes` | Optional array of saved retry quote responses with data.item. Compare only current alternatives for this batch. Set `budget_usd` to a decimal string with up to six fractional digits. |
| `receipt` | Use `"clear"` only after ruling out unresolved submissions. Otherwise use `"unknown"`. |

A replacement keeps its position and sample but has a new ID and belongs to a retry job. Each quote row must reference the **current** answer ID. Job counts describe the original attempt. The merged view cannot reconstruct superseded attempts or prove that a saved snapshot is still current.

## Read the result

- Exit 0 means `review` (check the whole quote manually) or `none` (no outstanding failures in this snapshot). The API takes the entire quoted set. Each actual retry job remains separate. Equivalent quotes share one ceiling. Never sum them.
- Exit 2 means stop. Omit `--json` for instructions. Retrieve missing pages, wait for pending rows or investigate mismatches. A failed row missing from the quote needs review. With no quote, use the failed positions to check a fresh one. Files use the system clock and the 15-minute quote window.
- For a lost receipt, check the original job's retry IDs and the job matching the submitted quote ID. Reconcile the same order before doing anything else. **Do not submit again.**

Only share the output after checking that counts, positions and amounts are appropriate to disclose. Balance, actual charges and customer receipt remain unknown. Check those against your ledger and delivery records.
