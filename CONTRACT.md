# 数据与接口约定

> 本文件把主路径上流动的数据固定下来，方便后续把「临时假实现」替换成真实实现时不改坏上下游。
> 状态（实验 3 / 第 5–6 周）：**第 3 节字段表与第 3.1 节核心接口已定稿**；题目与点评口径、题库覆盖下限、追问触发规则仍待后续定稿。
> 字段表存放位置：本文件第 3 节。核心接口的请求 / 成功 / 失败约定存放位置：`docs/api.md`。

## 1. 岗位分类

上游：首页岗位输入框（自由文本）。下游：出题模块。

```
输入：{ "jobText": "护士" }
输出：{ "category": "医疗教育", "normalized": "护士", "reason": "..." }
```

- `category` 必须是 10 个大类之一：技术研发 / 产品设计 / 数据算法 / 市场运营 / 销售商务 / 人力行政 / 财务会计 / 供应链物流 / 医疗教育 / 蓝领服务。
- 离线实现用内置关键词表（**临时假实现**）；接入使用者自己的 Key 时由模型返回，字段非法则回退关键词结果。
- 页面上必须允许手动纠正 `category`，纠正后的值作为本场面试的最终大类。

## 2. 题目与单题点评

上游：大类 + 本场题号；下游：对话区、逐题回顾、报告。

```
题目：{ "index": 1..6, "text": "...", "source": "offline-bank | model" }
点评：{ "score": 0..10, "strengths": [], "gaps": [], "referencePoints": [], "followUp": "" }
```

- 一次一题，共 6 题；`followUp` 非空且本题未追问过时追加一轮追问，追问回答合并进本题答案后再给最终点评。
- `score` 必须是 0–10 的数；点评三个数组必须是字符串数组。
- `source: offline-bank` 的题库与规则评分是**临时假实现**：题目为每类 8 题随机抽取，评分按回答长度与结构化词估算，仅用于演示，不作为真实能力评价。
- **仍待定**：题库覆盖度下限、评分维度与阈值、追问触发规则（是否每题都允许追问）。

## 3. 本场记录（持久化，字段表已定稿）

**主存位置**：浏览器 `localStorage` 的 `ai_interviewer_history_v1`，值为记录数组，最多 20 场，新记录插在最前。程序重启（关闭标签页再打开）后由 `lsGet` 读回，数据仍在；只有使用者主动删除 / 清空或清理浏览器数据才会消失。删除单条或清空全部之前会先确认，并把将被删的数据备份到 `ai_interviewer_last_deleted_v1`。

上游：`finish()` 生成报告 → `persistRecord()` 组装；下游：`saveInterviewRecord()` 校验落盘 → 记录页 / 导出 / 历史详情。

| 字段 | 类型 | 必填 | 唯一 | 取值范围与规则 |
| --- | --- | --- | --- | --- |
| `id` | string | 是 | **是** | `^iv-[a-z0-9-]+$`，时间戳 + 随机后缀；重复返回 `DUPLICATE_ID` |
| `at` | string | 是 | 否 | ISO 8601 时间，必须能被解析 |
| `startedAt` | string \| null | 否 | 否 | ISO 8601 时间；允许为空 |
| `jobTitle` | string | 是 | 否 | 1–40 字，页面输入框 `maxlength=40` |
| `category` | string | 是 | 否 | 必须是 `CATEGORIES` 的 10 个大类之一 |
| `source` | string | 是 | 否 | 枚举 `offline` \| `ai` |
| `failed` | boolean | 是 | 否 | true / false；true 表示本场含降级结果 |
| `score` | number | 是 | 否 | 0–100，来自报告 `overall` |
| `questions` | number | 是 | 否 | 1–6（等于 `TOTAL`） |
| `records` | array | 是 | 否 | 长度必须等于 `questions`；每项 `{ q:string, answers:string[], eval:object }` |
| `report` | object | 是 | 否 | 含 `overall` / `dimensions` / `strengths` / `weaknesses` / `suggestions` / `summary`；`report.local===true` 表示离线规则评测（临时假实现） |

只收集主路径用得到的字段：不记录姓名、学号、手机号，也不记录任何密钥或口令。导出 JSON 时外层结构固定为 `{ exportedAt, app, count, records }`。

### 3.1 核心接口（约定全文见 `docs/api.md`）

`saveInterviewRecord(record)`：先按上表校验，再写入主存；统一返回 `{ ok, code, data, message }`。成功 `code:"OK"`，`data` 含 `id / at / count`；失败 `code` 取 `MISSING_FIELD / DUPLICATE_ID / INVALID_FIELD / INVALID_ENUM / OUT_OF_RANGE / WRITE_FAILED`，`message` 直接作为页面提示文字。`getInterviewRecord(id)` 找不到时返回 `NOT_FOUND`。

页面通过 `window.AIInterviewer` 暴露这两个函数，`tools/probe.mjs` 按此约定实际调用并打印关键输出。

## 4. 模型接口边界

上游：AI 适配层；下游：出题 / 分类 / 点评 / 报告。

- 唯一出网目标：DeepSeek 官方 `chat/completions`，请求头携带**使用者自己的**密钥；本站不内置密钥。
- 请求字段：`model`、`messages`、`temperature`、`max_tokens`、`stream`。
- 需要解析的环节（分类 / 点评 / 报告）必须返回**纯 JSON**；前端按「提取首个 JSON 块 → 校验字段 → 降温度重试一次 → 仍失败用本地兜底」处理。
- 失败必须：写明原因、给出明确的降级结果、写入运行日志，不允许白屏或空结果。
- **仍待定**：是否把题库/评分抽象成可替换的接口（例如统一为 `getQuestion(category, index, source)` 与 `evaluate(question, answer, source)`），以及是否增加请求耗时与 token 用量的日志字段。

## 5. 运行日志

```
key: ai_interviewer_logs_v1        // 最多 200 条
{ "t": "ISO 时间", "level": "info | warn | error", "msg": "...", "detail": "..." }
```

- 必记事件：应用启动、开始面试、接入/切回、报告生成完成、**记录组装完成（字段清单 + 岗位值）**、记录已保存、**记录保存被拒绝 / 写入失败**、**设置读取告警 / 设置保存失败 / 接入失败回滚**、任一环节失败。
- 设置写入失败必须返回 `false` 并写 error 日志 + 页面提示，接入与切回失败必须回滚内存中的模式变更；不允许 `catch` 后静默继续（实验 5 审查清单否项已修）。
- 记录组装完成的 `detail` 写 `字段：… · 岗位：…`，字段名写错时可直接从日志读到实际字段名与空值，避免只看到「缺少必填字段」却不知道写在哪一层。定位过程见第 4 次报告第 3 节与 `tools/diag.mjs`。
- `error` 出现时顶栏日志入口显示异常标记，便于复现时定位。

## 6. 与其他文档的对应

| 约定 | 核对位置 |
| --- | --- |
| 主路径步骤与预期现象 | 页面「路径/状态」抽屉、第 2 次报告工作流程 |
| 核心接口请求 / 成功 / 失败 | `docs/api.md`、第 3 次报告第 3–4 节 |
| 实测输出 | `tools/probe.mjs`、第 3 次报告第 4 节 |
| 验收条目 | `ACCEPTANCE.md`（G 组） |
| 假实现清单 | 页面「路径/状态」抽屉的橙色标签、本文件第 2 节 |
| 门禁与冒烟 | `tools/gate.mjs`、`tools/smoke.mjs` |
| 排错复现与关键日志 | `tools/diag.mjs`、第 4 次报告第 3 节 |
| 完整产物与输入逐项对照 | `tools/compare.mjs`、第 4 次报告第 4 节 |
| 工具允许/拒绝边界与调用记录 | `docs/tool-boundary.md`、`docs/tool-calls.md` |
| 契约测试（依据本约定与 `docs/api.md`） | `tools/contract.mjs`、第 5 次报告第 5 节 |
| 新对话只读的项目上下文 | `CONTEXT.md`、第 5 次报告第 6 节 |
