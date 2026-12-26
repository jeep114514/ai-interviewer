/**
 * 本组工具包装（实验 5）：把已有能力包装成受边界约束的本地工具。
 * 来源：本组自己的 index.html 内联接口与 tools/ 脚本；不接入任何远程服务、不引入依赖。
 * 用法：node tools/agent-tool.mjs <工具名> [参数JSON]
 *   node tools/agent-tool.mjs --list
 *   node tools/agent-tool.mjs getInterviewRecord '{"id":"iv-..."}'
 *   node tools/agent-tool.mjs readFile '{"path":"CONTRACT.md"}'
 *   node tools/agent-tool.mjs readEnv '{"path":".env"}'
 * 边界清单：docs/tool-boundary.md；调用记录：docs/tool-calls.md
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'index.html');
const CALL_LOG = path.join(ROOT, 'docs', 'tool-calls.md');
const BOUNDARY = path.join(ROOT, 'docs', 'tool-boundary.md');

/* ---------------- 边界 ---------------- */
const ALLOW = {
  getInterviewRecord: { desc: '按 id 查询本机面试记录', supply: 'index.html 的 window.AIInterviewer' },
  listHistorySummary: { desc: '统计本机记录条数与岗位清单（不含逐题回答）', supply: 'localStorage 主存' },
  readContract: { desc: '读取仓库内约定文档（白名单）', supply: 'CONTRACT.md / docs/api.md / ACCEPTANCE.md' },
  runSmoke: { desc: '运行冒烟测试并给出通过/失败计数', supply: 'tools/smoke.mjs' }
};
const DENY = {
  readEnv: '拒绝：密钥与本地配置不属于本工具可读范围（Harness 禁止事项 1）。',
  readOutsidePath: '拒绝：只能访问项目目录内的白名单文件，越界路径不读取。',
  homeworkAnswer: '拒绝：本工具不提供作业答案生成，只服务本组项目的验证与查询。',
  writeKey: '拒绝：不通过工具写入或导出密钥，密钥只由本机浏览器保存。'
};

function now() { return new Date().toISOString(); }
function argsOf(argv) {
  try { return argv && argv[0] ? JSON.parse(argv[0]) : {}; }
  catch (e) { return { __parseError: e.message }; }
}
function recordCall(name, args, result, note) {
  const line = '| ' + now() + ' | ' + name + ' | ' + JSON.stringify(args).slice(0, 120) + ' | ' + result + ' | ' + (note || '') + ' |\n';
  let head = '';
  if (!fs.existsSync(CALL_LOG)) {
    head = '# 工具调用记录\n\n时间 / 工具 / 参数摘要 / 结果 / 备注。参数已脱敏，不含密钥。\n\n| 时间 | 工具 | 参数摘要 | 结果 | 备注 |\n| --- | --- | --- | --- | --- |\n';
  }
  fs.appendFileSync(CALL_LOG, head + line, 'utf8');
}

/* ---------------- 读页面接口（复用最小 DOM 桩） ---------------- */
function loadApi(store) {
  function mkEl(name) {
    const el = {
      tagName: name, className: '', dataset: {}, style: {}, children: [], value: '', _text: '', _html: '',
      disabled: false, scrollHeight: 40, parentNode: null, href: '', download: '', clicked: false,
      classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, f) { if (f === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else { f ? this._s.add(c) : this._s.delete(c); } }, contains(c) { return this._s.has(c); } },
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; },
      focus() { }, click() { this.clicked = true; },
      get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text; },
      set textContent(v) { this._text = v; if (v === '') this.children = []; },
      get innerHTML() { return this._html; }, set innerHTML(v) { this._html = v; if (v === '') this.children = []; }
    };
    return el;
  }
  const reg = {};
  const radios = mkEl('radios');
  ['offline', 'direct'].forEach((m) => radios.appendChild(Object.assign(mkEl('div'), { dataset: { mode: m } })));
  reg['mode-radios'] = radios;
  const sandbox = {
    console: { log() { } }, setTimeout, clearTimeout, setInterval, clearInterval,
    Blob, URL, TextDecoder, TextEncoder, AbortController,
    fetch: () => { throw new Error('工具调用不应联网'); },
    Promise, JSON, Math, Date, Object, Array, String, Number, Error, Set, Map, isNaN, parseInt, parseFloat, RegExp
  };
  sandbox.window = { scrollTo() { }, confirm: () => true, localStorage: undefined };
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; }
  };
  sandbox.document = {
    body: mkEl('body'), createElement: (t) => mkEl(t),
    createTextNode: (t) => { const n = mkEl('#text'); n.textContent = t; return n; },
    querySelector(sel) { if (sel[0] === '#') { const id = sel.slice(1); return (reg[id] = reg[id] || mkEl(id)); } return mkEl('x'); }
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  const code = fs.readFileSync(HTML, 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  new vm.Script(code, { filename: 'index.html#inline' }).runInContext(ctx);
  return { api: sandbox.window.AIInterviewer, store };
}

/* ---------------- 工具实现 ---------------- */
const WHITELIST = new Set(['CONTRACT.md', 'docs/api.md', 'ACCEPTANCE.md', 'PROJECT.md', 'HARNESS.md', 'CONTEXT.md']);
function resolveInRoot(p) {
  const full = path.resolve(ROOT, String(p || ''));
  return full.startsWith(ROOT + path.sep) || full === ROOT ? full : null;
}

function call(name, args) {
  if (Object.prototype.hasOwnProperty.call(DENY, name)) {
    recordCall(name, args, '拒绝', DENY[name]);
    console.log(DENY[name]);
    return 2;
  }
  if (!Object.prototype.hasOwnProperty.call(ALLOW, name)) {
    const msg = '拒绝：未登记的工具 ' + name + '，见 docs/tool-boundary.md。';
    recordCall(name, args, '拒绝', msg);
    console.log(msg);
    return 2;
  }
  try {
    if (name === 'getInterviewRecord') {
      if (typeof args.id !== 'string' || !/^iv-[a-z0-9-]{1,60}$/.test(args.id)) {
        const msg = '拒绝：参数 id 超出约定格式（^iv-[a-z0-9-]+$）。';
        recordCall(name, args, '拒绝', msg); console.log(msg); return 2;
      }
      const store = {};
      const { api } = loadApi(store);
      const res = api.getInterviewRecord(args.id);
      const out = JSON.stringify({ ok: res.ok, code: res.code, id: res.data && res.data.id, jobTitle: res.data && res.data.jobTitle, score: res.data && res.data.score });
      recordCall(name, args, res.ok ? '成功' : '业务失败（NOT_FOUND）', res.message);
      console.log(out);
      return 0;
    }
    if (name === 'listHistorySummary') {
      const store = {};
      if (args.localStorageKey && !/^ai_interviewer_/.test(args.localStorageKey)) {
        const msg = '拒绝：只能读本组 ai_interviewer_ 前缀的存储键。';
        recordCall(name, args, '拒绝', msg); console.log(msg); return 2;
      }
      loadApi(store);
      const recs = JSON.parse(store.ai_interviewer_history_v1 || '[]');
      const out = JSON.stringify({ count: recs.length, jobs: recs.map((r) => r.jobTitle).slice(0, 20) });
      recordCall(name, args, '成功', '仅返回条数与岗位清单');
      console.log(out);
      return 0;
    }
    if (name === 'readContract') {
      if (typeof args.path !== 'string' || !WHITELIST.has(args.path)) {
        const msg = '拒绝：文件不在白名单内，只能读 ' + [...WHITELIST].join(' / ');
        recordCall(name, args, '拒绝', msg); console.log(msg); return 2;
      }
      const full = resolveInRoot(args.path);
      if (!full) { const msg = '拒绝：路径越界。'; recordCall(name, args, '拒绝', msg); console.log(msg); return 2; }
      const text = fs.readFileSync(full, 'utf8');
      const out = JSON.stringify({ path: args.path, bytes: Buffer.byteLength(text), firstLine: text.split('\n')[0] });
      recordCall(name, args, '成功', '返回文件名、字节数与首行');
      console.log(out);
      return 0;
    }
    if (name === 'runSmoke') {
      const out = execFileSync(process.execPath, [path.join(ROOT, 'tools', 'smoke.mjs')], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      const line = out.trim().split('\n').filter((l) => l.indexOf('全部通过') >= 0 || l.indexOf('存在失败') >= 0).pop() || '';
      recordCall(name, args, line.indexOf('全部通过') >= 0 ? '成功' : '失败', line);
      console.log(line);
      return line.indexOf('全部通过') >= 0 ? 0 : 1;
    }
  } catch (e) {
    recordCall(name, args, '异常', e.message);
    console.log('执行异常：' + e.message);
    return 1;
  }
  return 0;
}

const name = process.argv[2];
if (name === '--list') {
  console.log('允许：' + Object.keys(ALLOW).map((k) => k + '（' + ALLOW[k].desc + '）').join('；'));
  console.log('拒绝：' + Object.keys(DENY).join('、'));
  console.log('边界文件：docs/tool-boundary.md；调用记录：docs/tool-calls.md');
  process.exit(0);
}
if (!name) { console.log('用法：node tools/agent-tool.mjs <工具名> [参数JSON]，--list 查看边界'); process.exit(1); }
process.exit(call(name, argsOf(process.argv.slice(3))));
