/**
 * 发布与回滚：把当前 index.html 打成一个可退回的版本，出问题一条命令退回去。
 *
 * 用法：
 *   node tools/release.mjs                 # 发布：备份当前版本到 releases/，并记录最新版本
 *   node tools/release.mjs --list          # 查看所有可回滚版本
 *   node tools/release.mjs --rollback latest        # 回滚到最近一次备份
 *   node tools/release.mjs --rollback index-20261002-221500.html   # 回滚到指定版本
 *
 * 约定：发布前应先跑通门禁与冒烟（见 HARNESS.md）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'index.html');
const DIR = path.join(ROOT, 'releases');
const LATEST = path.join(DIR, 'LATEST.txt');
const args = process.argv.slice(2);

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return [String(d.getFullYear()), p(d.getMonth() + 1), p(d.getDate())].join('') + '-' + [p(d.getHours()), p(d.getMinutes()), p(d.getSeconds())].join('');
}

function ensureDir() { if (!fs.existsSync(DIR)) fs.mkdirSync(DIR, { recursive: true }); }

function publish() {
  ensureDir();
  const name = `index-${stamp()}.html`;
  fs.copyFileSync(SRC, path.join(DIR, name));
  const prev = fs.existsSync(LATEST) ? fs.readFileSync(LATEST, 'utf8').trim() : '(无)';
  const manifest = [
    `version: ${name}`,
    `time: ${new Date().toISOString()}`,
    `source: index.html (${fs.statSync(SRC).size} bytes)`,
    `previous: ${prev}`,
    'rollback: node tools/release.mjs --rollback ' + name
  ].join('\n') + '\n';
  fs.writeFileSync(LATEST, name + '\n');
  fs.writeFileSync(path.join(DIR, name.replace(/\.html$/, '.txt')), manifest);
  console.log('已发布版本：' + name);
  console.log('回滚命令：node tools/release.mjs --rollback ' + name);
}

function list() {
  ensureDir();
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.html')).sort();
  if (!files.length) { console.log('还没有任何备份版本，先执行 node tools/release.mjs'); return; }
  const latest = fs.existsSync(LATEST) ? fs.readFileSync(LATEST, 'utf8').trim() : '';
  console.log('可回滚版本（新→旧）：');
  files.reverse().forEach((f) => {
    const st = fs.statSync(path.join(DIR, f));
    console.log(`  ${f}${f === latest ? '  ← 最新' : ''}  ${st.size} bytes  ${st.mtime.toISOString()}`);
  });
}

function rollback(which) {
  ensureDir();
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.html')).sort();
  if (!files.length) { console.error('没有可回滚的版本，请先发布一次：node tools/release.mjs'); process.exit(1); }
  let target = which;
  if (!target || target === 'latest') {
    target = fs.existsSync(LATEST) ? fs.readFileSync(LATEST, 'utf8').trim() : files[files.length - 1];
  }
  if (!target.endsWith('.html')) target += '.html';
  const from = path.join(DIR, target);
  if (!fs.existsSync(from)) { console.error('找不到版本：' + target); process.exit(1); }

  // 回滚前先把当前版本留一份，避免回滚本身不可逆
  const safety = `index-before-rollback-${stamp()}.html`;
  fs.copyFileSync(SRC, path.join(DIR, safety));
  fs.copyFileSync(from, SRC);
  console.log('已回滚：' + SRC + '  ←  releases/' + target);
  console.log('回滚前的版本已留存：releases/' + safety);
}

if (args.includes('--list')) list();
else if (args.includes('--rollback')) rollback(args[args.indexOf('--rollback') + 1]);
else publish();
