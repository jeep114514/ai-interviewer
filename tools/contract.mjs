/**
 * 契约测试（实验 5）：依据 docs/api.md 与 CONTRACT.md 的约定编写，不依据现有代码。
 * 检查：成功/失败返回字段齐全、类型正确、失败码在约定之内、写入被拒绝时不落盘。
 * 用法：node tools/contract.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'index.html');
const API_DOC = fs.readFileSync(path.join(ROOT, 'docs', 'api.md'), 'utf8');
const CONTRACT = fs.readFileSync(path.join(ROOT, 'CONTRACT.md'), 'utf8');

/* 从约定文件提取规则，不从实现代码提取 */
const CONTRACT_CODES = ['OK', 'MISSING_FIELD', 'DUPLICATE_ID', 'INVALID_FIELD', 'INVALID_ENUM', 'OUT_OF_RANGE', 'WRITE_FAILED', 'NOT_FOUND'].filter((c) => API_DOC.indexOf(c) >= 0);
const FIELDS = ['id', 'at', 'startedAt', 'jobTitle', 'category', 'source', 'failed', 'score', 'questions', 'records', 'report'].filter((f) => CONTRACT.indexOf('`' + f + '`') >= 0);
const SUCCESS_KEYS = ['ok', 'code', 'data', 'message'];
const FAIL_KEYS = ['ok', 'code', 'data', 'message'];

let bad = 0;
function ok(cond, msg) { if (cond) console.log('  PASS ' + msg); else { bad++; console.log('  FAIL ' + msg); } }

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
function makeEnv(store) {
  const reg = {};
  const radios = mkEl('radios');
  ['offline', 'direct'].forEach((m) => radios.appendChild(Object.assign(mkEl('div'), { dataset: { mode: m } })));
  reg['mode-radios'] = radios;
  const sandbox = {
    console: { log() { } }, setTimeout, clearTimeout, setInterval, clearInterval,
    Blob, URL, TextDecoder, TextEncoder, AbortController,
    fetch: () => { throw new Error('契约测试不应联网'); },
    Promise, JSON, Math, Date, Object, Array, String, Number, Error, Set, Map, isNaN, parseInt, parseFloat, RegExp
  };
  sandbox.window = { scrollTo() { }, confirm: () => true, localStorage: undefined };
  sandbox.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  sandbox.document = {
    body: mkEl('body'), createElement: (t) => mkEl(t),
    createTextNode: (t) => { const n = mkEl('#text'); n.textContent = t; return n; },
    querySelector(sel) { if (sel[0] === '#') { const id = sel.slice(1); return (reg[id] = reg[id] || mkEl(id)); } return mkEl('x'); }
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  const code = fs.readFileSync(HTML, 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  new vm.Script(code, { filename: 'index.html#inline' }).runInContext(ctx);
  return { reg, store, api: sandbox.window.AIInterviewer };
}

const store = {};
const env = makeEnv(store);
const api = env.api;

console.log('契约测试：依据 docs/api.md / CONTRACT.md（不读取实现规则）');
console.log('约定失败码共 ' + CONTRACT_CODES.length + ' 个：' + CONTRACT_CODES.join(', '));
console.log('约定记录字段共 ' + FIELDS.length + ' 个：' + FIELDS.join(', '));

function record(over) {
  return Object.assign({
    id: 'iv-contract-001', at: '2026-11-28T06:20:00.000Z', startedAt: '2026-11-28T06:18:00.000Z',
    jobTitle: '护士', category: '医疗教育', source: 'offline', failed: false, score: 70, questions: 1,
    records: [{ q: '请介绍你的专业背景', answers: ['我在病房负责护理评估'], eval: { score: 7 } }],
    report: { overall: 70, local: true, dimensions: {}, strengths: [], weaknesses: [], suggestions: [], summary: '离线规则评测' }
  }, over || {});
}

console.log('\n== 1. 成功返回字段与类型 ==');
const r1 = api.saveInterviewRecord(record());
SUCCESS_KEYS.forEach((k) => ok(Object.prototype.hasOwnProperty.call(r1, k), '成功返回含字段 ' + k));
ok(r1.ok === true && r1.code === 'OK', 'ok 为 true、code 为约定成功码 OK');
ok(typeof r1.message === 'string' && r1.message.length > 0, 'message 为非空字符串');
ok(r1.data && typeof r1.data.id === 'string' && typeof r1.data.at === 'string' && typeof r1.data.count === 'number', 'data 含 id(string)/at(string)/count(number)');

console.log('\n== 2. 记录字段齐全（按 CONTRACT.md 字段表） ==');
const stored = JSON.parse(store.ai_interviewer_history_v1 || '[]')[0];
FIELDS.forEach((f) => ok(stored && Object.prototype.hasOwnProperty.call(stored, f), '落盘记录含约定字段 ' + f));

console.log('\n== 3. 失败返回字段与失败码范围 ==');
const cases = [
  ['iv-contract-002', { id: 'iv-contract-002', jobTitle: '' }, 'MISSING_FIELD'],
  ['iv-contract-003', {}, 'DUPLICATE_ID'],
  ['iv-contract-004', { id: 'iv-contract-004', score: 130 }, 'OUT_OF_RANGE'],
  ['iv-contract-005', { id: 'iv-contract-005', category: '不存在' }, 'INVALID_ENUM'],
  ['iv-contract-006', { id: 'iv-BAD!.', questions: 0 }, 'INVALID_FIELD']
];
cases.forEach((c) => {
  const r = api.saveInterviewRecord(record(c[1]));
  FAIL_KEYS.forEach((k) => ok(Object.prototype.hasOwnProperty.call(r, k), c[2] + ' 失败返回含字段 ' + k));
  ok(r.ok === false && r.code === c[2], c[2] + ' 返回 ok=false 且 code 在约定内');
  ok(CONTRACT_CODES.indexOf(r.code) >= 0, c[2] + ' 的失败码属于约定集合');
  ok(r.data === null && typeof r.message === 'string' && r.message.length > 0, c[2] + ' 的 data 为 null、message 可直接展示');
});
const notFound = api.getInterviewRecord('iv-no-such');
ok(notFound.ok === false && CONTRACT_CODES.indexOf(notFound.code) >= 0 && notFound.code === 'NOT_FOUND', '查询失败码 NOT_FOUND 在约定内');
ok(JSON.parse(store.ai_interviewer_history_v1 || '[]').length === 1, '所有失败用例均未落盘');

console.log('\n----------------------------------------');
console.log(bad === 0 ? '契约测试通过：字段齐全、类型正确、失败码均在约定内' : '契约测试失败：' + bad + ' 项不一致');
process.exit(bad === 0 ? 0 : 1);
