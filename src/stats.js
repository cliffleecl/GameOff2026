/* 效能數據面板（開發用）：網址加 ?stats，或遊戲中按 P 切換。
 * 顯示幀率、每幀邏輯／繪製時間、draw call、三角形、GPU 上的幾何／貼圖數（持續上升＝有洩漏）、殭屍數、場景物件數。
 * 關閉時不做任何事；數據也可以從主控台讀 BS.Stats.snap（自動化量測用）。 */
import { Game } from './game.js';
import { View } from './view.js';

const WIN = 0.5;   // 每 0.5 秒更新一次顯示

export const Stats = {
  on: false, el: null, acc: null, snap: null, t: 0,

  init() {
    this.reset();
    if (new URLSearchParams(location.search).has('stats')) this.toggle(true);
    window.addEventListener('keydown', e => { if (e.code === 'KeyP' && !e.repeat) this.toggle(); });
  },
  reset() { this.acc = { n: 0, real: 0, worst: 0, logic: 0, draw: 0, calls: 0, tris: 0, maxCalls: 0 }; this.t = 0; },
  toggle(v = !this.on) {
    this.on = v;
    if (v && !this.el) {
      const d = document.createElement('div'); d.id = 'stats';
      d.style.cssText = 'position:fixed;left:6px;top:50%;transform:translateY(-50%);z-index:35;pointer-events:none;' +
        'font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#cfe8ff;background:rgba(5,10,20,.72);' +
        'padding:6px 8px;border-radius:6px;white-space:pre;min-width:150px';
      document.body.appendChild(d); this.el = d;
    }
    if (this.el) this.el.style.display = v ? 'block' : 'none';
    this.reset();
  },
  /** main.js 每幀呼叫：real＝這幀實際經過秒數；logic／draw＝邏輯更新、畫面同步＋render 花的毫秒 */
  frame(real, logic, draw) {
    if (!this.on) return;
    const a = this.acc, info = View.r.info.render;
    a.n++; a.real += real; a.worst = Math.max(a.worst, real); a.logic += logic; a.draw += draw;
    a.calls += info.calls; a.tris += info.triangles; a.maxCalls = Math.max(a.maxCalls, info.calls);
    if ((this.t += real) < WIN) return;
    let objs = 0; View.scene.traverse(() => objs++);
    let chase = 0; for (const z of Game.zombies) if (z.mode !== 'wander') chase++;
    const mem = View.r.info.memory, heap = performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0;
    const pool = View.poolStats ? View.poolStats() : null;
    this.snap = {
      fps: a.n / a.real, ms: a.real / a.n * 1000, worst: a.worst * 1000, logic: a.logic / a.n, draw: a.draw / a.n,
      calls: a.calls / a.n, maxCalls: a.maxCalls, tris: a.tris / a.n, geos: mem.geometries, texs: mem.textures,
      zombies: Game.zombies.length, chase, objs, heap, pool,
    };
    const s = this.snap, f = (v, d = 1) => v.toFixed(d);
    this.el.textContent =
      `FPS     ${f(s.fps, 0)}  (${f(s.ms)}ms, 最慢 ${f(s.worst)})\n` +
      `邏輯    ${f(s.logic, 2)} ms\n` +
      `繪製    ${f(s.draw, 2)} ms\n` +
      `draw    ${f(s.calls, 0)}  (最高 ${s.maxCalls})\n` +
      `三角形  ${(s.tris / 1000).toFixed(1)}k\n` +
      `幾何    ${s.geos}   貼圖 ${s.texs}\n` +
      `殭屍    ${s.zombies}  (追兵 ${s.chase})\n` +
      `物件    ${s.objs}` + (heap ? `\nJS 記憶 ${f(heap)} MB` : '') +
      (pool ? `\n池      ${pool}` : '');
    this.reset();
  },
};
