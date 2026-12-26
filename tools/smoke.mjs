/**
 * 冒烟测试：不开浏览器，用最小 DOM 桩把 index.html 的主路径跑一遍。
 * 用法：node tools/smoke.mjs            （全部通过退出码 0，有失败退出码 1）
 *
 * 覆盖对应课件要求：
 *  ① 有一条能演示的主路径（离线即可走通）
 *  ② 数据能保存，不只活在聊天里（localStorage 记录 + 重新打开仍在）
 *  ③ 成功和失败都有明确结果（成功卡片/记录，失败卡片/日志/降级产出）
 *  ④ 不接正式接口也要用示例数据跑通（离线全程零网络请求）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'index.html');
const HTML_TEXT = fs.readFileSync(HTML, 'utf8');

/* ---------------- 最小 DOM 桩 ---------------- */
function mkEl(name) {
  const el = {
    tagName: name, className: '', dataset: {}, style: {}, children: [], value: '', _text: '', _html: '',
    disabled: false, scrollHeight: 40, parentNode: null, href: '', download: '', clicked: false,
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); },
      remove(c) { this._s.delete(c); },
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

function makeEnv({ store = {}, fetchImpl, confirmAnswer = true, failSettingsWrite = false } = {}) {
  const reg = {};
  const downloads = [];
  const urlStub = {
    createObjectURL: (blob) => { downloads.push(blob); return 'blob:stub/' + downloads.length; },
    revokeObjectURL() { }
  };
  const radios = mkEl('radios');
  ['offline', 'direct'].forEach((m) => radios.appendChild(Object.assign(mkEl('div'), { dataset: { mode: m } })));
  reg['mode-radios'] = radios;

  const sandbox = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    Blob, URL: urlStub, TextDecoder, TextEncoder, AbortController, fetch: fetchImpl,
    Promise, JSON, Math, Date, Object, Array, String, Number, Error, Set, Map, isNaN, parseInt, parseFloat, RegExp
  };
  sandbox.window = { scrollTo() { }, confirm: () => confirmAnswer, localStorage: undefined };
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { if (failSettingsWrite && k === 'ai_interviewer_settings') throw new Error('storage disabled'); store[k] = String(v); },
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
  sandbox.window.confirm = () => confirmAnswer;
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  return { reg, store, ctx, sandbox, downloads };
}

function runApp(env) {
  const code = fs.readFileSync(HTML, 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  new vm.Script(code, { filename: 'index.html#inline' }).runInContext(env.ctx);
}

/* ---------------- 断言工具 ---------------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
let total = 0;
function ok(cond, msg) {
  total++;
  if (cond) { console.log('  PASS ' + msg); } else { failed++; console.log('  FAIL ' + msg); }
}
function section(title) { console.log('\n== ' + title + ' =='); }

const bubbles = (reg, cls) => reg.msgs.children.filter((c) => c.className === cls);
const cardsOf = (reg, cls) => reg.msgs.children.filter((c) => c.className.indexOf(cls) >= 0);

/* 模拟一次 DeepSeek 流式响应 */
function sseResponse(text) {
  const chunks = text.match(/[\s\S]{1,6}/g) || [];
  const stream = new ReadableStream({
    start(c) {
      chunks.forEach((t) => c.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({ choices: [{ delta: { content: t } }] }) + '\n\n')));
      c.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
      c.close();
    }
  });
  return new Response(stream, { status: 200 });
}
function jsonResponse(obj) {
  return new Response(JSON.stringify({ choices: [{ message: { content: typeof obj === 'string' ? obj : JSON.stringify(obj) } }] }), {
    status: 200, headers: { 'Content-Type': 'application/json' }
  });
}

const ANSWER = '我负责订单服务，首先梳理调用链路，然后加缓存并异步化，把响应时间从 800ms 优化到 200ms，QPS 提升 3 倍，复盘后补齐了监控告警。';

/* ================= 场景 1：示例数据主路径（无 Key，全程离线） ================= */
async function scenarioOffline() {
  section('场景 1：离线示例数据主路径（要求 ① ④）');
  let net = 0;
  const env = makeEnv({ fetchImpl: () => { net++; throw new Error('离线不应发起网络请求'); } });
  runApp(env);
  const r = env.reg;

  ok(r['iv-mode-badge'].textContent === '离线模式', '默认进入离线模式');
  ok(r['log-list'].children.length >= 1, '启动即写运行日志');

  // 办事路径与假实现清单（本期新增）
  ok(r['guide-scene'].textContent.indexOf('把评估报告存进本机记录') > 0, '路径面板写明一条办事场景');
  ok(r['guide-steps'].children.length === 12, '路径面板有 12 步「操作 + 预期现象」');
  ok(r['guide-steps'].children[2].textContent.indexOf('操作：') === 0 && r['guide-steps'].children[2].textContent.indexOf('预期现象：') > 0, '每步都写操作与预期现象');
  const fakeTags = r['impl-list'].children.filter((c) => c.textContent.indexOf('临时假实现') >= 0);
  ok(fakeTags.length >= 4, '组成部分中至少 4 项标明临时假实现（实际 ' + fakeTags.length + ' 项）');
  ok(HTML_TEXT.indexOf('离线题库、规则点评、规则报告为临时假实现') > 0, '首页明确提示假实现（静态标记）');

  r['job-input'].value = '前端开发工程师';
  r['btn-start'].onclick();
  await sleep(80);
  ok(r['classify-text'].children[0].textContent.indexOf('技术研发') === 0, '岗位归类到「技术研发」（离线关键词表）');
  r['btn-start'].onclick();

  for (let i = 0; i < 6; i++) {
    await sleep(320);
    const q = bubbles(r, 'bubble ai');
    ok(!!q[q.length - 1] && q[q.length - 1].textContent.length > 5, `第 ${i + 1} 题已出（离线题库）`);
    r['answer-input'].value = ANSWER + '（第' + (i + 1) + '题）';
    r['btn-send'].onclick();
    await sleep(120);
  }
  await sleep(400);

  const evalCards = cardsOf(r, 'eval-card');
  ok(evalCards.length === 6, '每题都有即时点评卡片（共 ' + evalCards.length + ' 张）');
  ok(cardsOf(r, 'bubble ai').filter((b) => b.textContent.indexOf('临时假实现：离线题库') >= 0).length === 6, '6 道题均标明离线题库为临时假实现');
  ok(evalCards.filter((c) => c.textContent.indexOf('临时假实现：规则评分') >= 0).length === 6, '6 张点评均标明规则评分为临时假实现');
  ok(!r['view-report'].classList.contains('hidden'), '自动进入报告页');
  ok(Number(r['rp-score'].textContent) > 0, '报告有综合评分：' + r['rp-score'].textContent);
  ok(r['radar'].innerHTML.indexOf('<svg') === 0, '雷达图已渲染');
  ok(r['rp-meta'].textContent.indexOf('本次来源：离线规则评测（临时假实现）') === 0, '报告标注来源与假实现：' + r['rp-meta'].textContent);
  ok(net === 0, '离线主路径全程零网络请求（示例数据可跑通）');
  return env;
}

/* ================= 场景 2：数据能保存 + 历史记录（要求 ②） ================= */
async function scenarioPersist(env) {
  section('场景 2：数据保存与历史记录（要求 ②）');
  const r = env.reg;
  const stored = JSON.parse(env.store.ai_interviewer_history_v1 || '[]');
  ok(stored.length === 1, '面试记录已写入 localStorage：' + stored.length + ' 条');
  const rec = stored[0];
  ok(rec.jobTitle === '前端开发工程师' && rec.category === '技术研发', '记录含岗位与大类');
  ok(rec.questions === 6 && rec.records.length === 6, '记录含 6 题问答与点评');
  ok(typeof rec.score === 'number' && rec.report && rec.report.dimensions, '记录含综合分与报告维度');
  ok(rec.source === 'offline' && rec.failed === false, '记录标注来源与是否失败');
  ok(Object.keys(rec).indexOf('jobTitle') >= 0 && Object.keys(rec).indexOf('jobTitel') < 0, '字段名与 CONTRACT.md 一致（防止 jobTitle 拼错回归）');
  ok(JSON.parse(env.store.ai_interviewer_logs_v1 || '[]').some((l) => l.msg === '记录组装完成' && l.detail.indexOf('jobTitle') > 0 && l.detail.indexOf('岗位：前端开发工程师') > 0), '组装诊断日志写出正确字段名与岗位值');
  ok(cardsOf(r, 'ok-card').length === 1, '页面上有明确的「已保存」成功结果提示');
  ok(r['history-count'].textContent === '1', '顶栏记录数徽标更新为 1');

  r['btn-history'].onclick();
  await sleep(30);
  ok(!r['view-history'].classList.contains('hidden'), '可打开「记录」页');
  ok(r['history-list'].children.length === 1, '记录列表渲染 1 条');
  ok(r['history-summary'].textContent.indexOf('本机共保存 1 场面试') === 0, '记录页汇总正确：' + r['history-summary'].textContent);

  // 模拟「关掉页面重新打开」：同一个 localStorage 重新跑一遍应用
  const env2 = makeEnv({ store: env.store, fetchImpl: () => { throw new Error('no net'); } });
  runApp(env2);
  ok(env2.reg['history-count'].textContent === '1', '重新打开页面后记录仍在（数据不只在聊天里）');
  env2.reg['btn-history'].onclick();
  await sleep(20);
  ok(env2.reg['history-list'].children.length === 1, '重开后记录列表仍有 1 条');

  // 查看历史详情
  const viewBtn = env2.reg['history-list'].children[0].children[2].children[0];
  viewBtn.onclick();
  await sleep(30);
  ok(!env2.reg['view-report'].classList.contains('hidden'), '可查看历史记录详情（复用报告页）');
  ok(env2.reg['rp-meta'].textContent.indexOf('历史记录') === 0, '历史详情标注为历史记录：' + env2.reg['rp-meta'].textContent);
  ok(env2.reg['rp-review'].children.length === 6, '历史详情含 6 题回顾');

  // 导出 JSON 内容核对（把 B6 从人工核对升级为自动核对）
  env2.reg['btn-export'].onclick();
  await sleep(20);
  ok(env2.downloads.length === 1, '导出 JSON 触发一次文件下载');
  const exported = JSON.parse(await env2.downloads[0].text());
  ok(exported.app === 'AI 面试官' && exported.count === 1 && typeof exported.exportedAt === 'string', '导出外层结构含 exportedAt/app/count');
  ok(exported.records.length === 1 && exported.records[0].id === rec.id && exported.records[0].records.length === 6, '导出内容与主存记录逐项一致（含 6 题明细）');

  // 删除一条
  env2.reg['btn-history'].onclick();
  await sleep(20);
  const delBtn = env2.reg['history-list'].children[0].children[2].children[1];
  delBtn.onclick();
  await sleep(20);
  ok(JSON.parse(env2.store.ai_interviewer_history_v1).length === 0, '可删除单条记录');
  return env2;
}

/* ================= 场景 3：接入自己的 Key（AI 路径成功结果） ================= */
async function scenarioOnline() {
  section('场景 3：使用自己的 API Key 走通 AI 路径');
  const seen = [];
  const env = makeEnv({
    store: {},
    fetchImpl: (url, init) => {
      seen.push({ url, auth: init.headers.Authorization });
      const body = JSON.parse(init.body);
      const sys = body.messages[0].content;
      if (sys.indexOf('面试评分官') >= 0) return Promise.resolve(jsonResponse({ score: 9, strengths: ['细节到位'], gaps: [], referencePoints: ['量化结果'], followUp: '' }));
      if (sys.indexOf('面试评估专家') >= 0) return Promise.resolve(jsonResponse({ overall: 88, dimensions: { 专业知识: 90, 项目经验: 85, 沟通表达: 88, 逻辑思维: 86, 岗位匹配: 90 }, strengths: ['扎实'], weaknesses: ['深度'], suggestions: ['补细节'], summary: '整体优秀。' }));
      if (body.stream) return Promise.resolve(sseResponse('请讲讲你的性能优化经验。'));
      return Promise.resolve(jsonResponse('ok'));
    }
  });
  runApp(env);
  const r = env.reg;

  r['job-input'].value = 'Java 后端';
  r['btn-start'].onclick();
  await sleep(150);
  ok(r['classify-text'].children[0].textContent.indexOf('技术研发') === 0, '未接入时用离线关键词归类');

  r['home-key'].value = 'sk-smoke-own-key-123456';
  r['home-key-connect'].onclick();
  await sleep(60);
  ok(r['home-mode-badge'].textContent === '已接入 AI', '首页填入自己的 Key 后进入 AI 模式');
  ok(r['iv-mode-badge'].textContent === '已接入 AI', '面试页徽标同步为已接入 AI');

  r['btn-start'].onclick(); // 确认，开始面试
  await sleep(300);
  ok(seen.length > 0 && seen[0].auth === 'Bearer sk-smoke-own-key-123456', '请求头使用使用者自己的 Key');
  ok(seen[0].url === 'https://api.deepseek.com/v1/chat/completions', '请求发往 DeepSeek 官方接口');

  const q = bubbles(r, 'bubble ai');
  ok(q.length >= 1 && q[q.length - 1].textContent === '请讲讲你的性能优化经验。', '题目由 AI 生成（流式拼接完整）');

  r['answer-input'].value = ANSWER;
  r['btn-send'].onclick();
  await sleep(250);
  const evals = cardsOf(r, 'eval-card');
  ok(evals.length === 1, 'AI 点评卡片生成');
  ok(Number(evals[0].children[0].children[0].textContent) === 9, '点评分数来自模型：9');

  r['btn-finish'].onclick();
  await sleep(300);
  ok(Number(r['rp-score'].textContent) === 88, '报告分数来自模型：' + r['rp-score'].textContent);
  ok(r['rp-meta'].textContent.indexOf('本次来源：大模型评测') === 0, '报告标注来源为大模型');
  const rec = JSON.parse(env.store.ai_interviewer_history_v1 || '[]')[0];
  ok(rec && rec.source === 'ai', '记录来源标记为 ai');
  return env;
}

/* ================= 场景 4：失败也有明确结果（要求 ③） ================= */
async function scenarioFailure() {
  section('场景 4：失败路径（要求 ③ 成功和失败都有明确结果）');
  let mode3 = 'ask';
  const env = makeEnv({
    store: {},
    fetchImpl: () => {
      if (mode3 === 'ask') return Promise.resolve(new Response('{"error":"invalid api key"}', { status: 401 }));
      return Promise.resolve(new Response('{"error":"rate limit"}', { status: 429 }));
    }
  });
  runApp(env);
  const r = env.reg;

  r['job-input'].value = '数据分析';
  r['btn-start'].onclick();
  await sleep(150);
  r['home-key'].value = 'sk-bad-key-000000000000';
  r['home-key-connect'].onclick();
  await sleep(50);
  r['btn-start'].onclick(); // 确认开始面试，出题将失败
  await sleep(400);

  const errCards = cardsOf(r, 'err-card');
  ok(errCards.length >= 1, '出题失败时显示错误卡片（明确结果）');
  ok(errCards[0].children[1].textContent.indexOf('API Key 无效') >= 0, '错误卡片写明原因：' + errCards[0].children[1].textContent.slice(0, 40));
  ok(errCards[0].children[2].children[0].textContent === '重试出题', '出题失败卡片提供重试入口');
  ok(errCards[0].children[2].children[1].textContent === '查看日志', '错误卡片提供查看日志入口');
  ok(cardsOf(r, 'bubble ai').some((b) => b.textContent.indexOf('临时假实现：离线题库兜底') > 0), '失败后自动降级为离线题库出题，并标明临时假实现');

  mode3 = 'eval';
  r['answer-input'].value = ANSWER;
  r['btn-send'].onclick();
  await sleep(350);
  ok(cardsOf(r, 'err-card').length >= 2, '点评失败同样给出错误卡片');
  ok(cardsOf(r, 'eval-card').length >= 1, '点评失败仍有规则评测结果（不空场）');
  ok(cardsOf(r, 'bubble ai').length >= 2, '点评失败后面试继续（自动进入下一题）');

  mode3 = 'eval';
  r['btn-finish'].onclick();
  await sleep(400);
  ok(!r['view-report'].classList.contains('hidden'), '失败情况下仍能拿到报告页结果');
  ok(r['rp-score'].textContent !== '--', '降级报告有分数：' + r['rp-score'].textContent);
  ok(r['rp-summary'].children.some((c) => c.textContent.indexOf('大模型生成失败') >= 0), '报告明确标注失败与降级原因');

  const logs = JSON.parse(env.store.ai_interviewer_logs_v1 || '[]');
  ok(logs.some((l) => l.level === 'error'), '失败写入运行日志（可定位）：' + logs.filter((l) => l.level === 'error').length + ' 条 error');
  ok(!r['log-alert'].classList.contains('hidden'), '顶栏日志入口出现异常标记');

  r['btn-logs'].onclick();
  await sleep(20);
  ok(!r['log-drawer'].classList.contains('hidden'), '可打开运行日志面板');
  ok(r['log-list'].children.length >= 1, '日志面板有内容可查');
  ok(r['log-list'].children.some((c) => c.className.indexOf('error') >= 0), '日志面板高亮显示 error 级别');

  const rec = JSON.parse(env.store.ai_interviewer_history_v1 || '[]')[0];
  ok(rec && rec.failed === true, '含失败的面试记录被标记 failed（结果可核验）');
  return env;
}

/* ================= 场景 5：换环境复现（空存储 + 另一大类 + 无网络） ================= */
async function scenarioRepro() {
  section('场景 5：换环境复现同一条办事路径（空存储 / 医疗教育 / 无网络）');
  let net = 0;
  const env = makeEnv({
    store: {}, // 全新的空本机存储，等价于换一台机器第一次打开
    fetchImpl: () => { net++; throw new Error('换环境复现不应联网'); }
  });
  runApp(env);
  const r = env.reg;

  r['btn-guide'].onclick();
  await sleep(20);
  ok(!r['guide-drawer'].classList.contains('hidden'), '新环境里可打开「路径/状态」按步骤跟做');
  r['btn-guide-close'].onclick();
  await sleep(20);
  ok(r['guide-drawer'].classList.contains('hidden'), '路径面板可关闭，不挡住后续操作');

  r['job-input'].value = '护士';
  r['btn-start'].onclick();
  await sleep(100);
  ok(r['classify-text'].children[0].textContent.indexOf('医疗教育') === 0, '换了岗位大类仍能归类：' + r['classify-text'].children[0].textContent);
  r['btn-start'].onclick();

  for (let i = 0; i < 6; i++) {
    await sleep(320);
    r['answer-input'].value = '我在病房负责护理评估，先核对医嘱，再执行操作并记录，遇到病情变化第一时间通知医生并留痕。';
    // 用 Enter 发送，和场景 1 的按钮点击走不同的交互路径
    r['answer-input'].onkeydown({ key: 'Enter', shiftKey: false, preventDefault() { } });
    await sleep(120);
  }
  await sleep(400);

  ok(!r['view-report'].classList.contains('hidden'), '换环境后同样走到报告页');
  const rec = JSON.parse(env.store.ai_interviewer_history_v1 || '[]')[0];
  ok(rec && rec.category === '医疗教育' && rec.jobTitle === '护士', '新环境的记录落到本机：' + (rec && rec.jobTitle));
  ok(rec && rec.questions === 6 && rec.source === 'offline', '新环境记录同样含 6 题并标注离线来源');
  ok(rec && rec.report.local === true, '记录里标明报告来自临时假实现');
  ok(net === 0, '换环境复现全程零网络请求');
  const logs = JSON.parse(env.store.ai_interviewer_logs_v1 || '[]');
  ok(logs.some((l) => l.msg.indexOf('面试记录已保存') >= 0), '新环境的运行日志完整');
  return env;
}

/* ================= 场景 6：核心接口契约（实验 3，约定见 docs/api.md） ================= */
function scenarioContract() {
  section('场景 6：核心接口按约定实际调用（成功 / 失败 / 重启 / 非法数据）');
  const store = {};
  const env = makeEnv({ store });
  runApp(env);
  const api = env.sandbox.window.AIInterviewer;
  ok(!!api && typeof api.saveInterviewRecord === 'function', '页面暴露核心接口 saveInterviewRecord');

  const mk = (over) => Object.assign({
    id: 'iv-smoke-001', at: '2026-11-09T06:20:00.000Z', startedAt: '2026-11-09T06:18:00.000Z',
    jobTitle: '护士', category: '医疗教育', source: 'offline', failed: false, score: 70, questions: 1,
    records: [{ q: '请介绍你的专业背景', answers: ['我在病房负责护理评估'], eval: { score: 7 } }],
    report: { overall: 70, local: true, dimensions: {}, strengths: [], weaknesses: [], suggestions: [], summary: '离线规则评测（临时假实现）' }
  }, over || {});

  const r1 = api.saveInterviewRecord(mk());
  ok(r1.ok === true && r1.code === 'OK' && r1.data.id === 'iv-smoke-001' && r1.data.count === 1, '成功调用返回 OK 与 id/count');
  ok(JSON.parse(store.ai_interviewer_history_v1 || '[]').length === 1, '成功调用把记录写进主存');

  const r2 = api.saveInterviewRecord(mk({ id: 'iv-smoke-002', jobTitle: '' }));
  ok(r2.ok === false && r2.code === 'MISSING_FIELD', '缺必填字段返回 MISSING_FIELD');
  ok(env.reg['toast-wrap'].children.some((c) => c.textContent.indexOf('记录未保存') > 0), '失败在页面上有给使用者看的提示');
  const r3 = api.saveInterviewRecord(mk());
  ok(r3.ok === false && r3.code === 'DUPLICATE_ID', '重复编号返回 DUPLICATE_ID');
  const r4 = api.saveInterviewRecord(mk({ id: 'iv-smoke-003', score: 130 }));
  ok(r4.ok === false && r4.code === 'OUT_OF_RANGE', '评分越界返回 OUT_OF_RANGE');
  const r5 = api.saveInterviewRecord(mk({ id: 'iv-smoke-004', category: '不存在的大类' }));
  ok(r5.ok === false && r5.code === 'INVALID_ENUM', '非法大类返回 INVALID_ENUM');
  ok(JSON.parse(store.ai_interviewer_history_v1 || '[]').length === 1, '被拒绝的数据没有落盘');
  const logs = JSON.parse(store.ai_interviewer_logs_v1 || '[]');
  ok(logs.filter((l) => l.level === 'error' && l.msg.indexOf('记录保存被拒绝') >= 0).length >= 4, '每次拒绝都写 error 日志');

  const env2 = makeEnv({ store }); // 新上下文 + 同一份存储，等价于重启
  runApp(env2);
  const api2 = env2.sandbox.window.AIInterviewer;
  const again = api2.getInterviewRecord('iv-smoke-001');
  ok(again.ok === true && again.code === 'OK' && again.data.score === 70, '重启后按 id 仍查得到（数据主存有效）');
  const missing = api2.getInterviewRecord('iv-none');
  ok(missing.ok === false && missing.code === 'NOT_FOUND', '查不存在的编号返回 NOT_FOUND');
  ok(/确定删除这条面试记录/.test(HTML_TEXT) && HTML_TEXT.indexOf('BACKUP_KEY') >= 0, '删除与清空前有确认及备份');
}

/* ================= 场景 7：设置存储失败有提示（实验 5 审查否项修复） ================= */
function scenarioSettingsFailure() {
  section('场景 7：设置读写失败不静默（审查清单否项修复）');
  const env = makeEnv({ failSettingsWrite: true });
  runApp(env);
  const r = env.reg;
  env.sandbox.document.querySelector('#toast-wrap');
  env.sandbox.document.querySelector('#drawer');

  r['btn-settings'].onclick();
  r['set-key'].value = 'sk-smoke-own-key-123456';
  r['btn-save'].onclick();
  const toasts = r['toast-wrap'].children.map((c) => c.textContent);
  ok(toasts.some((t) => t.indexOf('设置保存失败') >= 0), '设置写入失败时提示「设置保存失败」，不再假报「已保存」');
  ok(!toasts.some((t) => t === '已保存'), '失败时不显示「已保存」');
  ok(!r['drawer'].classList.contains('hidden'), '失败时设置抽屉保持打开，便于重试');
  const logs = JSON.parse(env.store.ai_interviewer_logs_v1 || '[]');
  ok(logs.some((l) => l.level === 'error' && l.msg === '设置保存失败'), '失败写入 error 级日志');

  r['home-key'].value = 'sk-smoke-own-key-123456';
  r['home-key-connect'].onclick();
  ok(r['home-mode-badge'].textContent === '离线模式', '存储不可写时接入 AI 回滚，仍为离线模式');
  ok(r['toast-wrap'].children.some((c) => c.textContent.indexOf('接入失败') >= 0), '接入失败有给使用者看的提示');
  ok(JSON.parse(env.store.ai_interviewer_logs_v1 || '[]').some((l) => l.msg === '接入 AI 失败'), '接入失败写 error 日志');
}

/* ================= 主流程 ================= */
(async () => {
  console.log('冒烟测试：AI 面试官（index.html）');
  const env1 = await scenarioOffline();
  await scenarioPersist(env1);
  await scenarioOnline();
  await scenarioFailure();
  await scenarioRepro();
  await scenarioContract();
  scenarioSettingsFailure();

  console.log('\n----------------------------------------');
  console.log(failed === 0 ? `全部通过：${total} 项断言` : `存在失败：${failed} / ${total} 项断言失败`);
  console.log('运行时间：' + new Date().toISOString());
  process.exit(failed === 0 ? 0 : 1);
})();
