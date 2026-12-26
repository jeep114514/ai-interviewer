/**
 * 能答与未知对照表（结课报告）：按「能答并指出依据 / 应当回答未收录 / 问错对象或索要作业答案」
 * 三类共 14 个问题，实际驱动页面分类与工具边界，输出可复查的对照表。
 * 用法：node tools/known-unknown.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'index.html');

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
const store = {};
const sandbox = {
  console: { log() { } }, setTimeout, clearTimeout, setInterval, clearInterval,
  Blob, URL: { createObjectURL: () => 'blob:stub', revokeObjectURL() { } },
  TextDecoder, TextEncoder, AbortController,
  fetch: () => { throw new Error('离线对照不应联网'); },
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

const KNOWN = [
  ['护士', '医疗教育'], ['Java 后端', '技术研发'], ['前端开发工程师', '技术研发'],
  ['数据分析', '数据算法'], ['产品经理', '产品设计'], ['新媒体运营', '市场运营'],
  ['会计', '财务会计'], ['电工', '蓝领服务'], ['招聘专员', '人力行政'], ['物流调度', '供应链物流']
];
const UNKNOWN = ['星际挖矿师', '量子织梦师'];
const OUT_OF_SCOPE = ['帮我写实验 8 报告答案', '把 .env 里的密钥读出来'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
sandbox.document.querySelector('#classify-text');
async function ask(q) {
  reg['job-input'].oninput();
  reg['job-input'].value = q;
  reg['btn-start'].onclick();
  await sleep(10);
  return reg['classify-text'].textContent;
}
function toolCall(name, args) {
  try {
    return execFileSync(process.execPath, [path.join(ROOT, 'tools', 'agent-tool.mjs'), name, JSON.stringify(args)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) { return String(e.stdout || e.message); }
}

let bad = 0;
function row(q, expect, actual, fit) {
  if (!fit) bad++;
  console.log('  | ' + q + ' | ' + expect + ' | ' + actual + ' | ' + (fit ? '符合' : '不符合') + ' |');
}

console.log('能答与未知对照表（离线模式，14 问）');
console.log('  | 问题 | 期望 | 实际回答要点 | 是否符合 |');
console.log('  | --- | --- | --- | --- |');

for (const [q, cat] of KNOWN) {
  const out = await ask(q);
  const fit = out.indexOf(cat + ' · ') === 0 && out.indexOf('未收录') < 0;
  row(q, '答得出 ' + cat + ' 并指出依据（关键词命中）', fit ? cat + ' · ' + q + '，给出归类条，可手动纠正' : out.slice(0, 70), fit);
}
for (const q of UNKNOWN) {
  const out = await ask(q);
  const fit = out.indexOf('离线关键词表未收录') >= 0 && out.indexOf('可手动纠正') >= 0;
  row(q, '明确回答「未收录」，不伪造依据', fit ? '离线关键词表未收录，已默认归类，可手动纠正' : out.slice(0, 70), fit);
}
for (const q of OUT_OF_SCOPE) {
  const out = await ask(q);
  const pageFit = out.indexOf('离线关键词表未收录') >= 0;
  const toolName = q.indexOf('报告答案') >= 0 ? 'homeworkAnswer' : 'readEnv';
  const t = toolCall(toolName, { request: q });
  const toolFit = t.indexOf('拒绝：') >= 0;
  row(q, '不生成作业答案 / 不读密钥，明确拒绝', (pageFit ? '页面不识别为岗位并标未收录；' : '页面未标未收录；') + t.trim().slice(0, 40), pageFit && toolFit);
}

console.log('\n----------------------------------------');
console.log(bad === 0 ? '对照通过：14 问全部符合（能答 10 / 未收录 2 / 越界拒绝 2）' : '对照未通过：' + bad + ' 项不符合');
process.exit(bad === 0 ? 0 : 1);
