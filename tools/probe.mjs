/**
 * 实测：按 docs/api.md 的约定，实际调用核心接口 saveInterviewRecord / getInterviewRecord。
 * 用法：node tools/probe.mjs        （与约定不一致时退出码 1）
 *
 * 覆盖实验 3 第 4 节要求：成功与失败各调用一次、页面上看到的提示、
 * 违反字段规则被拒绝、重启程序后数据仍在。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'index.html');
const HISTORY_KEY = 'ai_interviewer_history_v1';
const LOG_KEY = 'ai_interviewer_logs_v1';

/* ---------------- 最小 DOM 桩（与 smoke.mjs 同构） ---------------- */
function mkEl(name) {
  const el = {
    tagName: name, className: '', dataset: {}, style: {}, children: [], value: '', _text: '', _html: '',
    disabled: false, scrollHeight: 40, parentNode: null, href: '', download: '', clicked: false,
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else { f ? this._s.add(c) : this._s.delete(c); } },
      contains(c) { return this._s.has(c); }
    },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; },
    focus() { }, click() { this.clicked = true; },
    get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text; },
    set textContent(v) { this._text = v; if (v === '') this.children = []; },
    get innerHTML() { return this._html; },
    set innerHTML(v) { this._html = v; if (v === '') this.children = []; }
  };
  return el;
}

function makeEnv(store) {
  const reg = {};
  const radios = mkEl('radios');
  ['offline', 'direct'].forEach((m) => radios.appendChild(Object.assign(mkEl('div'), { dataset: { mode: m } })));
  reg['mode-radios'] = radios;

  const sandbox = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    Blob, URL, TextDecoder, TextEncoder, AbortController,
    fetch: () => { throw new Error('本实测不应发起网络请求'); },
    Promise, JSON, Math, Date, Object, Array, String, Number, Error, Set, Map,
    isNaN, parseInt, parseFloat, RegExp
  };
  sandbox.window = { scrollTo() { }, confirm: () => true, localStorage: undefined };
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  sandbox.document = {
    body: mkEl('body'),
    createElement: (t) => mkEl(t),
    createTextNode: (t) => { const n = mkEl('#text'); n.textContent = t; return n; },
    querySelector(sel) {
      if (sel[0] === '#') { const id = sel.slice(1); return (reg[id] = reg[id] || mkEl(id)); }
      return mkEl('x');
    }
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  return { reg, store, ctx, sandbox };
}

function runApp(env) {
  const code = fs.readFileSync(HTML, 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  new vm.Script(code, { filename: 'index.html#inline' }).runInContext(env.ctx);
}

function makeRecord(over) {
  return Object.assign({
    id: 'iv-probe-001',
    at: '2026-11-09T06:20:00.000Z',
    startedAt: '2026-11-09T06:18:00.000Z',
    jobTitle: '护士',
    category: '医疗教育',
    source: 'offline',
    failed: false,
    score: 70,
    questions: 1,
    records: [{ q: '请介绍你的专业背景', answers: ['我在病房负责护理评估'], eval: { score: 7 } }],
    report: {
      overall: 70, local: true,
      dimensions: { '专业知识': 70, '项目经验': 65, '沟通表达': 78, '逻辑思维': 67, '岗位匹配': 62 },
      strengths: ['完成了作答'], weaknesses: ['缺少量化结果'], suggestions: ['用 STAR 结构组织回答'],
      summary: '离线规则评测（临时假实现）'
    }
  }, over || {});
}

let failed = 0;
function check(cond, label) {
  if (cond) console.log('  与约定一致：是');
  else { failed++; console.log('  与约定一致：否 —— ' + label); }
}
function show(label, value) { console.log('  ' + label + ' ' + JSON.stringify(value)); }
function stored(store) { return JSON.parse(store[HISTORY_KEY] || '[]'); }

/* ---------------- 实测 ---------------- */
console.log('实测：核心接口 saveInterviewRecord（约定见 docs/api.md）');
const store = {};
const envA = makeEnv(store);
runApp(envA);
const api = envA.sandbox.window.AIInterviewer;

console.log('\n== 1. 成功调用一次 ==');
const r1 = api.saveInterviewRecord(makeRecord());
show('返回：', r1);
check(r1.ok === true && r1.code === 'OK' && r1.data.id === 'iv-probe-001' && r1.data.count === 1, '成功返回结构');
show('主存：', { key: HISTORY_KEY, count: stored(store).length });
check(stored(store).length === 1, '成功写入主存');

console.log('\n== 2. 失败调用一次（缺必填字段，在页面上触发）==');
const r2 = api.saveInterviewRecord(makeRecord({ id: 'iv-probe-002', jobTitle: '' }));
show('返回：', r2);
const toasts = envA.reg['toast-wrap'].children.map((c) => c.textContent);
const pageHint = toasts.filter((t) => t.indexOf('缺少必填字段') >= 0).pop() || '(未找到)';
console.log('  页面提示：' + pageHint);
check(r2.ok === false && r2.code === 'MISSING_FIELD' && pageHint.indexOf('记录未保存') > 0, '失败返回与页面提示');

console.log('\n== 3. 违反字段规则的数据被拒绝 ==');
const r3 = api.saveInterviewRecord(makeRecord());
show('重复编号：', r3);
const r4 = api.saveInterviewRecord(makeRecord({ id: 'iv-probe-003', score: 130 }));
show('评分越界：', r4);
const r5 = api.saveInterviewRecord(makeRecord({ id: 'iv-probe-004', category: '不存在的大类' }));
show('非法枚举：', r5);
show('拒绝后的记录条数：', stored(store).length);
check(r3.code === 'DUPLICATE_ID' && r4.code === 'OUT_OF_RANGE' && r5.code === 'INVALID_ENUM' && stored(store).length === 1, '非法数据被拒绝且未落盘');
const errs = JSON.parse(store[LOG_KEY] || '[]').filter((l) => l.level === 'error');
show('error 日志（末 3 条）：', errs.slice(-3).map((l) => l.msg + ' — ' + l.detail));

console.log('\n== 4. 重启程序后，刚才写入的数据是否仍在 ==');
const envB = makeEnv(store);   // 全新的 vm 上下文 + 同一份 localStorage，等价于关闭页面再打开
runApp(envB);
const apiB = envB.sandbox.window.AIInterviewer;
const r6 = apiB.getInterviewRecord('iv-probe-001');
show('重启后查询：', { ok: r6.ok, code: r6.code, id: r6.data && r6.data.id, jobTitle: r6.data && r6.data.jobTitle, category: r6.data && r6.data.category, score: r6.data && r6.data.score, at: r6.data && r6.data.at });
console.log('  结论：' + (r6.ok && r6.data.jobTitle === '护士' ? '数据仍在' : '数据丢失'));
check(r6.ok === true && r6.code === 'OK' && r6.data.score === 70, '重启后可读回');
const r7 = apiB.getInterviewRecord('iv-not-exist');
show('查不存在的编号：', r7);
check(r7.ok === false && r7.code === 'NOT_FOUND', 'NOT_FOUND 约定');

console.log('\n----------------------------------------');
console.log(failed === 0 ? '实测通过：4 组调用均与 docs/api.md 一致' : `实测不一致：${failed} 处`);
process.exit(failed === 0 ? 0 : 1);
