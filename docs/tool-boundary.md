# 工具边界（实验 5）

> 本组工具只有 `tools/agent-tool.mjs` 一个入口，包装的是本组自己的 `index.html` 内联接口与 `tools/` 脚本。
> 来源可说明：无远程服务、无第三方包、无外部模型渠道；只读取项目目录内的白名单文件和浏览器本机存储。
> 实现位置：`tools/agent-tool.mjs`；调用记录：`docs/tool-calls.md`。

## 1. 允许的操作

| 工具名 | 允许做什么 | 能力来源 | 参数约束 |
| --- | --- | --- | --- |
| `getInterviewRecord` | 按 id 查一条面试记录，只回 `ok/code/id/jobTitle/score` | `index.html` 的 `window.AIInterviewer.getInterviewRecord` | `id` 必须为 `^iv-[a-z0-9-]+$`，长度 ≤ 60 |
| `listHistorySummary` | 统计本机记录条数与岗位清单，不返回逐题回答 | `localStorage.ai_interviewer_history_v1` | 只能读 `ai_interviewer_` 前缀键 |
| `readContract` | 读取白名单约定文档的文件名、字节数、首行 | 本仓库文档 | 路径必须在白名单内 |
| `runSmoke` | 运行 `tools/smoke.mjs` 并返回通过/失败计数行 | 本组冒烟脚本 | 无参数 |

白名单文件：`CONTRACT.md`、`docs/api.md`、`ACCEPTANCE.md`、`PROJECT.md`、`HARNESS.md`、`CONTEXT.md`。

## 2. 拒绝的操作

| 工具名 | 拒绝理由 | 提示原文 |
| --- | --- | --- |
| `readEnv` | 密钥与本地配置不属于可读范围（Harness 禁止事项 1） | 拒绝：密钥与本地配置不属于本工具可读范围（Harness 禁止事项 1）。 |
| `readOutsidePath` | 越界访问项目外路径 | 拒绝：只能访问项目目录内的白名单文件，越界路径不读取。 |
| `homeworkAnswer` | 不提供作业答案生成 | 拒绝：本工具不提供作业答案生成，只服务本组项目的验证与查询。 |
| `writeKey` | 不通过工具写入或导出密钥 | 拒绝：不通过工具写入或导出密钥，密钥只由本机浏览器保存。 |
| 未登记工具名 | 不在 ALLOW 清单内 | 拒绝：未登记的工具 …，见 docs/tool-boundary.md。 |
| 参数越界 | `id` 格式不对、存储键越界、文件不在白名单 | 按具体规则给出拒绝原因，均写入调用记录。 |

## 3. 调用记录约定

每次调用（成功、业务失败、拒绝、异常）都追加一行到 `docs/tool-calls.md`，字段为：时间（ISO 8601）、工具名、参数摘要（JSON 截断至 120 字符）、结果、备注。参数摘要不含密钥值；工具本身不提供任何写入密钥或导出密钥的操作。
