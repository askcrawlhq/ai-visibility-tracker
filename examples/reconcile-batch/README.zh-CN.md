# 上次失败的回答，还有几条要补？

[English](README.md)

用 AskCrawl 已保存的任务、回答和补单报价，离线核出哪些位置已经拿到、哪些暂时补不了、这一组最多花多少。Node.js 22 及以上，在当前目录运行。无需安装或 Key，不联网、不下单。

## 先试一遍

```sh
node reconcile.mjs --zh
```

合成练习的时钟固定在 2025 年 1 月 15 日 10:02 UTC。清单 13 行，隔离其他项目 1 行、去重 1 行。11 个缺项里，位置 2、19 已有回答，9、10 等下一次报价。

```text
报价位置 7  [0, 1, 3, 5, 6, 12, 29]
单份上限 USD 0.04405 · 报价份数 1
按报价单价整跑相同入口 24 行 · USD 0.1509
```

整跑估算只算**这份报价里有价的入口**，两边按相同单价比较，暂不可补的入口不计入差额。全任务另有位置 4 拒答、7 无回答，算内容缺口。用户取消也单列。

## 换成自己的文件

```sh
node demo.mjs > template.json
node reconcile.mjs batch.json --zh
node reconcile.mjs batch.json --json > report.json
node --test
```

参考模板另建私有的 `batch.json`，每个原任务一份，全部替换为自己保存的数据。输入文件留在仓库外。表中外层字段由你在本地整理，回包直接嵌入 JSON 对象，无需请求头。模板只展示核对用的字段。

| 字段 | 从哪里取 |
| --- | --- |
| `scope` | 原批次的 customer、project、job_id、tier、请求的 country 和 region（默认均填 null）。customer 对应原任务 end_user。没标客户时，先从自己的台账核实归属，再加 `"untagged": true`。项目归属始终由本地台账提供。 |
| `targets` | 原缺项清单，每行保留 customer、project、job_id、position（从 0 起）、engine、prompt_index（从 1 起）、prompt_id（可空、可重复）和 sample.index/of。不要拿新报价倒填。 |
| `job` | 原任务 `GET /v1/jobs/{id}` 回包，保留 counts 和已有的 retry_job_ids。 |
| `pages` | 原任务 `GET /v1/answers?job_id={id}&include_retries=true` 的所有分页。每页记下请求的 job_id、include_retries 和 cursor（首填 null，后续填上页 page.next_cursor）。完整回包放入 response，保留 data.items 和 page，直到末页游标为空。 |
| `quotes` | 可省略。同一批次当前待比较的补单报价回包数组，保留 data.item。另填 `budget_usd`，用最多六位小数的美元字符串。 |
| `receipt` | 确认没有回执未决的提交才填 `"clear"`，存疑填 `"unknown"`。 |

补单保留原位置和采样序号，回答编号和所属任务会变。报价行的 answer_id 要对上**当前位置最新回答的 id**。原任务 counts 只算首次采集。合并页无法还原被覆盖的历次尝试，文件保存后也可能有新变化。

## 看结果再决定

- 退出码 0。看到 `review` 时人工核整份报价，接口一次处理报价里的整组，不能任选几行。等价报价只看一份上限，实际补单逐单保留。`none` 表示这份快照没有待核的失败项。
- 退出码 2。先停下，去掉 `--json` 看下一步。缺页就重新取全，未结束就等，报价漏掉失败项需人工核查。没有报价时可先看失败位置，再对新报价。自带文件按系统时间核验 15 分钟有效期。
- 回执丢失时，先查原任务的补单列表，再查与当次报价编号相同的任务，核清同一订单。**切勿重交。**

带走报告前确认条数、位置和金额可以分享。可用额、实扣和客户收讫均未知，另查账单和交付记录。
