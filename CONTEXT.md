# 项目上下文（AI 面试官）

> 更新日期：2026-12-26。用途：新开对话时只让助手读本文件，即可回答「项目做到了哪一步」。
> 本文件是上下文摘要，详细约定见 `CONTRACT.md`、`docs/api.md`、`docs/tool-boundary.md`，验收条目见 `ACCEPTANCE.md`。

## 1. 目标

做一个**网页版 AI 面试官**：使用者输入岗位 → 归到 10 个大类 → 逐题问 6 题并即时点评 → 生成含五维雷达图的评估报告 → 记录存到本机可查、可删、可导出。主要使用者是准备面试的学生/求职者，次要使用者是就业指导老师。交付形态是**单个 `index.html`，双击即用，零安装、零构建、无外链**；不内置密钥，AI 能力只使用使用者自己填入的 DeepSeek Key，不填则全程离线。

## 2. 现状（做到哪一步）

- **已贯通**：第 2 次报告定义的 12 步主路径全部走通，离线模式从打开页面到报告落盘、记录查看、日志核对都可用；报告第 4 次已按第 2 次报告流程逐条通检。
- **已实现**：面试对话状态机、AI 适配层（可选）、运行日志、核心接口 `window.AIInterviewer.saveInterviewRecord/getInterviewRecord`、字段校验、删除确认与备份、门禁/冒烟/实测/排错/对照/契约测试与发布回滚。
- **验证规模**：门禁 96 项检查、冒烟 100 项断言、接口实测 4 组、对照逐项一致、契约测试覆盖字段与失败码、能答与未知对照 14 问、健康检查覆盖依赖/入口/语法/密钥/数据路径/冒烟；版本标签见 `releases/LATEST.txt`，回滚演练已恢复主路径。
- **期末交付**：已初始化 git 仓库并推送至 GitHub 公开仓库，`.gitignore` 忽略密钥、本地配置、IDE 数据与 zip；`ai-interviewer-source.zip` 由 `git archive` 从当前提交生成，与仓库一致。
- **仍为临时假实现**：离线关键词归类、离线题库、规则点评、规则报告。它们有橙色标注与 `report.local=true`，不代表真实能力评价。
- **实验 5 新增**：设置读写失败不再静默（写 error 日志 + 页面提示 + 回滚）；`tools/agent-tool.mjs` 工具包装（边界见 `docs/tool-boundary.md`，记录在 `docs/tool-calls.md`）；`tools/contract.mjs` 契约测试。
- **实验 7 新增**：`START.md` 启动说明（安装/配置/启动/停止，只读可照做）；`tools/health.mjs` 健康检查；发布/回滚演练记录。
- **结课补齐**：导出 JSON 文件内容自动核对（B6 转自动）；未知岗位显式提示「离线关键词表未收录」，新增 `tools/known-unknown.mjs` 能答与未知对照 14 问；独立完整的结课报告 `AI面试官-总评报告-结课报告.md`。

### 尚未完成 / 下一步

1. **替换四项临时假实现**（归类、题库、点评、报告）——属于已知能力边界，不是已完成能力。
2. 跨浏览器、断网、导出文件内容仍靠人工核对。
3. 期末外部交付仍待本人完成：讲解录屏、系统内互评与期末大报告互评、选题登记表填写 GitHub 开源地址。

## 3. 约定

- 数据主存：`localStorage.ai_interviewer_history_v1`，最多 20 场；日志 `ai_interviewer_logs_v1` 最多 200 条；设置 `ai_interviewer_settings`；删除备份 `ai_interviewer_last_deleted_v1`。
- 记录字段表（11 个）：`id / at / startedAt / jobTitle / category / source / failed / score / questions / records / report`，定稿在 `CONTRACT.md` 第 3 节。
- 核心接口：页面内部函数调用，统一返回 `{ ok, code, data, message }`；成功 `code:"OK"`，失败码取 `MISSING_FIELD / DUPLICATE_ID / INVALID_FIELD / INVALID_ENUM / OUT_OF_RANGE / WRITE_FAILED / NOT_FOUND`，请求/成功/失败全文见 `docs/api.md`。
- 失败必须写明原因 + 给明确结果（降级或重试）+ 写运行日志，不允许白屏或半条记录；关键日志必记「记录组装完成」字段清单。
- Harness 禁止：硬编码密钥、外链依赖、访问非 DeepSeek 的远程服务、删/放松测试、静默失败、无验收就做功能；必做：每次改动跑门禁、冒烟、实测、排错、对照、契约测试并发布。
- 工具边界：只允许 `getInterviewRecord / listHistorySummary / readContract / runSmoke`；拒绝 `readEnv / readOutsidePath / homeworkAnswer / writeKey` 及未登记工具、越界参数。

## 4. 不做

- 不做账号体系与登录，不做服务端数据库（数据只在当前浏览器本机）。
- 不做语音识别/朗读，不做微信小程序与需安装的软件。
- 不内置他人密钥、不代付模型费用；不接入来源不明的远程服务。
- 不做多人在线、不做管理后台，不提供作业答案生成。
- 不把假实现冒充 AI 生成，不通过工具写入或导出密钥。
