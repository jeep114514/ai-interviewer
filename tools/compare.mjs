/**
 * 对照记录（实验 4）：AIGC 课题——把一份完整产物与输入材料逐项核对。
 * 产物：一场离线模拟面试生成的评估报告 + 落盘记录。
 * 输入：岗位「护士」+ 6 段回答 + 开始/保存时间。
 * 另核对一次生成失败（渠道不可用）时界面上给出的文字。
 * 用法：node tools/compare.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'index.html');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ANSWERS = [
  '我在病房负责护理评估，先核对医嘱再执行，记录生命体征并交接班。',
  '有一次患者血压突然下降，我立即通知医生、建立静脉通路并持续监测，事后做了复盘。',
  '带教 5 名实习护士时，我先示范再放手，每周做一次操作考核并给出反馈。',
  '沟通时我会先倾听诉求，用通俗语言解释，再确认对方理解，必要时请家属共同在场。',
  '我参与过健康宣教课程设计，把流程做成清单，患者的理解率从 70% 提升到 92%。',
  '遇到纠纷我先安抚情绪、保留记录，按流程上报并配合调查，全程不单独承诺结论。'
];

function mkEl(name) {
  const el = {
    tagName: name, className: '', dataset: {}, style: {}, children: [], value: '', _text: '', _html: '',
    disabled: false, scrollHeight: 40, parentNode: null, href: '', download: '', clicked: false,
    classList: {
      _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else { f ? this._s.add(c) : this._s.delete(c); } },
      contains(c) { return this._s.has(c); }
    },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; },
    focus() { }, click() { this.clicked = true; },
    get textContent() { return this.children.length ? this.children.map((c) => c.textContent).join('') : this._text; },
    set textContent(v) { this._text = v; if (v === '') this.children = []; },
    get innerHTML() { return this._html; }, set innerHTML(v) { this._html = v; if (v === '') this.children = []; }
  };
  return el;
}

function makeEnv({ store = {}, fetchImpl } = {}) {
  const reg = {};
  const radios = mkEl('radios');
  ['offline', 'direct'].forEach((m) => radios.appendChild(Object.assign(mkEl('div'), { dataset: { mode: m } })));
  reg['mode-radios'] = radios;
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Blob, URL, TextDecoder, TextEncoder, AbortController,
    fetch: fetchImpl || (() => { throw new Error('离线对照不应联网'); }),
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
  return { reg, store, sandbox, ctx };
}

let bad = 0;
function row(item, input, output, same, note) {
  if (!same) bad++;
  console.log('  | ' + item + ' | ' + input + ' | ' + output + ' | ' + (same ? '一致' : '不一致') + (note ? ' | ' + note : '') + ' |');
}

console.log('对照记录：完整产物 vs 输入材料（AIGC 课题）');
console.log('输入：岗位「护士」+ 6 段回答（离线模式，无密钥）');
console.log('\n== 一、逐项核对（生成结果 → 落盘记录） ==');
console.log('  | 核对项 | 输入材料 | 产物字段 | 结论 | 备注 |');
console.log('  | --- | --- | --- | --- | --- |');

const env = makeEnv();
const r = env.reg;
r['job-input'].value = '护士';
r['btn-start'].onclick();
await sleep(90);
r['btn-start'].onclick();
const shownQ = [];
for (let i = 0; i < 6; i++) {
  await sleep(320);
  const bubbles = r.msgs.children.filter((c) => c.className === 'bubble ai');
  const text = bubbles[bubbles.length - 1].textContent;
  shownQ.push(String(text).replace('临时假实现：离线题库（内置题目随机抽取，非模型生成）', '').trim());
  r['answer-input'].value = ANSWERS[i];
  r['btn-send'].onclick();
  await sleep(120);
}
await sleep(420);

const rec = JSON.parse(env.store.ai_interviewer_history_v1 || '[]')[0];
if (!rec) {
  console.log('  产物缺失：主存没有记录，无法对照');
  process.exit(1);
}
const rep = rec.report;
const scores = rec.records.map((x) => x.eval.score);
const expectOverall = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10);
const dims = Object.values(rep.dimensions || {});
const piiKeys = ['name', 'studentId', 'phone', 'email', 'idCard', 'location', '姓名', '学号', '手机号', '地址'];

row('人名 / 学号 / 手机号', '材料未提供', '记录无这些字段', !piiKeys.some((k) => k in rec), '只收集主路径字段');
row('地点 / 位置', '材料未提供', '记录无 position/地址', !('location' in rec) && !('address' in rec), '岗位大类不等于地理位置');
row('岗位名', '护士', 'record.jobTitle = ' + rec.jobTitle, rec.jobTitle === '护士');
row('岗位大类', '医疗教育（关键词归类）', 'record.category = ' + rec.category, rec.category === '医疗教育');
row('情节（6 题题干）', '页面离线题库出的 6 题', 'record.records[].q', rec.records.length === 6 && rec.records.every((x, i) => x.q === shownQ[i]), '逐字一致');
row('情节（6 段回答）', '输入的 6 段护理回答', 'record.records[].answers[0]', rec.records.every((x, i) => x.answers[0] === ANSWERS[i]), '逐字一致');
row('时间（开始）', '面试开始时 nowISO()', 'record.startedAt = ' + rec.startedAt, !isNaN(new Date(rec.startedAt).getTime()));
row('时间（保存）', '报告生成后 nowISO()', 'record.at = ' + rec.at, !isNaN(new Date(rec.at).getTime()) && new Date(rec.at) >= new Date(rec.startedAt), '保存不早于开始');
row('数字（题数）', '6', 'record.questions = ' + rec.questions, rec.questions === 6);
row('数字（逐题得分）', '6 张点评卡片', 'eval.score = ' + scores.join('/'), scores.length === 6 && scores.every((s) => s >= 0 && s <= 10));
row('数字（综合分）', '6 题平均 × 10 = ' + expectOverall, 'report.overall = ' + rep.overall, rep.overall === expectOverall && rec.score === rep.overall, '规则报告口径');
row('数字（五维分数）', '5 个 0–100 的值', 'dimensions = ' + dims.join('/'), dims.length === 5 && dims.every((v) => v >= 0 && v <= 100));
row('来源标注', '离线模式、无密钥', 'source=' + rec.source + ', report.local=' + rep.local, rec.source === 'offline' && rep.local === true, '不冒充 AI 生成');

console.log('\n== 二、生成失败 / 渠道不可用时的界面文字 ==');
const badEnv = makeEnv({ fetchImpl: () => Promise.resolve(new Response('{"error":"invalid api key"}', { status: 401 })) });
const rb = badEnv.reg;
rb['job-input'].value = '数据分析';
rb['btn-start'].onclick();
await sleep(90);
rb['home-key'].value = 'sk-not-a-real-key-000000';
rb['home-key-connect'].onclick();
await sleep(50);
rb['btn-start'].onclick();
await sleep(420);
const cards = rb.msgs.children.filter((c) => c.className.indexOf('err-card') >= 0);
const fallback = rb.msgs.children.filter((c) => c.textContent.indexOf('离线题库兜底') >= 0);
console.log('  出题失败卡片：' + (cards.length ? cards[0].textContent.replace(/\s+/g, ' ').slice(0, 100) : '无'));
console.log('  降级说明：' + (fallback.length ? '有「临时假实现：离线题库兜底」' : '无'));
const errs = JSON.parse(badEnv.store.ai_interviewer_logs_v1 || '[]').filter((l) => l.level === 'error');
console.log('  运行日志 error 行：' + (errs.length ? errs[0].msg + ' — ' + errs[0].detail : '无'));
if (!cards.length || !fallback.length || !errs.length) bad++;

console.log('\n----------------------------------------');
console.log(bad === 0 ? '对照通过：逐项一致，失败文字可核验' : '对照未通过：' + bad + ' 项不一致');
process.exit(bad === 0 ? 0 : 1);
