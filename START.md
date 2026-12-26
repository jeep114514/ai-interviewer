# 启动说明（交付准备）

> 本节只写**怎样把程序运行起来**。使用步骤以第 2 次报告《工作流程》12 步为准。
> 只读本文件的人应能在另一台电脑上完成安装、配置、启动、停止。

## 1. 安装

1. 无需安装依赖。把项目目录整体复制到另一台电脑的任意本地目录（例如 `D:\ai-interviewer`）。页面是单个 `index.html`，内联 CSS/JS，**零外链、零构建**。
2. 页面运行只需要现代浏览器（Edge / Chrome / Firefox 任一），不需要 Node.js。
3. 若要运行自测、门禁、发布与回滚脚本，需要 **Node.js 18+**。用 `node -v` 确认版本；若提示找不到命令，从 Node.js 官方网站下载 LTS 版本安装，或把已有运行时 `node.exe` 的绝对路径写进命令。

## 2. 配置

1. **离线模式（默认，推荐演示用）**：什么都不用配。不填密钥、不联网即可走完整条主路径。
2. **可选 AI 模式**：需要使用者**自己的** DeepSeek API Key。
   - 变量名：`DEEPSEEK_API_KEY`。
   - 获取方式：到 DeepSeek 官方控制台注册账号 → 创建 API Key → 复制备用。本项目不内置、不提供、不代付。
   - 配置位置：打开页面后，在首页「填入你自己的 API Key」输入框粘贴，点「接入 AI」。该值只写进本机浏览器 `localStorage` 的 `ai_interviewer_settings`，**不要写进任何仓库文件**。
   - 不填则保持离线模式，功能完整。
3. 数据保存位置（无需手动配置）：浏览器本机 `localStorage`，键为 `ai_interviewer_history_v1`（记录）、`ai_interviewer_logs_v1`（日志）、`ai_interviewer_settings`（设置）。

## 3. 启动

1. 双击 `index.html`（或用浏览器打开该文件，地址栏为 `file://.../index.html`）。默认显示「离线模式」。
2. 自测与检查：在项目目录打开命令行，依次执行（全部一次性执行，退出码 0 为通过）：
   - `node tools/health.mjs`（健康检查：依赖、入口、语法、密钥、外链、数据路径）
   - `node tools/gate.mjs`（门禁）
   - `node tools/smoke.mjs`（冒烟）
   - `node tools/probe.mjs`（接口实测）
   - `node tools/compare.mjs`（对照）
   - `node tools/contract.mjs`（契约测试）
3. 若 `node` 不在 PATH，把上面命令里的 `node` 换成 `node.exe` 的绝对路径，例如 `C:\path\to\node.exe tools\smoke.mjs`（Windows 用反斜杠）。

## 4. 停止

1. 关闭浏览器标签页即可。本机记录和日志不会因此丢失，下次打开仍在。
2. 自测脚本运行结束自动退出，不驻留进程、不占用端口，无需额外停止操作。
3. 需要彻底清除本机数据时，在页面「记录 / 日志」里点清空，或清理该站点浏览器存储（清空前页面会先备份到 `ai_interviewer_last_deleted_v1`）。清理站点存储会同时清掉上述三个键与备份键；备份键只在下次清空前被覆盖，页面不提供一键恢复入口，需要时从浏览器控制台读回。

## 5. 常见卡点与补充（同学只读试启动后补）

1. **源包从哪来**：拿到的是整个项目目录（含 `index.html`、`tools/`、`docs/`、各 `.md`），把它整体复制到目标机；不要把 `index.html` 单独复制出来，否则自测脚本找不到。
2. **只读本文件不知道怎么用**：这是有意的。本文件只负责「让程序跑起来」；按岗位走 6 题、看报告、查记录的使用步骤，见第 2 次报告《工作流程》12 步，不要在这份说明里找。
3. **`node -v` 在哪执行**：任意命令行窗口均可，不必在项目目录。
4. **怎么进入项目目录**：Windows 命令行执行 `cd /d D:\ai-interviewer`；PowerShell 执行 `Set-Location -Path 'D:\ai-interviewer'`。后续命令都在这个目录下执行。
5. **六条命令逐条执行；若 node 不在 PATH**：用绝对路径替换开头 `node`，例如 Windows 命令行用 `C:\path\to\node.exe tools\smoke.mjs`，其余五条同样替换。找 `node.exe`：在安装 Node 的目录里搜索，或执行 `where node`（PowerShell 用 `Get-Command node`）。
6. **`DEEPSEEK_API_KEY` 与页面输入框的关系**：变量名只是说明这个值是「使用者自己的密钥」，**不是要设置系统环境变量**。实际只在页面首页输入框粘贴一次，点「接入 AI」；它存进 `localStorage.ai_interviewer_settings`，不写进任何文件。
7. **密钥格式与判断**：粘贴控制台复制的完整字符串即可，不要带前后空格；填错时页面会显示红色错误卡片「API Key 无效或无权限（401）」并自动降级到离线题库，不会白屏。可在首页随时覆盖或点「切回离线」。
8. **健康检查里的「密钥」检查**：检查的是**源码里有没有内置密钥**，不是要求你填密钥。离线模式不填任何值，这一项照样通过。
9. **`probe.mjs` 是否需要联网**：不需要。它在最小 DOM 桩里调用页面内部接口，全程离线；冒烟、契约、对照同样离线。
10. **离线 / AI 边界**：离线模式零网络请求；只有接入自己的 Key 后，岗位归类、出题、逐题点评、报告生成会向 DeepSeek 官方接口发请求。切回离线后不再发请求。
11. **`file://` 完整示例**：若复制到 `D:\ai-interviewer`，地址栏形如 `file:///D:/ai-interviewer/index.html`，或直接双击 `index.html`。
12. **数据在哪看**：浏览器按 `F12` → 控制台输入 `localStorage` 回车，可看到三个键；页面内「记录 / 日志」抽屉也能查看，不必手动查存储。
13. **浏览器版本**：Edge / Chrome / Firefox 近三年的版本均可；无需安装插件。
