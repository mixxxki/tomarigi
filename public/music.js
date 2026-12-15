// 癒しの音楽：Web Audioでその場で生成するローファイ＋環境音（著作権フリー）
(function () {
  'use strict';
  const MOODS = {
    rain:  { bpm: 72, beat: 1,   mel: .35, wave: 'sine',     swing: .18, prog: [
      [[5, 'maj7'], [4, 'm7'], [2, 'm7'], [0, 'maj7']], [[2, 'm9'], [7, 'dom9'], [0, 'maj7'], [9, 'm7']], [[5, 'maj7'], [7, 'sus'], [4, 'm7'], [9, 'm9']]] },
    sea:   { bpm: 66, beat: .6,  mel: .3,  wave: 'sine',     swing: .12, prog: [
      [[3, 'maj9'], [0, 'm9'], [8, 'maj7'], [10, 'sus']], [[8, 'maj9'], [10, 'sus'], [3, 'maj7'], [0, 'm7']], [[5, 'm9'], [10, 'dom9'], [3, 'maj9'], [8, 'maj7']]] },
    stars: { bpm: 62, beat: .45, mel: .28, wave: 'triangle', swing: .15, prog: [
      [[2, 'm9'], [7, 'dom9'], [0, 'maj9'], [9, 'm7']], [[5, 'maj9'], [4, 'm7'], [2, 'm9'], [0, 'maj7']], [[9, 'm9'], [2, 'm7'], [7, 'sus'], [0, 'maj9']]] },
    ruins: { bpm: 58, beat: .25, mel: .4,  wave: 'triangle', swing: .1, box: true, prog: [
      [[9, 'm9'], [5, 'maj7'], [0, 'maj9'], [4, 'm7']], [[5, 'maj9'], [7, 'sus'], [9, 'm7'], [9, 'm9']], [[2, 'm9'], [5, 'maj7'], [0, 'maj9'], [7, 'sus']]] },
  };
  const TYPES = { maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], dom9: [0, 4, 10, 14], sus: [0, 5, 7, 10] };
  const mtof = n => 440 * Math.pow(2, (n - 69) / 12);

  class Lofi {
    constructor() { this.ctx = null; this.playing = false; this.mood = this.next = 'rain'; this.beatOn = true; this.step = 0; this.bar = 0; this.last = 0; this.amb = {}; this.ambType = 'rain'; this.ambOn = true; this.mv = .6; this.av = .5; this.nextCricket = 0; }
    init() {
      if (this.ctx) { this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC({ latencyHint: 'playback' }); // バッファを大きめにして音切れ・プチプチを防ぐ
      // 速すぎるリミッターは低音を歪ませるので、ゆっくり効くコンプ1段＋全体の音量を下げて余裕を持たせる
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = .015; comp.release.value = .35; comp.connect(c.destination);
      this.master = c.createGain(); this.master.gain.value = .62; this.master.connect(comp);
      this.wobble = this.gainNode(8); const wl = c.createOscillator(); wl.frequency.value = .3; wl.connect(this.wobble); wl.start(); // テープの揺れ（±8セント）
      this.musicVol = c.createGain(); this.musicVol.gain.value = this.mv; this.musicVol.connect(this.master);
      this.tape = c.createBiquadFilter(); this.tape.type = 'lowpass'; this.tape.frequency.value = 3800; this.tape.connect(this.musicVol);
      this.bus = c.createGain(); this.bus.gain.value = 0; this.bus.connect(this.tape);
      this.rev = c.createConvolver(); this.rev.buffer = this.impulse(2.4, 2.8);
      const wet = c.createGain(); wet.gain.value = .55; this.rev.connect(wet); wet.connect(this.bus);
      this.white = this.noise('white', 3); this.brownB = this.noise('brown', 5); this.pinkB = this.noise('pink', 5);
      const cr = c.createBufferSource(); cr.buffer = this.crackle(); cr.loop = true;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200; const crg = c.createGain(); crg.gain.value = .08;
      cr.connect(hp).connect(crg); cr.start(); this.crackleOut = crg; // 音楽を止めている間はつながない＝処理しない
      this.ambVol = c.createGain(); this.ambVol.gain.value = this.av; this.ambMaster = c.createGain(); this.ambMaster.gain.value = 0;
      this.ambVol.connect(this.master); this._ambCon = false;
      this.buildAmbient(); this.setAmbient(this.ambType); this.setAmbOn(this.ambOn);
      setInterval(() => this.tick(), 25);
    }
    noise(type, sec) {
      const c = this.ctx, sr = c.sampleRate, n = sr * sec, F = Math.floor(sr * .05), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
      let l = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        if (type === 'white') d[i] = w;
        else if (type === 'brown') { l = (l + .02 * w) / 1.02; d[i] = l * 3.5; }
        else { b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852; b3 = .8665 * b3 + w * .3104856; b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362) * .11; b6 = w * .115926; }
      }
      for (let i = 0; i < F; i++) { const k = i / F; d[i] = d[i] * k + d[n - F + i] * (1 - k); } // ループのつなぎ目を滑らかに
      return b;
    }
    loopSrc(buf) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf.duration - .05; s.start(0, Math.random() * (buf.duration - .1)); return s; }
    crackle() {
      const c = this.ctx, n = Math.floor(c.sampleRate * 13.7), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) {
        d[i] += (Math.random() * 2 - 1) * .003;
        if (Math.random() < .00007) { const a = (Math.random() * .25 + .05) * (Math.random() < .5 ? -1 : 1); for (let k = 0; k < 12 && i + k < n; k++) d[i + k] += a * Math.exp(-k / 2); } // 1秒に3回ほどの控えめなレコード音
      }
      return b;
    }
    impulse(sec, decay) {
      const c = this.ctx, n = c.sampleRate * sec, b = c.createBuffer(2, n, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
      return b;
    }
    filt(type, f, q = .7) { const x = this.ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }
    gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
    gainNode(v) { return this.gain(v); }
    lfo(f) { const o = this.ctx.createOscillator(); o.frequency.value = f; o.start(); return o; }
    buildAmbient() {
      const mk = () => this.gain(0); // つなぐのは setAmbient で選ばれたときだけ
      { const g = mk(); this.loopSrc(this.pinkB).connect(this.filt('highpass', 500)).connect(this.filt('lowpass', 9000)).connect(this.gain(1.1)).connect(g);
        this.loopSrc(this.brownB).connect(this.filt('lowpass', 400)).connect(this.gain(.5)).connect(g); this.amb.rain = g; }
      { const g = mk(), l = this.lfo(.085), mod = this.gain(.45), mod2 = this.gain(.05);
        l.connect(this.gain(.4)).connect(mod.gain); l.connect(this.gain(.05)).connect(mod2.gain);
        this.loopSrc(this.brownB).connect(this.filt('lowpass', 900)).connect(mod).connect(g);
        this.loopSrc(this.white).connect(this.filt('bandpass', 1500, .6)).connect(mod2).connect(g); this.amb.waves = g; }
      { const g = mk(), bp = this.filt('bandpass', 450, 1.4), mod = this.gain(1.2);
        this.lfo(.07).connect(this.gain(250)).connect(bp.frequency); this.lfo(.13).connect(this.gain(.7)).connect(mod.gain);
        this.loopSrc(this.pinkB).connect(bp).connect(mod).connect(g); this.amb.wind = g; }
      { const g = mk(), mod = this.gain(.12); this.lfo(2.7).connect(this.gain(.05)).connect(mod.gain);
        this.loopSrc(this.pinkB).connect(this.filt('highpass', 250)).connect(this.filt('lowpass', 4500)).connect(this.gain(.9)).connect(g);
        this.loopSrc(this.white).connect(this.filt('bandpass', 3200, .5)).connect(mod).connect(g); this.amb.stream = g; }
      { const g = mk(); this.loopSrc(this.brownB).connect(this.filt('lowpass', 250)).connect(this.gain(.25)).connect(g); this.amb.night = g; }
    }
    crickets() {
      const c = this.ctx, now = c.currentTime;
      if (this.nextCricket < now - 1) this.nextCricket = now + .3;
      if (now + .1 < this.nextCricket) return;
      const t = this.nextCricket, o = c.createOscillator(), g = this.gain(0), n = 2 + (Math.random() * 3 | 0);
      o.frequency.value = 4300 + Math.random() * 600; o.connect(g);
      if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.random() * 1.6 - .8; g.connect(p).connect(this.amb.night); } else g.connect(this.amb.night);
      for (let i = 0; i < n; i++) { const s = t + i * .07; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.05, s + .012); g.gain.linearRampToValueAtTime(0, s + .045); }
      o.start(t); o.stop(t + n * .07 + .05); this.nextCricket = t + .5 + Math.random() * 1.4;
    }
    tick() {
      const c = this.ctx; if (!c) return;
      if (this.ambOn && this.ambType === 'night') this.crickets();
      if (!this.playing) return;
      const m = MOODS[this.mood], sd = 60 / m.bpm / 4;
      if (this.nextTime < c.currentTime - .5) this.nextTime = c.currentTime + .05;
      while (this.nextTime < c.currentTime + .2) {
        this.playStep(this.step, this.nextTime, m, sd); this.nextTime += sd; this.step = (this.step + 1) % 16;
        if (this.step === 0) { this.bar++; if (this.next !== this.mood) { this.mood = this.next; return; } }
      }
    }
    playStep(s, t, m, sd) {
      if (s === 0 && this.bar % 8 === 0) this.progIdx = Math.random() * m.prog.length | 0; // 8小節ごとに進行を変える
      const ch = m.prog[(this.progIdx || 0) % m.prog.length], sw = s % 2 ? t + sd * m.swing : t, [pc, type] = ch[this.bar % ch.length];
      let iv = TYPES[type]; if (s === 0) this.inv = Math.random() * 3 | 0; iv = iv.map((x, k) => k < (this.inv || 0) ? x + 12 : x); // 転回
      const breakdown = this.bar % 16 >= 14; // 16小節ごとに2小節ビートを抜く
      if (s === 0) {
        this.pad(pc, iv, t, sd * 16); this.bass(36 + pc, t, sd * 6);
        TYPES[type].slice(0, 4).forEach((i, k) => this.keys(60 + (pc + i) % 12, t + k * .035, m, .4));
      }
      if (s === 8 && Math.random() < .6) this.bass(36 + pc + (Math.random() < .5 ? 7 : 0), t, sd * 4);
      if (this.beatOn && m.beat > 0 && !breakdown) {
        if (s === 0 || s === 10 || (s === 7 && Math.random() < .25)) this.kick(sw, m.beat);
        if (s === 4 || s === 12) this.snare(sw, m.beat);
        if (s % 2 === 0 || Math.random() < .15) this.hat(sw, m.beat * (s % 4 === 2 ? 1 : .6));
      }
      if (s % 2 === 0 && Math.random() < m.mel * (s === 0 ? .5 : 1)) {
        const pool = TYPES[type].map(i => 72 + (pc + i) % 12); let n = pool[Math.random() * pool.length | 0];
        if (n === this.last && pool.length > 1) n = pool[(pool.indexOf(n) + 1) % pool.length];
        if (Math.random() < .2) n += 12; if (n > 88) n -= 12;
        this.last = n; this.keys(n, sw, m, .7 + Math.random() * .3);
      }
    }
    out(node, wet) { node.connect(this.bus); if (wet) node.connect(this.gain(wet)).connect(this.rev); }
    pad(pc, iv, t, dur) {
      const c = this.ctx, lp = c.createBiquadFilter(), g = c.createGain(); lp.type = 'lowpass';
      lp.frequency.setValueAtTime(500, t); lp.frequency.linearRampToValueAtTime(1100, t + dur * .5); lp.frequency.linearRampToValueAtTime(600, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.04, t + 1.2); g.gain.setValueAtTime(.04, t + dur - .2); g.gain.linearRampToValueAtTime(0, t + dur + 1.4);
      lp.connect(g); this.out(g, .6);
      for (const i of iv.slice(0, 4)) { let n = 48 + pc + i; if (n > 67) n -= 12; for (const d of [-7, 7]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(n); o.detune.value = d; this.wobble.connect(o.detune); o.connect(lp); o.start(t); o.stop(t + dur + 1.6); } }
    }
    keys(n, t, m, v = 1) {
      const c = this.ctx, g = c.createGain(), f = mtof(n);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((m.box ? .07 : .09) * v, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + (m.box ? 2.2 : 1.6));
      this.out(g, m.box ? .9 : .5);
      const o = c.createOscillator(); o.type = m.wave; o.frequency.value = f; this.wobble.connect(o.detune); o.connect(g);
      const o2 = c.createOscillator(); o2.frequency.value = f * (m.box ? 4 : 2); o2.connect(this.gain(m.box ? .25 : .18)).connect(g);
      for (const x of [o, o2]) { x.start(t); x.stop(t + 2.4); }
    }
    bass(n, t, dur) {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = mtof(n);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.22, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      o.connect(this.filt('lowpass', 260)).connect(g); this.out(g, 0); o.start(t); o.stop(t + dur + .1);
    }
    kick(t, v) {
      const c = this.ctx, o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(42, t + .13);
      g.gain.setValueAtTime(.6 * v, t); g.gain.exponentialRampToValueAtTime(.001, t + .42); o.connect(g); this.out(g, 0); o.start(t); o.stop(t + .45);
    }
    hit(t, type, f, q, peak, dec, wet) {
      const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.white;
      g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(.0005, t + dec);
      s.connect(this.filt(type, f, q)).connect(g); this.out(g, wet); s.start(t, Math.random() * 2, dec + .05);
    }
    snare(t, v) { this.hit(t, 'bandpass', 1700, .7, .22 * v, .2, .25); }
    hat(t, v) { this.hit(t, 'highpass', 7500, .5, .06 * v, .035, 0); }
    play() {
      this.init(); if (!this.ctx || this.playing) return;
      this.playing = true; this.mood = this.next; this.step = 0; this.nextTime = this.ctx.currentTime + .12;
      clearTimeout(this._crCut); if (!this._crOn) { this.crackleOut.connect(this.bus); this._crOn = true; }
      const g = this.bus.gain; g.cancelScheduledValues(this.ctx.currentTime); g.setTargetAtTime(1, this.ctx.currentTime, .6);
    }
    pause() {
      if (!this.ctx || !this.playing) return; this.playing = false;
      this._crCut = setTimeout(() => { if (!this.playing && this._crOn) { this.crackleOut.disconnect(); this._crOn = false; } }, 1500);
      const g = this.bus.gain; g.cancelScheduledValues(this.ctx.currentTime); g.setTargetAtTime(0, this.ctx.currentTime, .3);
    }
    setMood(id) { if (!MOODS[id]) return; this.next = id; if (!this.playing) this.mood = id; }
    // 使っていない環境音は、フェードアウト後に配線を外す（外れたノードはブラウザが処理しない）
    setAmbient(type) {
      this.ambType = type; if (!this.ctx) return; const now = this.ctx.currentTime;
      for (const k in this.amb) {
        const g = this.amb[k]; clearTimeout(g._cut);
        if (k === type) { if (!g._on) { g.connect(this.ambMaster); g._on = true; } g.gain.setTargetAtTime(1, now, .8); }
        else if (g._on) { g.gain.setTargetAtTime(0, now, .8); g._cut = setTimeout(() => { g.disconnect(); g._on = false; }, 5000); }
      }
    }
    setAmbOn(on) {
      this.ambOn = on; if (!this.ctx) return; clearTimeout(this._ambCut);
      if (on && !this._ambCon) { this.ambMaster.connect(this.ambVol); this._ambCon = true; }
      this.ambMaster.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, .5);
      if (!on) this._ambCut = setTimeout(() => { if (!this.ambOn && this._ambCon) { this.ambMaster.disconnect(); this._ambCon = false; } }, 3000);
    }
    setMusicVol(v) { this.mv = v; if (this.ctx) this.musicVol.gain.setTargetAtTime(v, this.ctx.currentTime, .05); }
    setAmbVol(v) { this.av = v; if (this.ctx) this.ambVol.gain.setTargetAtTime(v, this.ctx.currentTime, .05); }
    chime() {
      this.init(); const c = this.ctx; if (!c) return; const t = c.currentTime + .05;
      [[76, 0], [83, .18], [88, .36]].forEach(([n, d]) => {
        const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
        o.frequency.value = mtof(n); o2.frequency.value = mtof(n) * 2.76; o2.connect(this.gain(.12)).connect(g); o.connect(g);
        g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(.12, t + d + .01); g.gain.exponentialRampToValueAtTime(.0005, t + d + 2.8);
        g.connect(this.master); for (const x of [o, o2]) { x.start(t + d); x.stop(t + d + 3); }
      });
    }
  }
  window.Lofi = new Lofi();
})();
