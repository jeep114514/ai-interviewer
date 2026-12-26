/**
 * 健康检查（实验 7）：检查交付运行所需的文件、脚本、语法、密钥、外链与数据路径。
 * 用法：node tools/health.mjs   （全部通过退出码 0，否则 1）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

let bad = 0;
function check(cond, title, detail) {
  if (cond) console.log('  PASS ' + title);
  else { bad++; console.log('  FAIL ' + title + (detail ? ' → ' + detail : '')); }
}
function section(t) { console.log('\n== ' + t + ' =='); }

console.log('健康检查：AI 面试官（交付准备）');

section('1. 运行环境');
check(process.version.replace(/^v/, '').split('.')[0] >= 18, 'Node.js 18+（当前 ' + process.version + '）');
check(typeof fetch === 'function' && typeof Blob === 'function', '浏览器兼容的内置能力（fetch / Blob）');

section('2. 入口与文件');
check(exists('index.html') && fs.statSync(path.join(ROOT, 'index.html')).size > 10000, '入口 index.html 存在且非空');
['START.md', 'CONTRACT.md', 'docs/api.md', 'CONTEXT.md', 'README.md', 'ACCEPTANCE.md', 'HARNESS.md'].forEach((f) => check(exists(f), '文档存在 ' + f));

section('3. 脚本依赖（全部为本仓库文件，无第三方包）');
const scripts = ['gate.mjs', 'smoke.mjs', 'probe.mjs', 'diag.mjs', 'compare.mjs', 'agent-tool.mjs', 'contract.mjs', 'health.mjs', 'known-unknown.mjs', 'release.mjs'];
scripts.forEach((f) => check(exists('tools/' + f), '脚本存在 tools/' + f));
const allJs = ['index.html', ...scripts.map((f) => 'tools/' + f)].map((f) => read(f)).join('\n');
check(!/from\s+['"](?!node:)[a-zA-Z@][^'"]*['"]/.test(allJs), '无第三方包依赖（import 仅 node: 内置模块）');
check(!/<script[^>]+src=/i.test(read('index.html')) && !/<link[^>]+href=["']https?:/i.test(read('index.html')), '页面无外链脚本与样式');

section('4. 语法与密钥');
const html = read('index.html');
const keyHits = (html.match(/sk-[A-Za-z0-9_-]{16,}/g) || []).filter((m) => !/^sk-x+$/i.test(m));
check(keyHits.length === 0, '页面无长串密钥（占位符 sk-xxxx 不算）', keyHits.join(', '));
const script = html.match(/<script>([\s\S]*?)<\/script>/);
let syntaxErr = null;
try { new vm.Script(script[1], { filename: 'index.html#inline' }); } catch (e) { syntaxErr = e.message; }
check(!!script && !syntaxErr, '内联脚本语法正确', syntaxErr || '');

section('5. 数据路径');
['ai_interviewer_history_v1', 'ai_interviewer_logs_v1', 'ai_interviewer_settings', 'ai_interviewer_last_deleted_v1'].forEach((k) => check(html.indexOf(k) >= 0, '数据键存在 ' + k));

section('6. 快速冒烟');
try {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'tools', 'smoke.mjs')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  check(out.indexOf('全部通过') >= 0, '冒烟脚本快速回归通过', '输出未含通过标记');
  const m = out.match(/全部通过：(\d+) 项断言/);
  if (m) console.log('  断言数：' + m[1]);
} catch (e) {
  check(false, '冒烟脚本快速回归通过', String(e.stdout || e.message).split('\n').slice(-2).join(' '));
}

console.log('\n----------------------------------------');
console.log(bad === 0 ? '健康检查通过：依赖、入口、语法、密钥、数据路径与冒烟均正常' : '健康检查未通过：' + bad + ' 项异常');
process.exit(bad === 0 ? 0 : 1);
