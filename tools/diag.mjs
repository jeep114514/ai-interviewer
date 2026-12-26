/**
 * 排错复现：按第 2 次报告工作流程跑一局离线面试，打印定位所需的关键日志行。
 * 用法：node tools/diag.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'index.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

const store = {};
const reg = {};
const radios = mkEl('radios');
['offline', 'direct'].forEach((m) => radios.appendChild(Object.assign(mkEl('div'), { dataset: { mode: m } })));
reg['mode-radios'] = radios;
const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  Blob, URL, TextDecoder, TextEncoder, AbortController,
  fetch: () => { throw new Error('离线复现不应联网'); },
  Promise, JSON, Math, Date, Object, Array, String, Number, Error, Set, Map, isNaN, parseInt, parseFloat, RegExp
};
sandbox.window = { scrollTo() { }, confirm: () => true, localStorage: undefined };
sandbox.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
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

reg['job-input'].value = '护士';
reg['btn-start'].onclick();
await sleep(80);
reg['btn-start'].onclick();
const ANSWER = '我负责病房护理评估，先核对医嘱再执行并记录，遇到变化第一时间通知医生并留痕，带教新人 5 名。';
for (let i = 0; i < 6; i++) {
  await sleep(320);
  reg['answer-input'].value = ANSWER + '（第' + (i + 1) + '题）';
  reg['btn-send'].onclick();
  await sleep(120);
}
await sleep(400);

const stored = JSON.parse(store.ai_interviewer_history_v1 || '[]');
const logs = JSON.parse(store.ai_interviewer_logs_v1 || '[]');
const errCards = reg.msgs.children.filter((c) => c.className.indexOf('err-card') >= 0);
const toasts = reg['toast-wrap'].children.map((c) => c.textContent);

console.log('== 关键日志（末 8 行） ==');
logs.slice(-8).forEach((l) => console.log('  [' + l.level + '] ' + l.msg + (l.detail ? ' — ' + l.detail : '')));
console.log('== 页面可见结果 ==');
console.log('  主存记录数：' + stored.length);
console.log('  错误卡片：' + (errCards.length ? errCards[errCards.length - 1].textContent.slice(0, 120) : '无'));
console.log('  提示：' + (toasts.filter((t) => t.indexOf('记录未保存') > 0).pop() || '无'));
console.log('== 结论 ==');
console.log('  ' + (stored.length === 1 ? '保存成功' : '保存失败：记录未写入主存'));
