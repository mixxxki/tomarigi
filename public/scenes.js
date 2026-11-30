// 景色：実写の写真／動画を背景に表示し、その上に雨・雪・霧などの演出を重ねる
(function () {
  'use strict';
  const TAU = Math.PI * 2, R = Math.random;
  function glow(c, x, y, r, col, a) { if (r <= 0 || a <= 0) return; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }

  const FX = {
    rain: {
      init(w, h) { this.p = Array.from({ length: Math.round(w * h / 4500) }, () => ({ x: R() * w, y: R() * h, l: 14 + R() * 28, v: 900 + R() * 700 })); },
      frame(c, w, h, t, dt) {
        c.strokeStyle = 'rgba(215,228,255,.17)'; c.lineWidth = 1; c.beginPath();
        for (const s of this.p) { s.y += s.v * dt; s.x += s.v * dt * .06; if (s.y > h) { s.y = -s.l; s.x = R() * w; } c.moveTo(s.x, s.y); c.lineTo(s.x - s.l * .06, s.y - s.l); }
        c.stroke();
      },
    },
    snow: {
      init(w, h) { this.p = Array.from({ length: Math.round(w * h / 5000) }, () => ({ x: R() * w, y: R() * h, z: R(), ph: R() * TAU })); },
      frame(c, w, h, t, dt) {
        const wind = 10 + Math.sin(t * .1) * 10, layers = [[], [], []];
        for (const f of this.p) {
          f.y += (18 + f.z * 55) * dt; f.x += (Math.sin(t * .6 + f.ph) * (8 + f.z * 14) + wind * (.4 + f.z)) * dt;
          if (f.y > h + 5) { f.y = -5; f.x = R() * w; } if (f.x > w + 5) f.x = -5;
          layers[Math.min(2, f.z * 3 | 0)].push(f);
        }
        layers.forEach((L, i) => { // 奥・中・手前の3層をまとめて1回で描く
          c.fillStyle = `rgba(255,255,255,${.5 + i * .2})`; c.beginPath();
          for (const f of L) { const r = .7 + f.z * 2.2; c.moveTo(f.x + r, f.y); c.arc(f.x, f.y, r, 0, TAU); }
          c.fill();
        });
      },
    },
    motes: { // 光の中を漂う小さな粒
      init(w, h) { this.p = Array.from({ length: 55 }, () => ({ x: R() * w, y: R() * h, r: 1 + R() * 2, vx: (R() - .5) * 8, vy: -3 - R() * 7, ph: R() * TAU, sp: .3 + R() * .8 })); },
      frame(c, w, h, t, dt) {
        c.globalCompositeOperation = 'lighter';
        for (const m of this.p) {
          m.x += (m.vx + Math.sin(t * .3 + m.ph) * 6) * dt; m.y += m.vy * dt;
          if (m.y < -10) { m.y = h + 10; m.x = R() * w; } if (m.x < -10) m.x = w + 10; if (m.x > w + 10) m.x = -10;
          const a = .2 + .3 * Math.max(0, Math.sin(t * m.sp + m.ph));
          glow(c, m.x, m.y, m.r * 5, '255,244,210', a * .35); c.fillStyle = `rgba(255,248,225,${a})`; c.fillRect(m.x - m.r / 2, m.y - m.r / 2, m.r, m.r);
        }
        c.globalCompositeOperation = 'source-over';
      },
    },
    fireflies: {
      init(w, h) { this.p = Array.from({ length: 24 }, () => ({ x: R() * w, y: h * (.72 + R() * .25), vx: (R() - .5) * 30, vy: (R() - .5) * 20, ph: R() * TAU, sp: .8 + R() * 1.5 })); },
      frame(c, w, h, t, dt) {
        c.globalCompositeOperation = 'lighter';
        for (const f of this.p) {
          f.vx += (R() - .5) * 40 * dt; f.vy += (R() - .5) * 40 * dt; f.vx *= .995; f.vy *= .995; f.x += f.vx * dt; f.y += f.vy * dt;
          if (f.y < h * .7) f.vy += 10 * dt; if (f.y > h) f.vy -= 10 * dt; if (f.y < h * .55 || f.y > h + 10) { f.vy *= -1; f.y = Math.min(h + 10, Math.max(h * .55, f.y)); } if (f.x < 0) f.x = w; if (f.x > w) f.x = 0;
          const a = Math.max(0, Math.sin(t * f.sp + f.ph));
          glow(c, f.x, f.y, 10, '190,255,150', a * .5); c.fillStyle = `rgba(230,255,200,${a})`; c.fillRect(f.x - 1, f.y - 1, 2, 2);
        }
        c.globalCompositeOperation = 'source-over';
      },
    },
    mist: { // 低く流れる霧（形は一度だけ小さな画像に描いて使い回す＝軽い）
      init(w, h) {
        if (!this.sprite) { const s = this.sprite = document.createElement('canvas'); s.width = 256; s.height = 72; const g = s.getContext('2d'); g.translate(128, 36); g.scale(1, .28); glow(g, 0, 0, 128, '235,240,245', .11); }
        this.p = Array.from({ length: 5 }, () => ({ x: R() * w, y: h * (.55 + R() * .4), r: w * (.3 + R() * .2), v: 5 + R() * 8 }));
      },
      frame(c, w, h, t, dt) {
        for (const g of this.p) { g.x += g.v * dt; if (g.x - g.r > w) g.x = -g.r; c.drawImage(this.sprite, g.x - g.r, g.y - g.r * .28, g.r * 2, g.r * .56); }
      },
    },
  };

  const E = { cur: null, eco: false };
  let cv, ctx, bg, w, h, t = 0, last = 0, lastDraw = 0, active = [], curKey = '', curIm = null, rt, dirty = false;
  const hidden = () => document.hidden;
  // 粒の演出は等倍・30fpsで十分（高解像度・60fpsにしても見た目はほぼ同じで負荷は数倍）
  function resize() { w = innerWidth; h = innerHeight; cv.width = w; cv.height = h; active.forEach(f => f.init(w, h)); if (curIm) { const im = curIm; curKey = ''; media(im); } }
  function loop(ts) {
    requestAnimationFrame(loop);
    if (hidden() || E.eco) { last = ts; return; }               // 最小化中・省エネ中は描かない
    if (ts - lastDraw < 32) return; lastDraw = ts;
    const dt = Math.min(.08, (ts - last) / 1000 || 0); last = ts; t += dt;
    if (active.length || dirty) { ctx.clearRect(0, 0, w, h); dirty = false; for (const f of active) f.frame(ctx, w, h, t, dt); }
  }
  // 4K写真をそのまま動かすとGPUが重いので、画面サイズに合わせて縮小した絵を使う
  async function fitted(img) {
    const k = Math.min(window.devicePixelRatio || 1, 1.5) * 1.14, cw = Math.round(w * k), ch = Math.round(h * k);
    const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    if (s >= 1) return null;                                     // 元が小さければ縮小不要
    const sw = cw / s, sh = ch / s, sx = (img.naturalWidth - sw) / 2, sy = (img.naturalHeight - sh) / 2;
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    try { const bmp = await createImageBitmap(img, sx, sy, sw, sh, { resizeWidth: cw, resizeHeight: ch, resizeQuality: 'high' }); c.getContext('2d').drawImage(bmp, 0, 0); bmp.close(); }
    catch { c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch); }
    return c;
  }
  function media(im) {
    const key = im ? im.file : ''; if (key === curKey) return; curKey = key; curIm = im;
    const olds = [...bg.querySelectorAll('.bg-layer')];
    const swap = el => { if (curKey !== key) return; el.classList.add('bg-layer'); el.style.setProperty('--dx', ((R() - .5) * 5).toFixed(2) + '%'); el.style.setProperty('--dy', ((R() - .5) * 3).toFixed(2) + '%');
      bg.append(el); requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('in'))); setTimeout(() => olds.forEach(o => o.remove()), 2400); };
    if (!im) { olds.forEach(o => o.classList.remove('in')); setTimeout(() => olds.forEach(o => o.remove()), 2400); return; }
    if (/\.(mp4|webm)$/i.test(decodeURIComponent(im.file))) {
      const v = document.createElement('video'); Object.assign(v, { muted: true, loop: true, playsInline: true, autoplay: true });
      v.addEventListener('canplay', () => { swap(v); v.play().catch(() => {}); }, { once: true }); v.src = im.file; return;
    }
    const img = new Image(); img.decoding = 'async'; img.alt = '';
    img.onload = async () => { const c = await fitted(img).catch(() => null); swap(c || img); };
    img.src = im.file;
  }
  function syncPause() {
    const p = hidden() || E.eco; document.body.classList.toggle('paused', p);
    bg.querySelectorAll('video').forEach(v => p ? v.pause() : v.play().catch(() => {}));
    if (E.eco) ctx.clearRect(0, 0, w, h); else dirty = true;
  }
  E.setEco = on => { E.eco = !!on; syncPause(); };
  E.start = (canvas, bgEl) => {
    cv = canvas; ctx = cv.getContext('2d'); bg = bgEl; resize();
    addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 200); });
    document.addEventListener('visibilitychange', syncPause);
    requestAnimationFrame(loop);
  };
  E.apply = (theme, idx = 0) => {
    const changed = !E.cur || E.cur.id !== theme.id; E.cur = theme;
    if (changed) { active = (theme.fx || []).map(k => FX[k]).filter(Boolean); active.forEach(f => f.init(w, h)); dirty = true; }
    const im = theme.images.length ? theme.images[((idx % theme.images.length) + theme.images.length) % theme.images.length] : null;
    media(im); return im;
  };
  window.Scenes = E;
})();
