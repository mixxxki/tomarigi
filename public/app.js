(() => {
  'use strict';
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const store = {
    get(k, d) { try { const v = localStorage.getItem('tomarigi.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('tomarigi.' + k, JSON.stringify(v)); } catch {} },
  };
  const sess = { // リロードしても同じ部屋に戻るため（タブごと）
    get() { try { return JSON.parse(sessionStorage.getItem('tomarigi.sess')); } catch { return null; } },
    set(v) { try { v ? sessionStorage.setItem('tomarigi.sess', JSON.stringify(v)) : sessionStorage.removeItem('tomarigi.sess'); } catch {} },
  };
  const EMOJI = ['🐈', '🌙', '☕', '📚', '🎧', '🌿', '🦉', '🐧', '🍵', '✏️', '🌊', '❄️', '🔭', '🕯️', '🐇', '🍂'];
  const ST = { focus: '集中', break: '休憩', away: '離席' };
  const S = { id: null, token: null, code: null, roomName: '', name: '', icon: store.get('icon', 'emoji:🐈'), members: new Map(), timer: null, offset: 0, status: 'focus',
    es: null, joined: false, info: { ips: [], port: +location.port || 80, rooms: [] }, rejoining: null, alertUntil: 0, alertText: '' };

  /* ---------- 共通 ---------- */
  function avatar(el, icon) { el.replaceChildren(); if (!icon || icon.startsWith('emoji:')) el.textContent = icon ? icon.slice(6) : '🌙'; else { const i = new Image(); i.src = icon; i.alt = ''; el.append(i); } }
  async function post(u, d) {
    const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
    if (!r.ok) { let m = ''; try { m = (await r.json()).error || ''; } catch {} throw Object.assign(new Error(String(r.status)), { detail: m }); }
    return r.json();
  }
  const auth = () => ({ code: S.code, id: S.id, token: S.token });
  function toast(text) { const t = document.createElement('div'); t.className = 'toast glass'; t.textContent = text; $('#toasts').append(t); setTimeout(() => t.remove(), 4300); }
  const pad2 = n => String(n).padStart(2, '0');
  const fmt = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return pad2(s / 60 | 0) + ':' + pad2(s % 60); };
  const hm = ts => { const d = new Date(ts); return d.getHours() + ':' + pad2(d.getMinutes()); };
  const dur = m => m < 60 ? m + '分' : Math.floor(m / 60) + '時間' + (m % 60 ? (m % 60) + '分' : '');
  const elapsed = ts => dur(Math.max(0, Math.floor((Date.now() + S.offset - ts) / 60000)));
  const uiHidden = () => document.body.classList.contains('idle') || document.body.classList.contains('hide-ui');
  const todayKey = () => { const d = new Date(); return `stats.${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

  /* ---------- 景色 ---------- */
  let sceneId = store.get('scene', null), themes = [], loadAsked = {}, pollT;
  const scene = () => themes.find(s => s.id === sceneId) || null;
  const photoIdx = () => store.get('idx.' + sceneId, 0);
  Scenes.start($('#fx'), $('#bg'));
  async function loadScenes() {
    clearTimeout(pollT);
    try {
      const d = await (await fetch('/api/scenes')).json();
      themes = d.themes.slice();
      if (d.my.length) themes.unshift({ id: 'my', name: 'マイ景色', fx: [], ambient: 'wind', mood: 'sea', accent: '#e6dccb', images: d.my, state: 'ready' });
    } catch { pollT = setTimeout(loadScenes, 5000); return; }
    // 自動で選ぶのは「まだ一度も選んでいない」か「保存した景色が無くなった」ときだけ
    if (!scene()) { const ok = themes.find(t => t.images.length) || themes[0]; sceneId = ok && ok.id; }
    applyScene(); renderPicker();
    requestLoad(sceneId);
    if (themes.some(t => t.state === 'loading' || t.state === 'waiting')) pollT = setTimeout(loadScenes, 4000);
  }
  function requestLoad(id) {
    const th = themes.find(t => t.id === id);
    if (!th || id === 'my' || th.images.length >= 3 || th.state === 'error' || loadAsked[id]) return;
    loadAsked[id] = 1; post('/api/scenes/load', { id }).then(() => { pollT = setTimeout(loadScenes, 3000); }).catch(() => {});
  }
  function applyScene() {
    const th = scene(); if (!th) return;
    document.documentElement.style.setProperty('--accent', th.accent);
    $('#sceneName').textContent = th.name;
    const im = Scenes.apply(th, photoIdx()), cr = $('#credit');
    cr.removeAttribute('href');
    if (!im) cr.textContent = th.state === 'error' ? `「${th.name}」の写真を取得できませんでした（ネット接続を確認してください）` : `「${th.name}」の写真を取得中…`;
    else if (im.my) cr.textContent = 'マイ景色';
    else { cr.textContent = `${im.title}${im.artist ? '　© ' + im.artist : ''}${im.license ? ' / ' + im.license : ''} — Wikimedia Commons`; cr.href = im.link; }
    $('#nextPhoto').disabled = !(th.images.length > 1);
  }
  function pickScene(id) {
    if (!themes.some(t => t.id === id)) return;
    sceneId = id; store.set('scene', id); applyScene(); renderPicker();
    const th = scene(); Lofi.setMood(th.mood); Lofi.setAmbient(th.ambient);
    requestLoad(id);
  }
  function renderPicker() {
    const grid = $('#sceneGrid'); grid.replaceChildren();
    for (const t of themes) {
      const b = document.createElement('button'); b.type = 'button';
      const st = t.images.length ? '' : (t.state === 'error' ? 'error' : 'loading');
      b.className = 'scene-card' + (t.id === sceneId ? ' on' : '') + (st ? ' ' + st : '');
      if (t.images[0] && !/\.(mp4|webm)$/i.test(decodeURIComponent(t.images[0].file))) { const i = new Image(); i.alt = ''; thumb(t.images[0].file).then(u => { if (u) i.src = u; }); b.append(i); }
      else b.style.background = `linear-gradient(135deg, ${t.accent}55, rgba(255,255,255,.04))`;
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = t.name; b.append(nm);
      if (st) { const s = document.createElement('span'); s.className = 'state'; s.textContent = st === 'error' ? 'オフライン' : '取得中'; b.append(s); }
      b.onclick = () => pickScene(t.id); grid.append(b);
    }
  }
  // ピッカーのサムネイルは小さく縮めて保存（4K写真を8枚そのまま読むと重い）
  const thumbMem = {};
  function thumb(file) {
    if (thumbMem[file]) return thumbMem[file];
    const key = 'thumb:' + file, saved = store.get(key, null); if (saved) return (thumbMem[file] = Promise.resolve(saved));
    return (thumbMem[file] = new Promise(ok => {
      const img = new Image(); img.onerror = () => ok(null);
      img.onload = async () => {
        try {
          const c = document.createElement('canvas'); c.width = 320; c.height = 180;
          const s = Math.max(320 / img.naturalWidth, 180 / img.naturalHeight), sw = 320 / s, sh = 180 / s;
          c.getContext('2d').drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, 320, 180);
          const u = c.toDataURL('image/jpeg', .78); store.set(key, u); ok(u);
        } catch { ok(null); }
      };
      img.src = file;
    }));
  }
  function stepScene(dir) {
    const list = themes.filter(t => t.images.length); if (!list.length) return;
    const i = list.findIndex(t => t.id === sceneId); pickScene(list[(i + dir + list.length) % list.length].id);
  }
  const togglePicker = open => {
    const p = $('#scenePicker'), on = open ?? p.classList.contains('hidden');
    p.classList.toggle('hidden', !on); $('#sceneBtn').classList.toggle('open', on); if (on) renderPicker();
  };
  $('#sceneBtn').onclick = e => { e.stopPropagation(); togglePicker(); };
  document.addEventListener('click', e => { if (!e.target.closest('#scenePicker') && !e.target.closest('#sceneBtn')) togglePicker(false); });
  $('#nextPhoto').onclick = () => { store.set('idx.' + sceneId, photoIdx() + 1); applyScene(); };
  loadScenes();

  /* ---------- 入室画面 ---------- */
  function setIcon(ic) { S.icon = ic; avatar($('#iconPreview'), ic); $$('#emojiGrid button').forEach(b => b.classList.toggle('on', 'emoji:' + b.textContent === ic)); }
  EMOJI.forEach(e => { const b = document.createElement('button'); b.type = 'button'; b.textContent = e; b.onclick = () => setIcon('emoji:' + e); $('#emojiGrid').append(b); });
  setIcon(S.icon);
  $('#iconFile').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const s = Math.min(img.width, img.height);
      cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 128, 128);
      setIcon(cv.toDataURL('image/jpeg', .86)); URL.revokeObjectURL(url);
    };
    img.onerror = () => toast('画像を読み込めませんでした'); img.src = url;
  };
  $('#nameInput').value = store.get('name', '');
  let tab = 'solo';
  const ownerKey = store.get('ownerKey', null) || (() => { const k = Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join(''); store.set('ownerKey', k); return k; })();
  function setTab(t) {
    tab = t; $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
    $$('.tab-pane').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== t));
    $('#enterBtn').textContent = { solo: 'ひとりで始める', create: '部屋をつくって入る', join: '入室する' }[t]; store.set('tab', t);
  }
  $$('.tabs button').forEach(b => b.onclick = () => setTab(b.dataset.tab));
  const qRoom = new URLSearchParams(location.search).get('room');
  if (qRoom) { setTab('join'); $('#codeInput').value = qRoom.toUpperCase(); } else setTab(store.get('tab', 'solo'));

  async function loadInfo() {
    try { S.info = await (await fetch('/api/info')).json(); } catch {}
    renderRooms(); $('#openMy').classList.toggle('hidden', !S.info.app);
  }
  function renderRooms() {
    const box = $('#roomList'); box.replaceChildren();
    if (!S.info.rooms.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'いま開いている部屋はありません'; return box.append(p); }
    for (const r of S.info.rooms) {
      const b = document.createElement('button'); b.type = 'button';
      const a = document.createElement('span'); a.textContent = r.name;
      const c = document.createElement('span'); c.className = 'rc'; c.textContent = `${r.code} · ${r.count}人`;
      b.append(a, c); b.onclick = () => { $('#codeInput').value = r.code; }; box.append(b);
    }
  }
  loadInfo(); setInterval(() => { if (!S.joined) loadInfo(); }, 5000);

  $('#entryForm').onsubmit = async e => {
    e.preventDefault();
    const err = t => { $('#entryErr').textContent = t; };
    const name = $('#nameInput').value.trim(); if (!name) return err('なまえを入れてください');
    const code = tab === 'join' ? $('#codeInput').value.trim().toUpperCase() : '';
    if (tab === 'join' && !code) return err('部屋コードを入れてください');
    const btn = $('#enterBtn'); btn.disabled = true; err('');
    try {
      const solo = tab === 'solo', roomName = tab === 'create' ? $('#roomNameInput').value.trim() : solo ? `${name}の部屋` : '';
      const r = await post('/api/join', { code, mustExist: tab === 'join', roomName, private: solo, ownerKey, name, icon: S.icon, task: store.get('task', ''), total: Math.floor(store.get('playSec', 0) / 60) });
      S.name = name; S.roomName = roomName; S.private = solo; store.set('name', name); store.set('icon', S.icon); enterApp(r);
    } catch (x) { err({ 404: 'その部屋は見つかりませんでした', 409: 'その部屋は満員です', 403: 'その部屋はひとり部屋なので入れません' }[x.message] || '接続できませんでした。サーバーが起動しているか確認してください'); }
    finally { btn.disabled = false; }
  };

  /* ---------- 入室後 ---------- */
  function saveSess() { sess.set({ code: S.code, id: S.id, token: S.token, name: S.name, roomName: S.roomName, private: !!S.private }); }
  function enterApp(r) {
    S.id = r.id; S.token = r.token; S.code = r.code; S.joined = true; saveSess();
    history.replaceState(null, '', S.private ? '/' : '?room=' + r.code);
    $('#entry').classList.add('hidden'); $('#app').classList.remove('hidden');
    avatar($('#meAvatar'), S.icon); $('#taskInput').value = store.get('task', '');
    connect();
    Lofi.setMusicVol(+$('#musicVol').value); Lofi.setAmbVol(+$('#ambVol').value);
    Lofi.beatOn = store.get('beat', true); Lofi.ambOn = store.get('amb', true);
    const th = scene(); if (th) { Lofi.setMood(th.mood); Lofi.setAmbient(th.ambient); }
    Lofi.init(); if (store.get('music', true)) Lofi.play();
    setEco(store.get('eco', false));
    syncDock(); renderToday(); renderPlay(); poke();
    if (!store.get('helped2', false)) { store.set('helped2', true); setTimeout(() => toast('チャットで /1d6 などのコマンドが使えます（/help で一覧）'), 1200); }
  }
  function connect() {
    if (S.es) S.es.close();
    const es = S.es = new EventSource(`/api/stream?code=${encodeURIComponent(S.code)}&id=${S.id}&token=${S.token}`);
    es.onmessage = e => handle(JSON.parse(e.data));
    es.onerror = () => { if (es.readyState === EventSource.CLOSED && S.es === es && S.joined) setTimeout(() => rejoin().catch(() => {}), 1200); };
  }
  // 入り直しは同時に1回だけ（二重入室を防ぐ）
  function rejoin() {
    if (S.rejoining) return S.rejoining;
    S.rejoining = (async () => {
      for (let i = 0; ; i++) {
        try {
          const r = await post('/api/join', { code: S.code, roomName: S.roomName, private: !!S.private, ownerKey, name: S.name || store.get('name', ''), icon: S.icon, task: $('#taskInput').value, status: S.status, total: Math.floor(store.get('playSec', 0) / 60) });
          S.id = r.id; S.token = r.token; S.code = r.code; saveSess(); connect(); return;
        } catch { if (i >= 20) throw new Error('rejoin failed'); await new Promise(ok => setTimeout(ok, 3000)); }
      }
    })().finally(() => { S.rejoining = null; });
    return S.rejoining;
  }
  setInterval(() => { if (S.joined && !S.rejoining) post('/api/ping', auth()).catch(() => {}); }, 20000);

  function handle(msg) {
    switch (msg.type) {
      case 'state':
        S.members = new Map(msg.members.map(m => [m.id, m]));
        S.roomName = msg.room.name; S.private = !!msg.room.private; saveSess();
        $('#inviteMeta').classList.toggle('hidden', S.private); $('#soloMeta').classList.toggle('hidden', !S.private);
        $('#roomName').textContent = msg.room.name; $('#roomCode').textContent = msg.room.code;
        $('#chatLog').replaceChildren(); msg.chat.forEach(addChat);
        setTimer(msg); renderMembers();
        { const me = S.members.get(S.id); if (me) { S.status = me.status; syncStatus(); } }
        break;
      case 'member': {
        const old = S.members.get(msg.member.id);
        S.members.set(msg.member.id, { ...old, ...msg.member }); renderMembers();
        if (!old && msg.member.id !== S.id) toast(`${msg.member.name} さんが来ました`);
        break;
      }
      case 'leave': S.members.delete(msg.id); renderMembers(); break;
      case 'chat': addChat(msg.msg); if (!msg.msg.sys && msg.msg.from !== S.id && uiHidden()) toast(`${msg.msg.name}：${msg.msg.text}`); break;
      case 'react': floatReact(msg.id, msg.emoji); break;
      case 'timer':
        setTimer(msg);
        if (msg.ev === 'phase') {
          const f = msg.timer.phase === 'focus', text = f ? '集中タイムが始まりました' : 'おつかれさま。休憩しましょう';
          Lofi.chime(); toast(text); notify(text);
          if (f && S.status === 'break') setStatus('focus'); if (!f && S.status === 'focus') setStatus('break');
        }
        if (msg.ev === 'reset' && S.status === 'break') setStatus('focus');
        break;
    }
  }
  function notify(text) {
    S.alertUntil = Date.now() + 10000; S.alertText = text; // Electron ではタスクバーが点滅
    if (document.hasFocus()) return;
    try { if (window.Notification && Notification.permission === 'granted') new Notification('とまり木', { body: text, silent: true }); } catch {}
  }

  /* ---------- メンバー ---------- */
  function renderMembers() {
    const ul = $('#memberList'), seats = $('#seats'); ul.replaceChildren(); seats.replaceChildren();
    const arr = [...S.members.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    $('#count').textContent = arr.length + '人';
    for (const m of arr) {
      const li = document.createElement('li'); li.className = 'member'; li.dataset.id = m.id;
      const av = document.createElement('div'); av.className = 'avatar ' + m.status; avatar(av, m.icon);
      const body = document.createElement('div'); body.className = 'm-body';
      const nm = document.createElement('div'); nm.className = 'm-name'; nm.textContent = m.name;
      if (m.id === S.id) { const s = document.createElement('small'); s.textContent = 'あなた'; nm.append(s); }
      const tk = document.createElement('div'); tk.className = 'm-task'; tk.textContent = m.task || '—';
      body.append(nm, tk);
      const meta = document.createElement('div'); meta.className = 'm-meta';
      const st = document.createElement('span'); st.className = 'st ' + m.status; st.textContent = ST[m.status];
      const el = document.createElement('span'); el.textContent = '累計 ' + dur(m.total || 0); el.title = `この部屋に ${elapsed(m.joinedAt)}`;
      meta.append(st, el); li.append(av, body, meta); ul.append(li);
      // 景色の上の席
      const seat = document.createElement('div'); seat.className = 'seat'; seat.dataset.id = m.id;
      seat.title = `${m.name}（${ST[m.status]}）　累計 ${dur(m.total || 0)}${m.task ? '\n' + m.task : ''}`;
      const sav = document.createElement('div'); sav.className = 'avatar ' + m.status; avatar(sav, m.icon);
      const sn = document.createElement('span'); sn.textContent = m.name; seat.append(sav, sn); seats.append(seat);
    }
  }
  setInterval(() => { if (S.joined) renderMembers(); }, 60000);

  function floatReact(id, emoji) {
    const av = document.querySelector(`.seat[data-id="${CSS.escape(id)}"] .avatar`); let x, y;
    if (av) { const r = av.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top - 4; }
    else { x = innerWidth * (.3 + Math.random() * .4); y = innerHeight * .62; }
    const s = document.createElement('span'); s.className = 'float'; s.textContent = emoji; s.style.left = x + 'px'; s.style.top = y + 'px';
    s.onanimationend = () => s.remove(); document.body.append(s);
  }
  $$('.reacts button').forEach(b => b.onclick = () => post('/api/react', { ...auth(), emoji: b.textContent }).catch(() => {}));

  /* ---------- チャット ---------- */
  function addChat(msg) {
    const li = document.createElement('li');
    if (msg.sys) { li.className = 'sys'; li.textContent = msg.text; }
    else if (msg.cmd === 'me') { li.className = 'me-act'; li.textContent = `＊ ${msg.name} ${msg.text}`; }
    else { const b = document.createElement('b'); b.textContent = msg.name; li.append(b, document.createTextNode(msg.text)); if (msg.cmd) li.className = 'cmd'; }
    const tm = document.createElement('time'); tm.textContent = hm(msg.at); li.append(tm);
    const log = $('#chatLog'), atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    log.append(li); while (log.children.length > 100) log.firstChild.remove();
    if (atBottom) log.scrollTop = log.scrollHeight;
  }
  let composing = false;
  $('#chatInput').addEventListener('compositionstart', () => { composing = true; });
  $('#chatInput').addEventListener('compositionend', () => { setTimeout(() => { composing = false; }, 0); });
  $('#chatInput').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.isComposing || composing || e.keyCode === 229)) e.preventDefault(); });
  /* コマンド */
  const COMMANDS = [
    ['/1d6', 'ダイスを振る（2d6、1d100+5 なども）', '/1d6'],
    ['/1d100<=50', '判定つきダイス（成功・失敗。1d100はクリティカル/ファンブルあり）', '/1d100<='],
    ['/coin', 'コイントス', '/coin'],
    ['/omikuji', 'おみくじ', '/omikuji'],
    ['/janken グー', 'とまり木とじゃんけん', '/janken '],
    ['/choose A B C', 'どれかを選んでもらう', '/choose '],
    ['/8ball 質問', 'なんでも占い', '/8ball '],
    ['/lucky', '今日のラッキーアイテム', '/lucky'],
    ['/me 動作', '動作を書く（例：/me コーヒーを淹れた）', '/me '],
    ['/help', 'コマンド一覧', '/help'],
  ];
  function showHelp() {
    const log = $('#chatLog');
    for (const [c, d] of COMMANDS) { const li = document.createElement('li'); li.className = 'sys'; li.textContent = `${c}　${d}`; log.append(li); }
    log.scrollTop = log.scrollHeight;
  }
  function suggest() {
    const v = $('#chatInput').value, box = $('#cmdSuggest'); box.replaceChildren();
    if (!v.startsWith('/') || /\s/.test(v)) { box.classList.add('hidden'); return; }
    const q = v.slice(1).toLowerCase();
    const hits = COMMANDS.filter(([c]) => c.slice(1).toLowerCase().startsWith(q) || (/^\d/.test(q) && c.startsWith('/1d')));
    if (!hits.length || (hits.length === 1 && hits[0][0] === v)) { box.classList.add('hidden'); return; }
    for (const [c, d, ins] of hits) {
      const b = document.createElement('button'); b.type = 'button';
      const k = document.createElement('code'); k.textContent = c; const t = document.createElement('span'); t.textContent = d;
      b.append(k, t); b.onmousedown = ev => { ev.preventDefault(); $('#chatInput').value = ins; $('#chatInput').focus(); suggest(); };
      box.append(b);
    }
    box.classList.remove('hidden');
  }
  $('#chatInput').addEventListener('input', suggest);
  $('#chatInput').addEventListener('blur', () => setTimeout(() => $('#cmdSuggest').classList.add('hidden'), 100));
  $('#chatInput').addEventListener('keydown', e => {
    const first = $('#cmdSuggest button');
    if (e.key === 'Tab' && first && !$('#cmdSuggest').classList.contains('hidden')) { e.preventDefault(); first.dispatchEvent(new MouseEvent('mousedown')); }
  });
  $('#chatForm').onsubmit = async e => {
    e.preventDefault(); if (composing) return;
    const input = $('#chatInput'), text = input.value.trim(); if (!text) return;
    input.value = ''; $('#cmdSuggest').classList.add('hidden');
    if (text === '/help' || text === '/?' || text === '/ヘルプ') return showHelp();
    try { await post('/api/chat', { ...auth(), text }); }
    catch (x) {
      if (x.message === '403') { try { await rejoin(); await post('/api/chat', { ...auth(), text }); return; } catch {} }
      if ((x.message === '400' || x.message === '429') && x.detail) { input.value = text; return toast(x.detail); }
      input.value = text; toast('送信できませんでした（' + x.message + '）。サーバーが動いているか確認してください');
    }
  };

  /* ---------- 自分の状態 ---------- */
  function setStatus(st) { S.status = st; syncStatus(); post('/api/update', { ...auth(), status: st }).catch(() => {}); }
  function syncStatus() { $$('#statusSeg button').forEach(b => b.classList.toggle('on', b.dataset.st === S.status)); $('#meAvatar').className = 'avatar ' + S.status; }
  $$('#statusSeg button').forEach(b => b.onclick = () => setStatus(b.dataset.st));
  let taskT;
  $('#taskInput').oninput = e => { clearTimeout(taskT); taskT = setTimeout(() => { store.set('task', e.target.value); post('/api/update', { ...auth(), task: e.target.value }).catch(() => {}); }, 500); };
  $('#taskInput').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };

  // 累計起動時間：アプリ（ページ）を開いているあいだずっと数える。最小化中も含む
  let playSec = store.get('playSec', 0);
  const playMin = () => Math.floor(playSec / 60);
  function renderPlay() { $('#totalPlay').textContent = dur(playMin()); }
  setInterval(() => {
    playSec = store.get('playSec', 0) + 1; store.set('playSec', playSec);
    if (playSec % 60 === 0) { renderPlay(); }
    if (S.joined && playSec % 300 === 0) post('/api/update', { ...auth(), total: playMin() }).catch(() => {}); // みんなの一覧にも5分ごとに反映
  }, 1000);

  // 今日の集中時間：共有タイマーが「集中」で動いていて、自分も「集中」のあいだを数える
  let focusSec = store.get(todayKey(), 0);
  function renderToday() { $('#todayFocus').textContent = dur(Math.floor(focusSec / 60)); }
  setInterval(() => {
    const t = S.timer; if (!S.joined || !t || !t.running || t.phase !== 'focus' || S.status !== 'focus') return;
    focusSec = store.get(todayKey(), 0) + 1; store.set(todayKey(), focusSec);
    if (focusSec % 60 === 0) renderToday();
  }, 1000);

  /* ---------- 共有タイマー ---------- */
  function setTimer(msg) { S.timer = msg.timer; S.offset = msg.now - Date.now(); renderTimer(); }
  const remain = () => { const t = S.timer; return !t ? 0 : t.running ? t.endsAt - (Date.now() + S.offset) : t.remain; };
  function renderTimer() {
    const t = S.timer; if (!t) return;
    const r = remain(), total = t.dur || (t.phase === 'focus' ? t.focusMin : t.breakMin) * 60000, label = t.phase === 'focus' ? '集中' : '休憩';
    $('#timerTime').textContent = fmt(r); $('#phaseLabel').textContent = label; $('#roundLabel').textContent = 'ROUND ' + t.round;
    $('#tStart').textContent = t.running ? '一時停止' : '開始';
    $('#timerBar').style.width = Math.min(100, Math.max(0, 100 * (1 - r / total))) + '%';
    $('#timerBox').dataset.phase = t.phase;
    document.title = Date.now() < S.alertUntil ? `⏰ ${S.alertText}` : t.running ? `${fmt(r)} ${label} · とまり木` : 'とまり木';
  }
  setInterval(renderTimer, 250);
  const timer = (action, extra = {}) => post('/api/timer', { ...auth(), action, ...extra }).catch(x => { if (x.message !== '429') toast('タイマーを操作できませんでした'); });
  function toggleTimer() {
    Lofi.init();
    try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch {}
    timer(S.timer && S.timer.running ? 'pause' : 'start');
  }
  $('#tStart').onclick = toggleTimer;
  $('#tReset').onclick = () => timer('reset');
  $('#tSkip').onclick = () => timer('skip');
  $('#tCfg').onclick = () => { $('#timerCfg').classList.toggle('hidden'); if (S.timer) { $('#focusMin').value = S.timer.focusMin; $('#breakMin').value = S.timer.breakMin; } };
  $('#cfgSave').onclick = () => {
    timer('config', { focusMin: +$('#focusMin').value, breakMin: +$('#breakMin').value }); $('#timerCfg').classList.add('hidden');
    if (S.timer && S.timer.running) toast('新しい時間は次の区切りから反映されます');
  };

  /* ---------- 招待 ---------- */
  $('#copyInvite').onclick = async () => {
    const host = S.info.ips[0] || location.hostname, url = `http://${host}:${S.info.port}/?room=${S.code}`;
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; }
    catch { const ta = document.createElement('textarea'); ta.value = url; document.body.append(ta); ta.select(); try { ok = document.execCommand('copy'); } catch {} ta.remove(); }
    toast(ok ? `コピーしました：${url}` : url);
  };

  /* ---------- 音 ---------- */
  $('#musicVol').value = store.get('mvol', .6); $('#ambVol').value = store.get('avol', .5);
  let own = null, ownList = [], ownIdx = 0, ownShuffle = store.get('shuffle', false), ownOrder = [];
  // 何も鳴らしていないときは音の処理ごと止める（CPU節約）
  let suspT;
  function audioIdle() {
    clearTimeout(suspT); const c = Lofi.ctx; if (!c) return;
    if (Lofi.playing || Lofi.ambOn) c.resume(); else suspT = setTimeout(() => { if (!Lofi.playing && !Lofi.ambOn) c.suspend(); }, 1500);
  }
  function setEco(on) { store.set('eco', on); document.body.classList.toggle('eco', on); Scenes.setEco(on); syncDock(); }
  $('#ecoBtn').onclick = () => { const on = !Scenes.eco; setEco(on); toast(on ? '省エネ：写真の動きと演出を止めました' : '省エネを解除しました'); };
  function syncDock() {
    $('#ecoBtn').classList.toggle('on', Scenes.eco); audioIdle();
    $('#musicBtn').classList.toggle('on', Lofi.playing);
    $('#beatBtn').classList.toggle('on', Lofi.beatOn);
    $('#ambBtn').classList.toggle('on', Lofi.ambOn);
    $('#ownLabel').classList.toggle('on', !!own);
  }
  function toggleMusic() { stopOwn(); const on = !Lofi.playing; on ? Lofi.play() : Lofi.pause(); store.set('music', on); syncDock(); }
  function toggleAmb() { const on = !Lofi.ambOn; Lofi.setAmbOn(on); store.set('amb', on); syncDock(); }
  $('#musicBtn').onclick = toggleMusic; $('#ambBtn').onclick = toggleAmb;
  $('#beatBtn').onclick = () => { Lofi.beatOn = !Lofi.beatOn; store.set('beat', Lofi.beatOn); syncDock(); };
  $('#musicVol').oninput = e => { const v = +e.target.value; Lofi.setMusicVol(v); if (own) own.volume = v; store.set('mvol', v); };
  $('#ambVol').oninput = e => { const v = +e.target.value; Lofi.setAmbVol(v); store.set('avol', v); };
  /* ---------- 自分の曲：ファイル・フォルダを投げると順番に再生し、最後まで行ったら先頭に戻る ---------- */
  const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba|webm)$/i;
  const natural = (a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, 'ja', { numeric: true, sensitivity: 'base' });
  function shuffled(n) { const o = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [o[i], o[j]] = [o[j], o[i]]; } return o; }
  function startOwn(files, label) {
    const list = files.filter(f => AUDIO_EXT.test(f.name) || (f.type || '').startsWith('audio/')).sort(natural);
    if (!list.length) return toast('音源ファイルが見つかりませんでした（mp3 / m4a / wav / ogg / flac など）');
    Lofi.pause(); store.set('music', false);
    ownList = list; ownOrder = ownShuffle ? shuffled(list.length) : [...list.keys()]; ownIdx = 0; playOwn();
    $('#ownCtl').classList.remove('hidden');
    toast(`${label ? '「' + label + '」の' : ''}${list.length}曲を${ownShuffle ? 'シャッフルで' : '順番に'}再生します（最後まで行ったら最初から）`);
  }
  function playOwn() {
    if (own) { own.onended = own.onerror = null; own.pause(); URL.revokeObjectURL(own.src); }
    const f = ownList[ownOrder[ownIdx]]; own = new Audio(URL.createObjectURL(f)); own.volume = +$('#musicVol').value;
    own.onended = () => nextOwn(1);
    own.onerror = () => { toast(`「${f.name}」は再生できないので飛ばします`); setTimeout(() => nextOwn(1), 300); };
    own.play().catch(() => {});
    $('#ownName').textContent = `${ownIdx + 1}/${ownList.length}　${f.name.replace(/\.[^.]+$/, '')}`; $('#ownName').title = f.webkitRelativePath || f.name;
    syncDock();
  }
  function nextOwn(d) {
    if (!ownList.length) return;
    ownIdx += d;
    if (ownIdx >= ownList.length) { ownIdx = 0; if (ownShuffle) ownOrder = shuffled(ownList.length); } // フォルダ内リピート
    if (ownIdx < 0) ownIdx = ownList.length - 1;
    playOwn();
  }
  function stopOwn() {
    if (!own) return; own.onended = own.onerror = null; own.pause(); URL.revokeObjectURL(own.src);
    own = null; ownList = []; $('#ownName').textContent = ''; $('#ownCtl').classList.add('hidden'); syncDock();
  }
  $('#ownPrev').onclick = () => { if (own && own.currentTime > 3) own.currentTime = 0; else nextOwn(-1); };
  $('#ownNext').onclick = () => nextOwn(1);
  $('#ownPause').onclick = () => { if (!own) return; own.paused ? own.play() : own.pause(); $('#ownPause').textContent = own.paused ? '▶' : '❚❚'; };
  $('#ownShuffle').classList.toggle('on', ownShuffle);
  $('#ownShuffle').onclick = () => {
    ownShuffle = !ownShuffle; store.set('shuffle', ownShuffle); $('#ownShuffle').classList.toggle('on', ownShuffle);
    if (ownList.length) { const cur = ownOrder[ownIdx]; ownOrder = ownShuffle ? shuffled(ownList.length) : [...ownList.keys()]; ownIdx = Math.max(0, ownOrder.indexOf(cur)); }
    toast(ownShuffle ? 'シャッフル再生' : '順番に再生');
  };
  $('#ownStop').onclick = () => { stopOwn(); toast('自分の曲を止めました'); };
  $('#ownMusic').onchange = e => { $('#ownMenu').classList.add('hidden'); const files = [...e.target.files]; e.target.value = ''; if (files.length) startOwn(files); };
  $('#ownFolder').onchange = e => {
    $('#ownMenu').classList.add('hidden');
    const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
    startOwn(files, (files[0].webkitRelativePath || '').split('/')[0]);
  };
  $('#ownLabel').onclick = e => { e.stopPropagation(); $('#ownMenu').classList.toggle('hidden'); };
  document.addEventListener('click', e => { if (!e.target.closest('#ownMenu') && !e.target.closest('#ownLabel')) $('#ownMenu').classList.add('hidden'); });
  $$('#ownMenu label').forEach(l => l.addEventListener('click', () => setTimeout(() => $('#ownMenu').classList.add('hidden'), 0)));

  // ウィンドウにフォルダ（またはファイル）をドラッグ＆ドロップしても再生できる
  async function readEntry(entry, out) {
    if (entry.isFile) { await new Promise(ok => entry.file(f => { Object.defineProperty(f, 'webkitRelativePath', { value: entry.fullPath.replace(/^\//, '') }); out.push(f); ok(); }, ok)); return; }
    if (!entry.isDirectory) return;
    const reader = entry.createReader();
    for (;;) { const batch = await new Promise(ok => reader.readEntries(ok, () => ok([]))); if (!batch.length) break; for (const en of batch) await readEntry(en, out); }
  }
  let dragDepth = 0;
  const isFileDrag = e => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragenter', e => { if (!S.joined || !isFileDrag(e)) return; e.preventDefault(); dragDepth++; $('#dropHint').classList.remove('hidden'); });
  addEventListener('dragover', e => { if (S.joined && isFileDrag(e)) e.preventDefault(); });
  addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropHint').classList.add('hidden'); } });
  addEventListener('drop', async e => {
    if (!S.joined || !isFileDrag(e)) return; e.preventDefault(); dragDepth = 0; $('#dropHint').classList.add('hidden');
    const entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    const out = []; for (const en of entries) await readEntry(en, out);
    const folder = entries.length === 1 && entries[0].isDirectory ? entries[0].name : '';
    startOwn(out.length ? out : [...e.dataTransfer.files], folder);
  });
  $('#openMy').onclick = () => { post('/api/open-my-folder', {}).catch(() => {}); toast('写真や動画を入れると「マイ景色」に出ます'); setTimeout(loadScenes, 8000); };

  /* ---------- 表示まわり ---------- */
  function tickClock() { const d = new Date(); $('#clockTime').textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes()); $('#clockDate').textContent = `${d.getMonth() + 1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）`; }
  tickClock(); setInterval(tickClock, 1000);
  let idleT;
  function poke() {
    document.body.classList.remove('idle'); clearTimeout(idleT);
    idleT = setTimeout(() => {
      if (!S.joined) return;
      const a = document.activeElement;
      if ((a && a.tagName === 'INPUT') || document.querySelector('.ui:hover') || !$('#scenePicker').classList.contains('hidden')) return poke();
      document.body.classList.add('idle');
    }, 12000);
  }
  ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'].forEach(ev => addEventListener(ev, poke, { passive: true }));
  let hideTold = false;
  function toggleHide() { const on = document.body.classList.toggle('hide-ui'); if (on && !hideTold) { toast('H キーかダブルクリックで元に戻ります'); hideTold = true; } }
  const fullscreen = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
  $('#hideUiBtn').onclick = toggleHide; $('#fsBtn').onclick = fullscreen;
  $('#helpBtn').onclick = () => toast('Space：タイマー　M：音楽　A：環境音　←→：景色　N：別の写真　H：景色だけ　F：全画面');
  $('#fx').ondblclick = () => { if (S.joined) toggleHide(); };
  addEventListener('keydown', e => {
    if (!S.joined || e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(); if (k === ' ' && e.target.tagName === 'BUTTON') return;
    const act = { h: toggleHide, f: fullscreen, ' ': toggleTimer, m: toggleMusic, a: toggleAmb, arrowleft: () => stepScene(-1), arrowright: () => stepScene(1), n: () => $('#nextPhoto').click(), escape: () => togglePicker(false) }[k];
    if (act) { e.preventDefault(); act(); }
  });
  $('#leaveBtn').onclick = async () => { S.joined = false; sess.set(null); if (S.es) S.es.close(); await post('/api/leave', auth()).catch(() => {}); location.href = '/'; };

  /* ---------- リロードしたら同じ部屋へ戻る ---------- */
  const saved = sess.get();
  if (saved && saved.code && (!qRoom || qRoom.toUpperCase() === saved.code || saved.private)) {
    S.name = saved.name; S.roomName = saved.roomName || ''; S.private = !!saved.private;
    enterApp({ id: saved.id, token: saved.token, code: saved.code }); // トークンが切れていれば自動で入り直す
  }
})();
