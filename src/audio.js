/* 程式合成音效與動態氛圍音（純 Web Audio API，無外部音檔，離線／itch.io／iOS PWA 皆即時可用）。
 * 所有音效經由壓縮器輸出，避免同時觸發時爆音；內建冷卻避免同幀連發。 */

const LS_MUTE = 'bs-mute';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 存不了就算了 */ } },
};

export const Sound = {
  ctx: null, master: null, comp: null, noiseBuf: null,
  muted: false, unlocked: false,
  cd: {}, stepT: 0,
  amb: null,   // BGM 載入前的夜晚氛圍墊底
  bgm: { loaded: false, mode: null, tracks: {} },   // 'main' (NightChase) / 'evac' (Escape)
  sfx: {},     // 結算等單次音效檔（mission_completed.ogg / game_over.ogg）

  init() {
    this.muted = store.get(LS_MUTE) === '1';
    const unlock = () => this.unlock();
    // iOS Safari／PWA 必須在 touchend 或 click 等使用者手勢內解鎖 AudioContext
    for (const ev of ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown']) {
      window.addEventListener(ev, unlock, { passive: true });
    }
    const pauseBg = () => {
      if (!this.ctx) return;
      if (this.master) this.master.gain.setValueAtTime(0, this.ctx.currentTime);
      if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
    };
    const resumeFg = () => {
      if (!this.ctx || document.hidden) return;
      if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 1.0, this.ctx.currentTime, 0.04);
      if (!this.muted && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => (document.hidden ? pauseBg() : resumeFg()));
    window.addEventListener('pagehide', pauseBg);
    window.addEventListener('blur', pauseBg);
    window.addEventListener('pageshow', resumeFg);
    window.addEventListener('focus', resumeFg);
  },

  unlock() {
    // iOS 17+：設成 playback，即使 iPhone 側邊開靜音模式也能正常播放遊戲音效
    if (navigator.audioSession) {
      try { navigator.audioSession.type = 'playback'; } catch { /* ignore */ }
    }
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10; comp.knee.value = 16; comp.ratio.value = 5;
      comp.attack.value = 0.004; comp.release.value = 0.14;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 1.0;
      comp.connect(master); master.connect(ctx.destination);
      this.ctx = ctx; this.comp = comp; this.master = master;
      // 預先產生 1.5 秒白噪音 buffer，供腳步、翻越、爆炸、風聲共用
      const len = Math.floor(ctx.sampleRate * 1.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.startAmbience();
      this.loadBgm();
    }
    if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {});
      // iOS WebKit 解鎖：播放 1 個靜音樣本喚醒硬體音訊輸出
      try {
        const s = this.ctx.createBufferSource();
        s.buffer = this.ctx.createBuffer(1, 1, 22050);
        s.connect(this.ctx.destination); s.start(0);
      } catch { /* ignore */ }
    }
    this.unlocked = true;
  },

  /** 非同步載入兩首 BGM（用 Web Audio 解碼：支援 iOS 音量淡入淡出＋無縫循環） */
  loadBgm() {
    if (this.bgm.loading || !this.ctx || typeof fetch !== 'function') return;
    this.bgm.loading = true;
    const loadOne = async (key, url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const buf = await this.ctx.decodeAudioData(arr);
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        gain.connect(this.master);   // BGM 不經壓縮器直接進 master，避免跟音效互相壓音量
        const src = this.ctx.createBufferSource();
        src.buffer = buf; src.loop = true;
        src.connect(gain); src.start(0);
        this.bgm.tracks[key] = { buf, src, gain };
        this.bgm.loaded = true;
      } catch { /* 載入失敗時退回原本氛圍音 */ }
    };
    const loadSfx = async (key, url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        this.sfx[key] = await this.ctx.decodeAudioData(await res.arrayBuffer());
      } catch { /* 載入或解碼失敗時保留原本合成音效備援 */ }
    };
    loadOne('main', './audio/night-chase.mp3');
    loadOne('evac', './audio/escape.mp3');
    loadSfx('win', './audio/mission_completed.ogg');
    loadSfx('lose', './audio/game_over.ogg');
  },

  /** 播放已解碼的單次音效檔 */
  playClip(buf, vol = 0.7) {
    if (!buf || this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    g.connect(this.master);
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.connect(g); s.start(0);
    return true;
  },

  /** 遊戲開始／重新開始時，將背景音樂重置回第 0 秒從頭播放 */
  restartBgm() {
    if (!this.ctx) return;
    for (const key of Object.keys(this.bgm.tracks)) {
      const tr = this.bgm.tracks[key];
      if (!tr || !tr.buf) continue;
      try { tr.src.stop(); } catch { /* ignore */ }
      try { tr.src.disconnect(); } catch { /* ignore */ }
      const src = this.ctx.createBufferSource();
      src.buffer = tr.buf; src.loop = true;
      src.connect(tr.gain); src.start(0);
      tr.src = src;
    }
  },

  setMuted(m) {
    this.muted = !!m;
    store.set(LS_MUTE, this.muted ? '1' : '0');
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 1.0, this.ctx.currentTime, 0.04);
    }
    if (!this.muted) this.unlock();
  },
  toggle() { this.setMuted(!this.muted); return this.muted; },

  /** 避免同類音效在極短時間內疊太多層 */
  ready(tag, minGap = 0.05) {
    if (this.muted) return false;
    if (!this.ctx) this.unlock();
    if (!this.ctx) return false;
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    const now = this.ctx.currentTime;
    if ((this.cd[tag] || 0) > now) return false;
    this.cd[tag] = now + minGap;
    return true;
  },

  /* ---------------- 基礎合成積木 ---------------- */
  tone(type, f0, f1, dur, vol, { delay = 0, attack = 0.005, filter = null } = {}) {
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t0);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(attack, dur * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    if (filter) {
      const flt = ctx.createBiquadFilter();
      flt.type = filter.type || 'lowpass'; flt.frequency.setValueAtTime(filter.freq || 1200, t0);
      if (filter.q) flt.Q.value = filter.q;
      o.connect(flt); flt.connect(g);
    } else o.connect(g);
    g.connect(this.comp);
    o.start(t0); o.stop(t0 + dur + 0.02);
  },

  noise(dur, vol, { delay = 0, attack = 0.004, type = 'bandpass', f0 = 1000, f1 = null, q = 1 } = {}) {
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(Math.max(40, f0), t0);
    if (f1 && f1 !== f0) flt.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(attack, dur * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(this.comp);
    src.start(t0, Math.random() * 0.8); src.stop(t0 + dur + 0.03);
  },

  /* ---------------- 夜晚氛圍（BGM 載入前墊底） ---------------- */
  startAmbience() {
    const ctx = this.ctx;
    const wind = ctx.createBufferSource();
    wind.buffer = this.noiseBuf; wind.loop = true;
    const wf = ctx.createBiquadFilter();
    wf.type = 'lowpass'; wf.frequency.value = 240; wf.Q.value = 0.9;
    const wg = ctx.createGain(); wg.gain.value = 0.032;
    wind.connect(wf); wf.connect(wg); wg.connect(this.comp);
    wind.start();
    this.amb = { wf, wg };
  },

  /** 每幀更新：BGM 狀態交叉淡入淡出、角色腳步聲 */
  tick(real, { phase, spotted, evac, moving, boost, vaulting, paused = false }) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const isEvac = phase === 'play' && (evac === 'active' || evac === 'pickup');
    const trMain = this.bgm.tracks.main, trEvac = this.bgm.tracks.evac;
    // BGM 音量：標題／潛行／暫停偏低，開始追逐拉高，30 秒撤離切到 Escape.mp3，結算淡低
    if (trMain || trEvac) {
      const wantEvac = isEvac && !!trEvac && !paused;
      const mainVol = paused ? 0.14 : wantEvac ? 0 : phase === 'over' ? 0.14 : phase === 'title' ? 0.24 : spotted ? 0.36 : 0.28;
      const evacVol = paused && isEvac ? 0.16 : wantEvac ? 0.42 : 0;
      if (trMain) trMain.gain.gain.setTargetAtTime(paused && isEvac ? 0 : mainVol, t, 0.35);
      if (trEvac) trEvac.gain.gain.setTargetAtTime(evacVol, t, 0.35);
      if (this.amb) this.amb.wg.gain.setTargetAtTime(0.008, t, 0.6);   // BGM 進來後把環境風壓到極低
    } else if (this.amb) {
      const tense = phase === 'play' && !paused ? (isEvac ? 1 : spotted ? 0.65 : 0.2) : 0.15;
      this.amb.wf.frequency.setTargetAtTime(220 + tense * 220, t, 0.4);
      this.amb.wg.gain.setTargetAtTime(0.032 + tense * 0.02, t, 0.4);
    }
    if (phase !== 'play' || paused) return;

    // 跑步腳步聲（翻越在空中不發聲）
    if (moving && !vaulting) {
      this.stepT -= real;
      if (this.stepT <= 0) {
        this.stepT = boost ? 0.21 : 0.29;
        const pitch = 190 + Math.random() * 75 + (boost ? 60 : 0);
        this.noise(0.045, boost ? 0.08 : 0.055, { type: 'bandpass', f0: pitch, q: 1.4 });
        this.tone('sine', 95 + Math.random() * 15, 55, 0.04, 0.05);
      }
    } else {
      this.stepT = Math.min(this.stepT, 0.08);
    }
  },

  /* ---------------- 遊戲事件音效 ---------------- */
  click() {
    if (!this.ready('click', 0.04)) return;
    this.tone('triangle', 520, 340, 0.045, 0.12);
  },

  deny() {
    if (!this.ready('deny', 0.12)) return;
    // 放不出道具：低調悶叩兩下，不靠文字也聽得出沒成功
    this.tone('triangle', 170, 120, 0.06, 0.15);
    this.tone('triangle', 145, 95, 0.075, 0.14, { delay: 0.055 });
  },

  vault(isPlayer) {
    if (!this.ready(isPlayer ? 'vp' : 'vz', isPlayer ? 0.12 : 0.18)) return;
    const v = isPlayer ? 0.16 : 0.08;
    this.noise(0.14, v, { type: 'bandpass', f0: 420, f1: 1250, q: 1.5 });
    if (isPlayer) this.tone('sine', 170, 290, 0.11, 0.09);
  },

  boost() {
    if (!this.ready('boost', 0.18)) return;
    // 落地加速：清爽的空氣破風聲＋上升和弦微光
    this.noise(0.24, 0.19, { type: 'bandpass', f0: 650, f1: 2200, q: 1.1 });
    this.tone('triangle', 330, 523.25, 0.16, 0.11);
    this.tone('sine', 493.88, 659.25, 0.18, 0.08, { delay: 0.04 });
  },

  place(type) {
    if (!this.ready('place', 0.06)) return;
    if (type === 'obstacle') {
      // 施工路障重重落地＋金屬聲
      this.tone('triangle', 140, 52, 0.15, 0.24);
      this.noise(0.1, 0.18, { type: 'lowpass', f0: 700 });
      this.tone('square', 420, 260, 0.07, 0.07, { delay: 0.02, filter: { type: 'bandpass', freq: 900 } });
    } else if (type === 'trap') {
      // 捕獸夾金屬喀嚓上膛
      this.noise(0.05, 0.14, { type: 'highpass', f0: 1800 });
      this.tone('square', 920, 480, 0.05, 0.1, { filter: { type: 'bandpass', freq: 1600, q: 2 } });
      this.tone('triangle', 680, 320, 0.06, 0.09, { delay: 0.045 });
    } else if (type === 'bait') {
      // 往前丟出呼嘯聲
      this.noise(0.16, 0.14, { type: 'bandpass', f0: 900, f1: 380, q: 1.6 });
      this.tone('sine', 340, 170, 0.14, 0.09);
    }
  },

  trap() {
    if (!this.ready('trap', 0.09)) return;
    // 捕獸夾狠狠夾住：清脆金屬咬合
    this.noise(0.07, 0.22, { type: 'highpass', f0: 2000 });
    this.tone('sawtooth', 760, 190, 0.09, 0.16, { filter: { type: 'bandpass', freq: 1400, q: 2.2 } });
    this.tone('triangle', 160, 65, 0.11, 0.16);
  },

  bait() {
    if (!this.ready('bait', 0.14)) return;
    // 殭屍咬誘餌：低沉悶咬聲
    this.noise(0.09, 0.12, { type: 'bandpass', f0: 360, f1: 180, q: 2 });
    this.tone('sawtooth', 120, 72, 0.12, 0.09, { filter: { type: 'lowpass', freq: 380 } });
  },

  pickup() {
    if (!this.ready('pickup', 0.06)) return;
    // 金色材料箱：俐落溫暖的雙音叮噹
    this.tone('triangle', 587.33, 620, 0.09, 0.14);
    this.tone('triangle', 880, 910, 0.14, 0.14, { delay: 0.055 });
  },

  part(n = 1) {
    if (!this.ready('part', 0.15)) return;
    // 通訊器零件：隨進度逐漸升高的無線電調頻共鳴和弦
    const base = 440 * Math.pow(1.06, Math.max(0, n - 1));
    [1, 1.25, 1.5, 2].forEach((m, i) => {
      this.tone('triangle', base * m, base * m * 1.01, 0.28, 0.13, { delay: i * 0.065 });
    });
    this.noise(0.18, 0.07, { type: 'bandpass', f0: 2600, q: 4 });
  },

  alert() {
    if (!this.ready('alert', 0.35)) return;
    // 殭屍發現你：短促低吼＋驚覺音
    this.tone('sawtooth', 145, 92, 0.22, 0.13, { filter: { type: 'lowpass', freq: 520 } });
    this.tone('triangle', 520, 390, 0.14, 0.08, { delay: 0.02 });
  },

  hurt() {
    if (!this.ready('hurt', 0.14)) return;
    // 玩家受傷：沉重撞擊＋短促撕裂噪音
    this.tone('sine', 135, 38, 0.22, 0.34);
    this.noise(0.16, 0.26, { type: 'lowpass', f0: 950, f1: 220 });
    this.tone('sawtooth', 190, 85, 0.15, 0.14, { filter: { type: 'lowpass', freq: 600 } });
  },

  hit() {
    if (!this.ready('hit', 0.08)) return;
    // 放路障撞暈殭屍
    this.tone('triangle', 190, 75, 0.12, 0.2);
    this.noise(0.08, 0.16, { type: 'bandpass', f0: 800 });
  },

  broke() {
    if (!this.ready('broke', 0.14)) return;
    // 拆除殭屍拆掉路障：碎裂聲
    this.noise(0.22, 0.2, { type: 'bandpass', f0: 700, f1: 240, q: 0.9 });
    this.tone('sawtooth', 130, 48, 0.2, 0.16, { filter: { type: 'lowpass', freq: 420 } });
  },

  evo() {
    if (!this.ready('evo', 0.5)) return;
    // 屍群進化：詭譎的「Shift」音高滑移和弦
    this.tone('sawtooth', 110, 146.8, 0.55, 0.12, { attack: 0.08, filter: { type: 'lowpass', freq: 480 } });
    this.tone('triangle', 220, 311.1, 0.5, 0.11, { delay: 0.06, attack: 0.06 });
    this.tone('sine', 440, 415.3, 0.45, 0.08, { delay: 0.16, attack: 0.04 });
    this.noise(0.35, 0.08, { type: 'bandpass', f0: 400, f1: 1200, q: 2.5 });
  },

  horde(warn) {
    if (!this.ready('horde', 0.4)) return;
    if (warn) {
      // 屍潮預警：遠處低沉號角
      this.tone('sawtooth', 98, 92.5, 0.65, 0.15, { attack: 0.12, filter: { type: 'lowpass', freq: 360 } });
      this.tone('sawtooth', 146.8, 138.6, 0.6, 0.1, { delay: 0.08, attack: 0.1, filter: { type: 'lowpass', freq: 440 } });
    } else {
      // 屍潮湧來：低頻轟鳴
      this.noise(0.45, 0.18, { type: 'lowpass', f0: 320, f1: 140 });
      this.tone('sawtooth', 82.4, 65.4, 0.5, 0.16, { attack: 0.06, filter: { type: 'lowpass', freq: 300 } });
    }
  },

  evac(kind) {
    if (!this.ready('evac', 0.3)) return;
    if (kind === 'start') {
      // 呼叫救援成功：無線電雜訊＋三聲訊號音
      this.noise(0.14, 0.12, { type: 'bandpass', f0: 2200, q: 2 });
      [523.25, 659.25, 783.99].forEach((f, i) => {
        this.tone('triangle', f, f, 0.18, 0.15, { delay: 0.1 + i * 0.12 });
      });
    } else {
      // 直升機降落：振奮和弦＋旋翼低頻脈動
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.tone('triangle', f, f, 0.35, 0.14, { delay: i * 0.08 });
      });
      for (let k = 0; k < 4; k++) {
        this.noise(0.09, 0.12, { delay: k * 0.11, type: 'lowpass', f0: 280 });
      }
    }
  },

  over(win) {
    if (!this.ready('over', 0.4)) return;
    if (this.playClip(this.sfx[win ? 'win' : 'lose'], 0.7)) return;
    if (win) {
      // 撤離成功：溫暖明亮的凱旋和弦（音效檔未載入時的備援）
      [392, 493.88, 587.33, 783.99].forEach((f, i) => {
        this.tone('triangle', f, f, 0.75, 0.14, { delay: i * 0.1, attack: 0.03 });
      });
    } else {
      // 被抓到了：沉重下降終止音（音效檔未載入時的備援）
      this.tone('sawtooth', 130.8, 55, 0.7, 0.22, { filter: { type: 'lowpass', freq: 360 } });
      this.tone('triangle', 155.6, 73.4, 0.75, 0.14, { delay: 0.08, filter: { type: 'lowpass', freq: 420 } });
      this.noise(0.35, 0.16, { type: 'lowpass', f0: 500, f1: 120 });
    }
  },
};
