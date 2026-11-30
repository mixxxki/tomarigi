'use strict';
// とまり木 — みんなで作業する部屋（依存ライブラリなし / Node.js 18+）
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

let PORT = Number(process.env.PORT) || 3000;
const PUB = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm' };
const rooms = new Map();

/* ---------- 景色（Wikimedia Commons の秀逸な画像を取得してキャッシュ） ---------- */
const SCENE_DIR = path.join(process.env.TOMARIGI_DATA || __dirname, 'scenes'), CACHE = path.join(SCENE_DIR, 'cache'), MY = path.join(SCENE_DIR, 'my');
fs.mkdirSync(CACHE, { recursive: true }); fs.mkdirSync(MY, { recursive: true });
const UA = 'Tomarigi/1.1 (https://github.com/mixxxki/tomarigi; personal local work-room app) Node.js';
const PER = 3;
const THEMES = [
  { id: 'forest', name: '霧の森',   q: 'forest fog landscape -insect -bird',               fx: ['mist', 'motes'], ambient: 'wind',   mood: 'stars', accent: '#bcdcaa' },
  { id: 'lake',   name: '山と湖',   q: 'lake mountains reflection', fx: ['mist'],          ambient: 'waves',  mood: 'sea',   accent: '#a9cfe8' },
  { id: 'stream', name: '渓流',     q: 'waterfall forest stream -insect -bird',          fx: ['motes'],         ambient: 'stream', mood: 'stars', accent: '#9fdcc8' },
  { id: 'rain',   name: '雨の森',   q: 'rainforest canopy landscape -insect -bird -frog -snake',                fx: ['rain', 'mist'],  ambient: 'rain',   mood: 'rain',  accent: '#a9bcff' },
  { id: 'coast',  name: '夕暮れの海', q: 'sunset sea coast landscape -bird',         fx: [],                ambient: 'waves',  mood: 'sea',   accent: '#ffbf94' },
  { id: 'meadow', name: '花畑',     q: 'meadow flowers landscape mountains -insect -bee -butterfly -bird',             fx: ['motes'],         ambient: 'wind',   mood: 'sea',   accent: '#f2c6d8' },
  { id: 'snow',   name: '雪山',     q: 'snow mountains winter',     fx: ['snow'],          ambient: 'wind',   mood: 'ruins', accent: '#dfe7f2' },
  { id: 'night',  name: '星空',     q: 'milky way night sky',       fx: ['fireflies'],     ambient: 'night',  mood: 'stars', accent: '#cbbcff' },
];
const MANIFEST = path.join(CACHE, 'manifest.json');
let manifest = {}; try { manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch {}
for (const id of Object.keys(manifest)) manifest[id] = manifest[id].filter(im => fs.existsSync(path.join(CACHE, path.basename(im.file))));
const sceneState = {}, picksCache = {}, busy = {};
const strip = s => String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
async function commons(q) {
  const p = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrnamespace: '6', gsrlimit: '40', gsrsearch: q,
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '3840', iiextmetadatafilter: 'Artist|LicenseShortName' });
  const r = await fetch('https://commons.wikimedia.org/w/api.php?' + p, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('検索 HTTP ' + r.status);
  const j = await r.json();
  return (j.query?.pages || []).sort((a, b) => a.index - b.index).filter(pg => {
    const ii = pg.imageinfo?.[0]; if (!ii) return false; const ratio = ii.width / ii.height;
    return ii.mime === 'image/jpeg' && ii.width >= 2400 && ratio > 1.3 && ratio < 2.4;
  });
}
async function download(url, dest) {
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120000) });
  if (!r.ok || !String(r.headers.get('content-type')).startsWith('image/')) throw new Error('画像 HTTP ' + r.status);
  const tmp = dest + '.tmp'; fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer())); fs.renameSync(tmp, dest); // 途中で落ちても壊れたjpgを残さない
}
async function fetchTheme(th, max) {
  const have = manifest[th.id] || []; if (have.length >= max || busy[th.id]) return;
  busy[th.id] = true; sceneState[th.id] = 'loading';
  try {
    if (!picksCache[th.id]) {
      let pages = await commons(`${th.q} incategory:"Featured_pictures_on_Wikimedia_Commons"`);
      if (pages.length < PER) pages = pages.concat(await commons(`${th.q} filew:>3000 filetype:bitmap`));
      const seen = new Set(); picksCache[th.id] = pages.filter(p => !seen.has(p.title) && seen.add(p.title));
    }
    const picks = picksCache[th.id];
    for (let i = 0; i < picks.length && (manifest[th.id] || []).length < max; i++) {
      const p = picks[i], ii = p.imageinfo[0];
      if ((manifest[th.id] || []).some(im => im.link === ii.descriptionurl)) continue;
      const file = `${th.id}-${crypto.createHash('md5').update(p.title).digest('hex').slice(0, 8)}.jpg`, dest = path.join(CACHE, file);
      try { await download(ii.thumburl || ii.url, dest); }
      catch (e1) { try { if (ii.size > 25e6) throw e1; await download(ii.url, dest); } catch (e) { console.log(`  [景色] ${th.name}: 1枚スキップ (${e.message})`); continue; } }
      (manifest[th.id] ||= []).push({ file: '/scenes/cache/' + file, title: p.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, ''),
        artist: strip(ii.extmetadata?.Artist?.value), license: strip(ii.extmetadata?.LicenseShortName?.value), link: ii.descriptionurl });
      fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1));
    }
    sceneState[th.id] = (manifest[th.id] || []).length ? 'ready' : 'error';
  } catch (e) { sceneState[th.id] = (manifest[th.id] || []).length ? 'ready' : 'error'; console.log(`  [景色] ${th.name}: 取得できませんでした (${e.message})`); }
  finally { busy[th.id] = false; }
}
async function prefetchAll() {
  for (const th of THEMES) await fetchTheme(th, 1);
  for (const th of THEMES) if (sceneState[th.id] !== 'error') await fetchTheme(th, PER);
}
function myScenes() {
  try { return fs.readdirSync(MY).filter(f => /\.(jpe?g|png|webp|mp4|webm)$/i.test(f)).sort().map(f => ({ file: '/scenes/my/' + encodeURIComponent(f), title: f.replace(/\.[^.]+$/, ''), my: true })); }
  catch { return []; }
}

const rid = (n = 8) => crypto.randomBytes(n).toString('hex');
const clip = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);
function roomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c;
  do c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); while (rooms.has(c));
  return c;
}
function lanIPs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out;
}
function makeRoom(code, name, priv = false, ownerKey = '') {
  const r = { code, private: priv, ownerKey, name: clip(name, 30) || (priv ? 'ひとり部屋' : 'とまり木の部屋'), members: new Map(), chat: [], emptySince: 0,
    timer: { phase: 'focus', running: false, endsAt: 0, remain: 25 * 60e3, dur: 25 * 60e3, focusMin: 25, breakMin: 5, round: 1 } };
  rooms.set(code, r); return r;
}
function cleanIcon(icon) {
  icon = String(icon || '');
  if (icon.startsWith('emoji:')) return 'emoji:' + [...icon.slice(6)].slice(0, 8).join('');
  if (icon.length < 200e3 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(icon)) return icon;
  return 'emoji:🌙';
}
const pub = (m, icon = true) => ({ id: m.id, name: m.name, ...(icon ? { icon: m.icon } : {}), status: m.status, task: m.task, joinedAt: m.joinedAt, total: m.total });
const mins = v => Math.max(0, Math.min(1e7, Math.floor(+v || 0)));
function send(res, o) { try { res.write(`data: ${JSON.stringify(o)}\n\n`); } catch {} }
function bc(r, o) { for (const m of r.members.values()) if (m.res) send(m.res, o); }
function sys(r, text) {
  const msg = { id: rid(4), sys: true, text, at: Date.now() };
  r.chat.push(msg); if (r.chat.length > 80) r.chat.shift(); bc(r, { type: 'chat', msg });
}
const timerMsg = (r, ev) => ({ type: 'timer', timer: r.timer, now: Date.now(), ev });
function nextPhase(r) {
  const t = r.timer; r.lastSkip = Date.now();
  t.phase = t.phase === 'focus' ? 'break' : 'focus';
  if (t.phase === 'focus') t.round++;
  t.remain = t.dur = (t.phase === 'focus' ? t.focusMin : t.breakMin) * 60e3;
  if (t.running) t.endsAt = Date.now() + t.remain;
  bc(r, timerMsg(r, 'phase'));
  sys(r, t.phase === 'focus' ? `ROUND ${t.round} — 集中タイムです` : 'おつかれさま。休憩しましょう');
}
function leave(r, m) {
  if (!r.members.has(m.id)) return;
  clearTimeout(m.gone); r.members.delete(m.id);
  if (m.res) { try { m.res.end(); } catch {} m.res = null; }
  bc(r, { type: 'leave', id: m.id }); sys(r, `${m.name} さんが退室しました`);
  if (!r.members.size) r.emptySince = Date.now();
}

/* ---------- チャットのコマンド（結果はサーバーで決めるのでズルできない） ---------- */
const pick = arr => arr[crypto.randomInt(arr.length)];
const OMIKUJI = [['大吉', 10], ['中吉', 18], ['小吉', 20], ['吉', 22], ['末吉', 18], ['凶', 9], ['大凶', 3]];
const LUCKY = ['温かいお茶', '青い付箋', 'シャープペンシル', 'いつもより1曲多いプレイリスト', '窓を5分開ける', '甘いもの1つ', '机の上を1か所だけ片付ける', '水をコップ1杯', '深呼吸3回', '25分だけ集中', '好きなマグカップ', '新しいノートの1ページ目', '耳栓', 'ストレッチ', '日記を1行'];
const EIGHT = ['きっとうまくいく', 'たぶんそう', '間違いない', 'いまは考えなくていい', 'もう一度聞いて', '答えはまだ秘密', 'あまり期待しないで', 'たぶん違う', 'それはない', '流れに任せよう'];
function runCommand(raw) {
  const parts = raw.slice(1).trim().split(/\s+/), cmd = (parts.shift() || '').toLowerCase(), arg = parts.join(' ');
  const diceSrc = ['roll', 'r', 'dice'].includes(cmd) ? parts.join('') : cmd;
  const d = /^(\d{0,3})d(\d{1,4})([+-]\d{1,4})?(?:(<=|>=|<|>)(-?\d{1,5}))?$/i.exec(diceSrc);
  if (d) {
    const n = Math.max(1, +d[1] || 1), sides = +d[2], mod = +(d[3] || 0);
    if (n > 100 || sides < 2 || sides > 10000) return { error: 'ダイスは最大 100d10000 までです' };
    const rolls = Array.from({ length: n }, () => crypto.randomInt(sides) + 1), sum = rolls.reduce((x, y) => x + y, 0) + mod;
    let t = `🎲 ${n}d${sides}${d[3] || ''}${d[4] ? d[4] + d[5] : ''} → ${n > 1 ? '[' + (n > 20 ? rolls.slice(0, 20).join(', ') + ', …' : rolls.join(', ')) + '] ' + (mod ? (mod > 0 ? '+' : '') + mod + ' ' : '') + '= ' : ''}${n === 1 && mod ? rolls[0] + (mod > 0 ? '+' : '') + mod + ' = ' : ''}${sum}`;
    if (d[4]) {
      const v = +d[5], ok = { '<=': sum <= v, '>=': sum >= v, '<': sum < v, '>': sum > v }[d[4]];
      let judge = ok ? '成功' : '失敗';
      if (n === 1 && sides === 100 && !mod && d[4] === '<=') { if (sum <= 5) judge = 'クリティカル！'; else if (sum >= 96) judge = 'ファンブル…'; }
      t += ` … ${judge}`;
    }
    return { kind: 'dice', text: t, float: '🎲' + sum };
  }
  switch (cmd) {
    case 'coin': { const r = pick(['表', '裏']); return { kind: 'game', text: `🪙 コイントス → ${r}`, float: '🪙' + r }; }
    case 'omikuji': case 'おみくじ': {
      let x = crypto.randomInt(100), r = OMIKUJI[0][0]; for (const [k, w] of OMIKUJI) { if (x < w) { r = k; break; } x -= w; }
      return { kind: 'game', text: `⛩ おみくじ → ${r}`, float: '⛩' + r };
    }
    case 'choose': case 'えらぶ': {
      const opts = arg.split(/[\s,、]+/).filter(Boolean); if (opts.length < 2) return { error: '使い方：/choose カレー ラーメン うどん' };
      const r = pick(opts); return { kind: 'game', text: `👉 ${opts.join(' / ')} → 「${r}」`, float: '👉' };
    }
    case 'janken': case 'じゃんけん': {
      const hands = ['グー', 'チョキ', 'パー'], icons = { グー: '✊', チョキ: '✌️', パー: '🖐' };
      const norm = { g: 'グー', c: 'チョキ', p: 'パー', ぐー: 'グー', ちょき: 'チョキ', ぱー: 'パー', rock: 'グー', scissors: 'チョキ', paper: 'パー' };
      const me = hands.includes(arg) ? arg : norm[arg.toLowerCase()]; if (!me) return { error: '使い方：/janken グー（チョキ・パーでも）' };
      const cpu = pick(hands), res = me === cpu ? 'あいこ' : (hands.indexOf(me) + 1) % 3 === hands.indexOf(cpu) ? '勝ち！' : '負け…';
      return { kind: 'game', text: `${icons[me]} ${me} vs ${icons[cpu]} ${cpu}（とまり木） → ${res}`, float: icons[me] };
    }
    case '8ball': case 'うらない': if (!arg) return { error: '使い方：/8ball 今日は捗る？' }; return { kind: 'game', text: `🔮 「${arg}」 → ${pick(EIGHT)}`, float: '🔮' };
    case 'lucky': return { kind: 'game', text: `🍀 今日のラッキーアイテム → ${pick(LUCKY)}`, float: '🍀' };
    case 'me': if (!arg) return { error: '使い方：/me コーヒーを淹れた' }; return { kind: 'me', text: arg };
    default: return { error: 'そのコマンドはありません。/help で一覧を見られます' };
  }
}

function body(req) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return Promise.reject(Object.assign(new Error('json only'), { code: 415 }));
  return new Promise((ok, ng) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 300e3) { ng(new Error('too large')); req.pause(); } else chunks.push(c); });
    req.on('end', () => { try { ok(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch (e) { ng(e); } });
    req.on('error', ng);
  });
}
function json(res, code, o) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); }
function auth(b) {
  const r = rooms.get(String(b.code || '').toUpperCase()); const m = r && r.members.get(b.id);
  return m && m.token === b.token ? { r, m } : null;
}

const api = {
  'GET /api/info': (req, res) => json(res, 200, {
    ips: lanIPs(), port: PORT, app: !!module.exports.openFolder,
    rooms: [...rooms.values()].filter(r => r.members.size && !r.private).map(r => ({ code: r.code, name: r.name, count: r.members.size })),
  }),
  'GET /api/scenes': (req, res) => json(res, 200, {
    themes: THEMES.map(({ q, ...th }) => ({ ...th, images: manifest[th.id] || [], state: sceneState[th.id] || ((manifest[th.id] || []).length ? 'ready' : 'waiting') })),
    my: myScenes(),
  }),
  'POST /api/scenes/load': async (req, res) => {
    const b = await body(req); const th = THEMES.find(t => t.id === b.id);
    if (th) fetchTheme(th, PER); json(res, 200, { ok: 1 });
  },
  'POST /api/join': async (req, res) => {
    const b = await body(req);
    const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    let r = code && rooms.get(code);
    if (!r && b.mustExist) return json(res, 404, { error: 'room not found' });
    if (r && r.members.size >= 30) return json(res, 409, { error: 'room full' });
    const ownerKey = String(b.ownerKey || '').slice(0, 64);
    if (r && r.private && (!ownerKey || ownerKey !== r.ownerKey)) return json(res, 403, { error: 'private' }); // ひとり部屋には本人以外入れない
    if (!r) r = makeRoom(code || roomCode(), b.roomName, !!b.private && !!ownerKey, ownerKey);
    const m = { id: rid(), token: rid(16), name: clip(b.name, 20) || '名無し', icon: cleanIcon(b.icon), status: ['focus', 'break', 'away'].includes(b.status) ? b.status : 'focus',
      task: clip(b.task, 60), total: mins(b.total), joinedAt: Date.now(), seen: Date.now(), res: null, gone: null };
    m.gone = setTimeout(() => leave(r, m), 20000); // 接続しないまま放置された入室を掃除
    r.members.set(m.id, m); r.emptySince = 0;
    bc(r, { type: 'member', member: pub(m) }); sys(r, `${m.name} さんが入室しました`);
    json(res, 200, { id: m.id, token: m.token, code: r.code });
  },
  'POST /api/leave': async (req, res) => { const a = auth(await body(req)); if (a) leave(a.r, a.m); json(res, 200, { ok: 1 }); },
  'POST /api/update': async (req, res) => {
    const b = await body(req); const a = auth(b); if (!a) return json(res, 403, {});
    const { r, m } = a;
    if (b.name != null) m.name = clip(b.name, 20) || m.name;
    const iconChanged = b.icon != null && cleanIcon(b.icon) !== m.icon;
    if (iconChanged) m.icon = cleanIcon(b.icon);
    if (b.task != null) m.task = clip(b.task, 60);
    if (b.total != null) m.total = mins(b.total);
    if (['focus', 'break', 'away'].includes(b.status)) m.status = b.status;
    m.seen = Date.now(); bc(r, { type: 'member', member: pub(m, iconChanged) }); json(res, 200, { ok: 1 });
  },
  'POST /api/ping': async (req, res) => { const a = auth(await body(req)); if (!a) return json(res, 403, {}); a.m.seen = Date.now(); json(res, 200, { ok: 1 }); },
  'POST /api/chat': async (req, res) => {
    const b = await body(req); const a = auth(b); if (!a) return json(res, 403, {});
    const text = clip(b.text, 200); if (!text) return json(res, 400, {});
    const msg = { id: rid(4), from: a.m.id, name: a.m.name, text, at: Date.now() };
    if (text.startsWith('/')) {
      if (Date.now() - (a.m.lastCmd || 0) < 800) return json(res, 429, { error: 'ちょっと待ってね' });
      const out = runCommand(text); if (out.error) return json(res, 400, out);
      a.m.lastCmd = Date.now(); Object.assign(msg, { cmd: out.kind, text: out.text });
      if (out.float) bc(a.r, { type: 'react', id: a.m.id, emoji: out.float });
    }
    a.r.chat.push(msg); if (a.r.chat.length > 80) a.r.chat.shift();
    bc(a.r, { type: 'chat', msg }); json(res, 200, { ok: 1 });
  },
  'POST /api/react': async (req, res) => {
    const b = await body(req); const a = auth(b); if (!a) return json(res, 403, {});
    const emoji = [...String(b.emoji || '').trim()].slice(0, 4).join(''); if (!emoji) return json(res, 400, {});
    bc(a.r, { type: 'react', id: a.m.id, emoji }); json(res, 200, { ok: 1 });
  },
  'POST /api/timer': async (req, res) => {
    const b = await body(req); const a = auth(b); if (!a) return json(res, 403, {});
    const { r, m } = a; const t = r.timer; const now = Date.now();
    if (b.focusMin) t.focusMin = Math.min(120, Math.max(1, b.focusMin | 0));
    if (b.breakMin) t.breakMin = Math.min(60, Math.max(1, b.breakMin | 0));
    switch (b.action) {
      case 'start': if (!t.running) { t.running = true; t.endsAt = now + t.remain; sys(r, `${m.name} さんがタイマーを開始しました`); } break;
      case 'pause': if (t.running) { t.running = false; t.remain = Math.max(0, t.endsAt - now); sys(r, `${m.name} さんがタイマーを一時停止しました`); } break;
      case 'reset': t.running = false; t.phase = 'focus'; t.round = 1; t.remain = t.dur = t.focusMin * 60e3; break;
      case 'skip': if (now - (r.lastSkip || 0) < 1500) return json(res, 429, {}); nextPhase(r); return json(res, 200, { ok: 1 });
      case 'config': if (!t.running) t.remain = t.dur = (t.phase === 'focus' ? t.focusMin : t.breakMin) * 60e3; break;
    }
    bc(r, timerMsg(r, b.action)); json(res, 200, { ok: 1 });
  },
};

function stream(req, res, u) {
  const r = rooms.get((u.searchParams.get('code') || '').toUpperCase());
  const m = r && r.members.get(u.searchParams.get('id'));
  if (!m || m.token !== u.searchParams.get('token')) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
  res.write('retry: 2000\n\n');
  if (m.res) try { m.res.end(); } catch {}
  m.res = res; m.seen = Date.now(); clearTimeout(m.gone);
  send(res, { type: 'state', room: { code: r.code, name: r.name, private: r.private }, members: [...r.members.values()].map(m => pub(m)), chat: r.chat, timer: r.timer, now: Date.now() });
  req.on('close', () => { if (m.res !== res) return; m.res = null; m.gone = setTimeout(() => leave(r, m), 15000); });
}

function serveStatic(req, res, u) {
  let p; try { p = decodeURIComponent(u.pathname); } catch { res.writeHead(400); return res.end(); }
  if (p === '/') p = '/index.html';
  const root = p.startsWith('/scenes/') ? SCENE_DIR : PUB;
  const f = path.normalize(path.join(root, root === SCENE_DIR ? p.slice('/scenes'.length) : p));
  if (!f.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
    const type = MIME[path.extname(f).toLowerCase()] || 'application/octet-stream';
    const cache = root === SCENE_DIR ? 'max-age=86400' : 'no-cache';
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m) { // 動画のシーク用
      const start = m[1] ? +m[1] : Math.max(0, st.size - +m[2]), end = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': cache });
      return fs.createReadStream(f, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': cache });
    fs.createReadStream(f).pipe(res);
  });
}

setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (r.timer.running && now >= r.timer.endsAt) nextPhase(r);
    if (!r.members.size && r.emptySince && now - r.emptySince > 10 * 60e3) rooms.delete(r.code);
  }
}, 500);
// 生存確認：回線が無言で切れた人は150秒で退室扱い（バックグラウンドのタブは通知が間引かれるため長め）
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) for (const m of [...r.members.values()]) {
    if (now - m.seen > 150000) { leave(r, m); continue; }
    if (m.res) try { m.res.write(': ping\n\n'); } catch {}
  }
}, 20000);

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/stream') return stream(req, res, u);
    if (u.pathname === '/api/open-my-folder' && req.method === 'POST' && module.exports.openFolder) { module.exports.openFolder(MY); return json(res, 200, { ok: 1 }); }
    const h = api[`${req.method} ${u.pathname}`];
    if (h) return await h(req, res);
    if (u.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (req.method === 'GET') return serveStatic(req, res, u);
    json(res, 404, {});
  } catch (e) { if (!res.headersSent) json(res, e.code === 415 ? 415 : 400, { error: String(e.message || e) }); }
});

// ポートが使用中なら次の番号を試す
function start(port = PORT, tries = 10) {
  return new Promise((ok, ng) => {
    server.once('error', e => { if (e.code === 'EADDRINUSE' && tries > 1) ok(start(port + 1, tries - 1)); else ng(e); });
    server.listen(port, '0.0.0.0', () => {
      PORT = port;
      console.log(`\n  Tomarigi is running.\n\n  This PC : http://localhost:${port}`);
      for (const ip of lanIPs()) console.log(`  LAN     : http://${ip}:${port}`);
      console.log('\n  Stop: Ctrl + C\n');
      prefetchAll(); ok(port);
    });
  });
}
module.exports = { start, openFolder: null };
if (require.main === module) start();
