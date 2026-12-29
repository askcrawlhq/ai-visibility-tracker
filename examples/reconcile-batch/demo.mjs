// Synthetic projections of saved responses. No live prices or customer data.
import { pathToFileURL } from "node:url";

export const clock = "2025-01-15T10:02:00.000Z";
export function example() {
  const owner = { customer: "demo", project: "blue", job_id: "root" };
  const engines = ["alpha", "beta", "gamma", "delta", "epsilon"];
  const gaps = [0, 1, 2, 3, 5, 6, 9, 10, 12, 19, 29];
  const items = Array.from({ length: 30 }, (_, position) => {
    const retry = [2, 19].includes(position);
    const status = position === 4 ? "refused" : position === 7 ? "no_answer"
      : gaps.includes(position) && !retry ? "failed" : "answered";
    return {
      position, job_id: retry ? "child" : "root", id: (retry ? "new-" : "old-") + position,
      engine: engines[Math.floor(position / 3) % 5], sample: { index: position % 3 + 1, of: 3 },
      prompt_index: position < 15 ? 1 : 2, prompt_id: "shared",
      channel: { tier: "basic" }, conditions: { requested: { country: null, region: null } },
      status, failure_reason: status === "failed" ? "timeout" : null,
    };
  });
  const cell = ({ position, engine, sample, prompt_index, prompt_id }) =>
    ({ position, engine, sample: { ...sample }, prompt_index, prompt_id });
  const targets = gaps.map(p => ({ ...owner, ...cell(items[p]) }));
  targets.push({ ...targets[0], project: "green" }, structuredClone(targets[1]));
  const job = { code: "ok", data: { item: {
    id: "root", end_user: "demo", status: "partial", total: 30, retry_job_ids: ["child"],
    prompt_count: 2, samples: 3, engines: [...engines].sort(),
    counts: { answered: 17, no_answer: 1, refused: 1, failed: 11, pending: 0 },
  } } };
  const pages = [0, 20].map(start => ({
    job_id: "root", include_retries: true, cursor: start ? "cDE5" : null,
    response: { code: "ok", data: { items: items.slice(start, start + 20) },
      page: { next_cursor: start ? null : "cDE5", has_more: !start,
        returned: start ? 10 : 20, cursor_expires_at: null, hidden_answers: 0 } },
  }));
  const row = p => ({ ...cell(items[p]), answer_id: items[p].id });
  const price = engine => engine === "epsilon" ? "0.0064" : "0.00625";
  const quotes = [{ code: "ok", data: { item: {
    job_id: "root", quote_id: "offer-a", expires_at: "2025-01-15T10:15:00.000Z",
    currency: "USD", answers: 7, max_charge: "0.04405",
    rows: [0, 1, 3, 5, 6, 12, 29].map(p => ({ ...row(p), price: price(items[p].engine) })),
    unavailable_rows: [9, 10].map(row), unavailable_engines: ["delta"],
    engines: ["alpha", "beta", "gamma", "epsilon"].map(engine =>
      ({ engine, answers: engine === "gamma" ? 1 : 2, price: price(engine), available: true })),
  } } }];
  return { scope: { ...owner, tier: "basic", country: null, region: null },
    budget_usd: "0.05", receipt: "clear", targets, job, pages, quotes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(example(), null, 2));
