# 核心接口约定：保存一场面试记录

- 状态：**已定稿**（实验 3 · 接口与数据实现，2026-11-09）。
- 约定文件位置：`docs/api.md`（本文件）。字段表位置：`CONTRACT.md` 第 3 节。实现位置：`index.html` 内联脚本「核心接口」段。
- 约定形式：**页面内部函数调用**，不是 HTTP 接口。本课题交付形态是单个 `index.html`，无服务端、无数据库，数据主存在浏览器 `localStorage`；因此用函数调用 + 浏览器控制台 / `tools/probe.mjs` 作为调用方式。
- 不联网、不需要密钥；离线模式下即可完成一次完整调用。

## 1. 在主路径中的位置

输入岗位 → 归类 → 6 题作答与即时点评 → 生成评估报告 → **本接口：把这一场固化成一条本机记录** → 在「记录」里按 id 查到 / 导出 / 删除。

选它作为最关键一步的理由：只有这一步把「本次会话里的结果」变成「程序重启后仍然存在的数据」，并且所有输入都在这里收口校验。上游是 `finish()` 生成的报告，下游是记录页、导出与历史详情。

## 2. 请求

调用方式（浏览器控制台，或 `tools/probe.mjs` 在 Node 的最小 DOM 桩里）：

```
window.AIInterviewer.saveInterviewRecord(record)
window.AIInterviewer.getInterviewRecord(id)      // 配套查询
```

参数 `record` 是一个对象，字段与规则见 `CONTRACT.md` 第 3 节字段表：`id / at / startedAt / jobTitle / category / source / failed / score / questions / records / report`。业务主路径里由 `persistRecord()` 在报告生成后组装，调用方不需要手工拼字段。查询参数 `id` 为记录编号字符串。

## 3. 成功返回

统一结构 `{ ok, code, data, message }`；成功时 `ok:true`、`code:"OK"`，`data` 含 `id / at / count`。

示例（`node tools/probe.mjs` 的实测输出）：

```json
{"ok":true,"code":"OK","data":{"id":"iv-probe-001","at":"2026-11-09T06:20:00.000Z","count":1},"message":"已保存到本机记录"}
```

副作用：写入 `localStorage.ai_interviewer_history_v1`，顶栏记录徽标 +1，运行日志追加一条 info「面试记录已保存」。查询成功时 `data` 为完整记录对象。

## 4. 失败返回

统一结构 `{ ok:false, code, data:null, message }`。`message` 就是给用户看的提示原文，页面用红色 toast / 错误卡片显示，并写入 `error` 级运行日志；`persistRecord()` 另给「重试保存」入口。约定遵守「不静默失败」：不允许白屏、不允许半条记录。

| code | 触发条件（本组作业实际会发生） | 给用户看的提示 |
| --- | --- | --- |
| `MISSING_FIELD` | 缺任一必填字段，如岗位为空、报告对象缺失 | 缺少必填字段：jobTitle，记录未保存，请补全后重试。 |
| `DUPLICATE_ID` | 同一编号重复保存（重试或导入时） | 记录编号已存在：iv-probe-001，请勿重复保存同一场面试。 |
| `INVALID_FIELD` | 编号格式不对、逐题条数与题数不符、时间无法解析 | 逐题记录条数与题数不一致，记录未保存。 |
| `INVALID_ENUM` | `source` 不是 `offline` / `ai`，或大类不在 10 类内 | 来源只能取 offline 或 ai，记录未保存。 |
| `OUT_OF_RANGE` | `score` 不在 0–100、`questions` 不在 1–6、岗位超 40 字 | 综合评分必须是 0–100 的数，当前值不合法，记录未保存。 |
| `WRITE_FAILED` | 本机存储被禁用或写满，`setItem` 返回失败 | 本机存储写入失败，记录未保存。请清理浏览器存储后重试。 |
| `NOT_FOUND` | `getInterviewRecord` 查已删除或不存在的编号 | 记录不存在：iv-xxx，可能已被删除。 |

写入失败时会回滚内存中的 `unshift`，`history` 与本地存储保持一致；校验失败完全不触碰存储。

## 5. 其他约定

- 删除单条 / 清空全部之前必须 `window.confirm` 确认，并先把将被删的数据写到 `ai_interviewer_last_deleted_v1` 作为备份。
- 示例题库、规则点评、规则报告是**临时假实现**，但本接口的读写是真实的 `localStorage` 读写，不是固定列表。
- 实测：`node tools/probe.mjs` 按本约定逐条调用并打印返回；第 3 次报告第 4 节摘录关键输出。
