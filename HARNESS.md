# Harness（约束文件）

课件把「助手必须遵守的禁止事项与必做步骤」称作 **Harness**：写死在这里，每次改动都按它执行。助手说「跑通了」不算数，以本文件的命令输出为准。

## 一、禁止事项（Don't）

1. **不把任何密钥写进代码或仓库。** 页面里只能出现占位符 `sk-xxxxxxxxxxxxxxxx`；真实 Key 只放使用者本机浏览器（localStorage）或本地 `config.json`（已被 `.gitignore` 忽略）。
2. **不引入外链依赖。** 不允许 `<script src="http…">`、CDN（jsdelivr / unpkg / googleapis）、字体外链；页面必须双击离线可用。
3. **不发起除 DeepSeek 官方接口以外的网络请求。** 请求头必须携带使用者自己的 Key。
4. **不把功能只留在聊天里。** 需求、验收、约束必须落到 `PROJECT.md` / `ACCEPTANCE.md` / `HARNESS.md`。
5. **不静默失败。** 任何失败都必须：写明原因 + 给出明确结果（降级或重试）+ 写入运行日志。
6. **不为了让测试变绿而改测试。** 断言与页面行为不一致时，先确认页面是否真的错，再决定改哪边。
7. **不做没有验收用例的功能。** 新功能先在 `ACCEPTANCE.md` 补一行（输入 → 操作 → 预期结果）。
8. **不动 `releases/` 里的历史版本。** 回滚只通过 `tools/release.mjs`。

## 二、必做步骤（Do）

每次改动后，按顺序执行：

```bash
# 1) 门禁：文档齐全、无硬编码密钥、无外链、语法正确、元素齐全
node tools/gate.mjs

# 2) 冒烟：离线主路径 + 数据保存 + 自己 Key 的 AI 路径 + 失败路径 + 接口契约
node tools/smoke.mjs

# 3) 接口实测：按 docs/api.md 实际调用一次，读输出是否与约定一致
node tools/probe.mjs

# 4) 排错复现与对照：打印关键日志行，逐项核对完整产物与输入
node tools/diag.mjs
node tools/compare.mjs

# 5) 契约测试与工具边界：按 docs/api.md 校验，工具调用写入记录
node tools/contract.mjs
node tools/agent-tool.mjs --list

# 6) 交付健康检查：依赖、入口、语法、密钥、数据路径与快速冒烟
node tools/health.mjs
node tools/known-unknown.mjs

# 7) 发布与回滚（确认演示版本可退回）
node tools/release.mjs
node tools/release.mjs --list
# 需要时：node tools/release.mjs --rollback latest
```

补充要求：

1. **改完自己跑一遍，看输出。** 不许只看「命令没报错」，要读 PASS/FAIL 明细。
2. **改前端逻辑 → 必须补/改冒烟断言**（`tools/smoke.mjs`）。
3. **改交互元素 id → 同步 `tools/gate.mjs` 的关键元素清单**。
4. **改行为约定 → 同步 `ACCEPTANCE.md`**；改范围 → 同步 `PROJECT.md` 的必做/不做。
5. **报错原文要留下。** 页面报错写运行日志，命令行报错贴进提交说明或验收记录。
6. **密钥相关操作后自查**：`git status` 不应出现 `config.json`、`.env`。
7. **改字段规则 → 同步 `CONTRACT.md` 字段表与 `docs/api.md` 失败码**，并跑 `node tools/probe.mjs` 核对实测输出是否仍与约定一致。

## 三、环境

| 项 | 要求 |
| --- | --- |
| 运行页面 | 任意现代浏览器，双击 `index.html` 即可（无需 Node） |
| 运行测试/门禁 | Node.js 18+（本机示例路径：`C:\Users\ocean\.workbuddy\binaries\node\versions\22.22.2-6\node.exe`） |
| 依赖 | 无。测试与门禁只用 Node 内置模块，不需要 `npm install` |

## 四、目录约定

```
index.html          唯一交付物：界面 + 逻辑（内联 CSS/JS）
PROJECT.md          立项：课题 / 必做不做 / 验收 / 分工
ACCEPTANCE.md       验收用例（输入 → 操作 → 预期结果，含 G 组接口用例）
HARNESS.md          本文件：禁止事项与必做步骤
CONTRACT.md         数据与接口约定；第 3 节为字段表（已定稿）
docs/api.md         核心接口约定（请求 / 成功 / 失败）
AI面试官-总评报告-第1-2周.md   第 1 次报告（提交用）
AI面试官-总评报告-第3-4周.md   第 2 次报告（提交用）
AI面试官-总评报告-第5-6周.md   第 3 次报告（提交用）
AI面试官-总评报告-第7-8周.md   第 4 次报告（提交用）
AI面试官-总评报告-第9-10周.md  第 5 次报告（提交用）
AI面试官-总评报告-第11-12周.md 第 6 次报告（提交用）
START.md            启动说明（安装/配置/启动/停止）
CONTEXT.md          项目上下文摘要（新对话只读它判断进度）
README.md           使用说明与演示脚本
tools/gate.mjs      门禁检查
tools/smoke.mjs     冒烟测试（离线、AI、失败、换环境、接口契约、字段回归）
tools/probe.mjs     接口实测（成功 / 失败 / 重启 / 非法数据）
tools/diag.mjs      排错复现：打印关键日志行、主存条数与页面结果
tools/compare.mjs   对照核对：完整产物与输入逐项核对 + 失败界面文字
tools/agent-tool.mjs 受边界约束的工具入口（允许/拒绝见 docs/tool-boundary.md）
tools/contract.mjs  契约测试（依据 docs/api.md / CONTRACT.md）
tools/health.mjs    交付健康检查（依赖/入口/语法/密钥/数据路径/冒烟）
tools/known-unknown.mjs 能答与未知对照表（14 问，三类覆盖）
docs/tool-boundary.md 工具边界：允许与拒绝的操作清单
docs/tool-calls.md   工具调用记录（时间/工具/参数摘要/结果）
tools/release.mjs   发布与回滚
releases/           历史版本，用于回滚
```
