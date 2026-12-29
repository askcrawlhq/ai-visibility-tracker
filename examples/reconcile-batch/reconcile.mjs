import { readFileSync } from "node:fs";
import { audit } from "./audit.mjs";
import { clock, example } from "./demo.mjs";

const actions = {
  input: ["Check the JSON file and arguments.", "请检查 JSON 文件和命令参数。"],
  receipt: ["Check the same order and its receipt. Do not resubmit.", "先查同一订单和回执，切勿重交。"],
  owner: ["Verify customer, project, original job and collection settings.", "请核客户、项目、原任务和采集条件。"],
  pages: ["Retrieve every visible merged page again with full access.", "请用完整权限从第一页重新取回合并结果。"],
  wait: ["Wait for completion, then refresh the job and all pages.", "请等任务结束，再更新任务和全部分页。"],
  cell: ["Check input rows, engines and sample numbers against the original.", "请核原输入序号、入口和采样序号。"],
  unknown: ["Unknown outcome or inconsistent counts. Review the job.", "结果未明或统计冲突，请复核原单。"],
  targets: ["Check the original target list for conflicting positions.", "请复核原清单和位置冲突。"],
  quote: ["Check the saved quote for this original job or get a fresh one.", "请核原任务的报价或重新报价。"],
  missing: ["Match outstanding failures to a fresh retry quote.", "请用新报价逐行核对剩余失败项。"],
  range: ["Rows or rates differ. Review the full scope before re-quoting.", "行集或价格不符，先核整组范围再重新报价。"],
  amount: ["Check USD amounts, unit prices and totals.", "请核美元金额、单价和合计。"],
  expiry: ["Check the clock and get a fresh quote.", "请检查时钟并重新报价。"],
  budget: ["Over budget. Stop and review the whole quote.", "超出预算，停下复核整份报价。"],
  none: ["No outstanding failures to quote. Review any content gaps.", "无待报价的失败项，请另核内容缺口。"],
  review: ["Review the entire quote and existing orders. No order placed.", "请人工核对整份报价和已有订单。本工具未下单。"],
};

function print(r, zh) {
  const say = (en, cn) => zh ? cn : en;
  const list = a => a.length + (a.length ? "  [" + a.join(", ") + "]" : "");
  console.log(r.demo ? say("EXERCISE · fixed clock ", "合成练习 · 固定时钟 ") + clock
    : say("Offline check · saved files", "离线核对 · 已保存文件"));
  const t = r.targets;
  if (t) {
    console.log(say("Input", "清单"), t.input, say("· outside", "· 范围外"), t.excluded,
      say("· duplicates", "· 重复"), t.duplicates, say("· targets", "· 目标"), t.unique);
    console.log(say("Targets answered", "目标中已回答"), list(t.answered));
    console.log(say("Whole job · retry jobs", "全任务 · 已有补单"), r.retry_jobs);
    console.log(say("Refused", "拒答"), list(r.refused), say("· no answer", "· 无回答"), list(r.no_answer));
    console.log(say("Canceled", "取消"), list(r.canceled), say("· failed", "· 失败"), list(r.failed));
  }
  if (r.quoted) {
    console.log(say("Unavailable", "暂不可补"), list(r.unavailable));
    console.log(say("Quoted positions", "报价位置"), list(r.quoted));
    console.log(say("Per quote cap", "单份上限"), "USD", r.max_usd, say("· quotes", "· 报价份数"), r.quotes);
    console.log(say("Same engines, all", "按报价单价整跑相同入口"), r.comparison_rows,
      say("rows at quoted rates", "行"), "· USD", r.comparison_usd);
  }
  console.log(say("Balance, actual charge and delivery unknown.", "可用额、实扣和客户收讫均未知。"));
  console.log(actions[r.action][Number(zh)]);
}

const args = process.argv.slice(2);
const files = args.filter(a => !["--json", "--zh"].includes(a));
const demo = !files.length;
let result;
try {
  if (files.length > 1 || files[0]?.startsWith("-")) throw new Error();
  result = demo ? audit(example(), Date.parse(clock)) : audit(JSON.parse(readFileSync(files[0], "utf8")));
} catch {
  result = audit(null);
}
const report = { demo, ...(demo ? { exercise_clock: clock } : {}), ...result };
if (args.includes("--json")) console.log(JSON.stringify(report, null, 2));
else print(report, args.includes("--zh"));
if (!["none", "review"].includes(report.action)) process.exitCode = 2;
