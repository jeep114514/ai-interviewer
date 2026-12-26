/**
 * 门禁检查：合并前必须全部通过，任何一项失败即退出码 1。
 * 用法：node tools/gate.mjs
 *
 * 检查项（对应课件 Harness 约束）：
 *   1. 立项/验收/约束文档齐全（只聊天不落文件 → 失败）
 *   2. 页面源码里没有硬编码密钥（密钥只放本地配置）
 *   3. 没有外链 CDN 依赖（双击即可离线打开）
 *   4. 内联脚本能通过语法编译
 *   5. 关键交互元素 id 齐全
 *   6. 交付物清单与冒烟脚本可运行
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

let failed = 0;
let total = 0;
function check(cond, title, detail) {
  total++;
  if (cond) {
    console.log('  PASS ' + title);
  } else {
    failed++;
    console.log('  FAIL ' + title + (detail ? ' → ' + detail : ''));
  }
}
function section(t) { console.log('\n== ' + t + ' =='); }

console.log('门禁检查：AI 面试官');

/* 1. 文档齐全（立项、验收、约束） */
section('1. 立项 / 验收 / 约束文档');
const docs = ['index.html', 'README.md', 'START.md', 'PROJECT.md', 'ACCEPTANCE.md', 'HARNESS.md', 'CONTRACT.md', 'CONTEXT.md', 'docs/api.md', 'docs/tool-boundary.md', 'docs/tool-calls.md', 'AI面试官-总评报告-第1-2周.md', 'AI面试官-总评报告-第3-4周.md', 'AI面试官-总评报告-第5-6周.md', 'AI面试官-总评报告-第7-8周.md', 'AI面试官-总评报告-第9-10周.md', 'AI面试官-总评报告-第11-12周.md', 'AI面试官-总评报告-结课报告.md', 'tools/smoke.mjs', 'tools/probe.mjs', 'tools/diag.mjs', 'tools/compare.mjs', 'tools/agent-tool.mjs', 'tools/contract.mjs', 'tools/health.mjs', 'tools/known-unknown.mjs', 'tools/gate.mjs', 'tools/release.mjs'];
docs.forEach((f) => check(exists(f), '存在文件 ' + f));
if (exists('PROJECT.md')) {
  const p = read('PROJECT.md');
  ['课题', '必做', '不做', '验收', '分工'].forEach((k) => check(p.indexOf(k) >= 0, 'PROJECT.md 含立项要素：' + k));
}
if (exists('ACCEPTANCE.md')) {
  const a = read('ACCEPTANCE.md');
  check(a.indexOf('预期结果') >= 0 && a.indexOf('操作') >= 0, 'ACCEPTANCE.md 写明「输入 / 操作 / 预期结果」');
}
if (exists('HARNESS.md')) {
  const h = read('HARNESS.md');
  check(h.indexOf('gate.mjs') >= 0 && h.indexOf('smoke.mjs') >= 0, 'HARNESS.md 写明必做步骤（门禁 + 冒烟）');
}
if (exists('CONTRACT.md')) {
  const c = read('CONTRACT.md');
  check(c.indexOf('ai_interviewer_history_v1') >= 0 && c.indexOf('临时假实现') >= 0, 'CONTRACT.md 写明记录结构与假实现边界');
  check(c.indexOf('chat/completions') >= 0 && c.indexOf('纯 JSON') >= 0, 'CONTRACT.md 写明模型接口与 JSON 契约');
  check(c.indexOf('| 字段 | 类型 | 必填 | 唯一 |') >= 0 && c.indexOf('docs/api.md') >= 0, 'CONTRACT.md 写明字段表与约定文件位置');
}

/* 2. 源码里不能有硬编码密钥 */
section('2. 密钥只放本地配置');
const html = read('index.html');
const keyPatterns = [/sk-[A-Za-z0-9_-]{16,}/g, /["']apiKey["']\s*:\s*["'](?!["'])[^"']{12,}["']/g, /Bearer\s+sk-[A-Za-z0-9_-]{8,}/g];
keyPatterns.forEach((re, i) => {
  const hits = (html.match(re) || []).filter((m) => !/^sk-x+$/i.test(m)); // 占位符 sk-xxxx 不算密钥
  check(hits.length === 0, 'index.html 无硬编码密钥（规则 ' + (i + 1) + '）', hits.join(', '));
});
check(!exists('config.json'), '仓库内不存在真实配置文件 config.json');
check(exists('.gitignore') && read('.gitignore').indexOf('config') >= 0, '.gitignore 忽略本地配置（防止误提交密钥）');

/* 3. 不能依赖外部 CDN，双击即可打开 */
section('3. 零外链依赖');
check(!/<script[^>]+src=/i.test(html), '页面无外链 <script src>');
check(!/<link[^>]+href=["']https?:/i.test(html), '页面无外链 <link href>');
check(!/https?:\/\/(cdn\.|unpkg|cdn\.jsdelivr|fonts\.googleapis)/i.test(html), '未引用 CDN 资源（jsdelivr / unpkg / googleapis）');
const apiHosts = html.match(/https:\/\/[a-z0-9.-]+/gi) || [];
const unexpected = [...new Set(apiHosts)].filter((u) => u.indexOf('https://api.deepseek.com') !== 0);
check(unexpected.length === 0, '外发请求只指向 DeepSeek 官方接口', unexpected.join(', '));

/* 4. 内联脚本语法 */
section('4. 脚本可编译');
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
check(!!scriptMatch, '找到内联脚本');
if (scriptMatch) {
  let err = null;
  try { new vm.Script(scriptMatch[1], { filename: 'index.html#inline' }); } catch (e) { err = e.message; }
  check(!err, '内联脚本语法正确', err || '');
}

/* 5. 关键元素齐全（防止改坏交互） */
section('5. 关键交互元素');
const requiredIds = [
  'job-input', 'chips', 'classify-bar', 'classify-select', 'btn-start',
  'home-key', 'home-key-connect', 'home-mode-badge',
  'iv-mode-badge', 'iv-key', 'iv-key-connect', 'msgs', 'answer-input', 'btn-send', 'btn-finish',
  'rp-score', 'rp-summary', 'rp-meta', 'radar', 'rp-review',
  'view-history', 'history-list', 'history-summary', 'btn-history', 'btn-export',
  'btn-guide', 'guide-drawer', 'guide-scene', 'guide-steps', 'impl-list', 'btn-guide-close', 'home-fake-hint',
  'log-drawer', 'log-list', 'btn-logs', 'btn-clear-log',
  'drawer', 'mode-radios', 'set-key', 'btn-save', 'toast-wrap'
];
const missing = requiredIds.filter((id) => html.indexOf('id="' + id + '"') < 0);
check(missing.length === 0, '关键元素 id 齐全（' + requiredIds.length + ' 个）', '缺少：' + missing.join(', '));

/* 5.5 脚本里引用的所有 #id 都必须真实存在（防改坏 DOM） */
if (scriptMatch) {
  const used = [...new Set([...scriptMatch[1].matchAll(/\$\("#([A-Za-z0-9_-]+)"\)/g)].map((m) => m[1]))];
  const absent = used.filter((id) => html.indexOf('id="' + id + '"') < 0);
  check(absent.length === 0, '脚本引用的 ' + used.length + ' 个 #id 都存在', '不存在：' + absent.join(', '));
}

/* 6. 契约：离线优先 + 只用使用者自己的 Key */
section('6. 关键约定');
check(html.indexOf('"offline"') >= 0 && html.indexOf('DEFAULT_SETTINGS = { mode: "offline"') >= 0, '默认模式为离线');
check(html.indexOf('AI 能力完全使用你自己的密钥') >= 0, '页面明确声明不内置密钥');
check(html.indexOf('ai_interviewer_history_v1') >= 0, '面试记录会持久化到本地（数据不只活在聊天里）');
check(html.indexOf('ai_interviewer_logs_v1') >= 0, '运行日志会持久化到本地（出错可定位）');
check(html.indexOf('err-card') >= 0 && html.indexOf('ok-card') >= 0, '成功与失败都有明确结果卡片');
check(html.indexOf('临时假实现：离线题库') >= 0 && html.indexOf('临时假实现：规则评分') >= 0, '离线题库与规则评分在页面上标明临时假实现');
check(html.indexOf('DEMO_STEPS') >= 0 && html.indexOf('IMPL_PARTS') >= 0, '页面含可跟做步骤与组成部分清单');

/* 6.5 实验 3：核心接口约定、字段校验与数据安全 */
section('6.5 接口与数据实现');
const apiDoc = exists('docs/api.md') ? read('docs/api.md') : '';
check(apiDoc.indexOf('saveInterviewRecord') >= 0 && apiDoc.indexOf('成功返回') >= 0 && apiDoc.indexOf('失败返回') >= 0, 'docs/api.md 写明请求 / 成功 / 失败');
['MISSING_FIELD', 'DUPLICATE_ID', 'INVALID_ENUM', 'OUT_OF_RANGE', 'WRITE_FAILED', 'NOT_FOUND'].forEach((c) => {
  check(apiDoc.indexOf(c) >= 0, '约定文件含失败码 ' + c);
});
check(html.indexOf('window.AIInterviewer') >= 0 && html.indexOf('function validateRecord') >= 0, '页面暴露核心接口并按字段表校验');
check(/id="job-input"[^>]*maxlength="40"/.test(html), '岗位输入上限与字段表一致');
check(html.indexOf('window.confirm("确定删除这条面试记录') >= 0 && html.indexOf('BACKUP_KEY') >= 0, '删除 / 清空前有确认与备份');
check(html.indexOf('记录保存失败') >= 0 && html.indexOf('重试保存') >= 0, '保存失败有明确结果与重试入口');

/* 6.6 实验 4：排错诊断日志与对照核对 */
section('6.6 排错与对照');
check(html.indexOf('logEvent("info", "记录组装完成"') >= 0 && html.indexOf('Object.keys(record).join(",")') >= 0, '记录组装处有字段名诊断日志（便于定位字段名写错）');
check(html.indexOf('jobTitle: state.jobTitle') >= 0 && html.indexOf('jobTitel') < 0, '记录字段名与字段表一致（无 jobTitel 拼写）');
check(exists('tools/diag.mjs') && read('tools/diag.mjs').indexOf('关键日志') >= 0, 'tools/diag.mjs 可复现故障并打印关键日志行');
check(exists('tools/compare.mjs') && read('tools/compare.mjs').indexOf('逐项核对') >= 0, 'tools/compare.mjs 做完整产物与输入的逐项对照');

/* 6.7 实验 5：设置失败提示、工具边界与契约测试 */
section('6.7 测试与外部能力');
check(html.indexOf('function saveSettings()') >= 0 && html.indexOf('catch (e) { return false; }') >= 0, '设置写入失败返回可检查的 false');
check(html.indexOf('设置保存失败：本机存储不可写') >= 0 && html.indexOf('接入失败：本机存储不可写') >= 0, '设置与接入失败都有给使用者的提示');
check(html.indexOf('/* ignore */') < 0, '无静默吞异常（审查清单否项已修）');
check(exists('CONTEXT.md'), 'CONTEXT.md 存在（新对话只读它即可判断进度）');
check(exists('docs/tool-boundary.md') && exists('docs/tool-calls.md'), '工具边界与调用记录文件存在');
const tool = exists('tools/agent-tool.mjs') ? read('tools/agent-tool.mjs') : '';
check(tool.indexOf('readEnv') >= 0 && tool.indexOf('拒绝：') >= 0 && tool.indexOf('ALLOW') >= 0, '工具区分允许/拒绝并记录调用');
const boundaryDoc = exists('docs/tool-boundary.md') ? read('docs/tool-boundary.md') : '';
check(['readEnv', 'readOutsidePath', 'homeworkAnswer', 'writeKey'].every((k) => boundaryDoc.indexOf(k) >= 0), '边界文件列出至少两条拒绝操作');
check(['getInterviewRecord', 'readContract', 'runSmoke'].every((k) => boundaryDoc.indexOf(k) >= 0), '边界文件列出至少两条允许操作');
check(exists('tools/contract.mjs') && read('tools/contract.mjs').indexOf('docs/api.md') >= 0 && read('tools/contract.mjs').indexOf('失败码') >= 0, '契约测试依据约定文件编写');

/* 6.8 实验 7：交付准备与自测 */
section('6.8 交付准备');
check(exists('START.md') && ['安装', '配置', '启动', '停止'].every((k) => read('START.md').indexOf(k) >= 0), 'START.md 含安装/配置/启动/停止');
check(exists('tools/health.mjs') && read('tools/health.mjs').indexOf('健康检查') >= 0, '健康检查脚本存在');
check(exists('CONTEXT.md') && read('CONTEXT.md').indexOf('更新日期') >= 0, 'CONTEXT.md 有更新日期');
check(html.indexOf('离线关键词表未收录') >= 0, '未知岗位明确提示「未收录」，不伪造依据');
check(exists('tools/known-unknown.mjs') && read('tools/known-unknown.mjs').indexOf('能答与未知对照表') >= 0, '能答与未知对照脚本存在');

/* 7. 脚本语法（ESM 用 node --check） */
section('7. 工具脚本');
['tools/smoke.mjs', 'tools/probe.mjs', 'tools/diag.mjs', 'tools/compare.mjs', 'tools/agent-tool.mjs', 'tools/contract.mjs', 'tools/health.mjs', 'tools/known-unknown.mjs', 'tools/release.mjs'].forEach((f) => {
  try {
    execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' });
    check(true, f + ' 语法正确（node --check）');
  } catch (e) {
    check(false, f + ' 语法正确', String(e.stderr || e.message).split('\n')[0]);
  }
});

console.log('\n----------------------------------------');
console.log(failed === 0 ? `门禁通过：${total} 项检查全部通过` : `门禁未通过：${failed} / ${total} 项失败`);
process.exit(failed === 0 ? 0 : 1);
