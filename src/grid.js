/* 格子地圖：廢墟（rock）、矮牆（low）、玩家放的設施（cells）。不碰 DOM。 */
import { CFG, C, R, N, idx, ix, iy, inB, clamp, rnd, cellOf, DIR4, DIR8, RADIO, TYPES } from './config.js';

/* ============================== Grid ============================== */
export const Grid = {
  cells: new Array(N).fill(null), rock: new Uint8Array(N),
  low: new Uint8Array(N),           // 場景裡的矮牆：你和跑酷殭屍跨得過，拆除型也能砸爆
  lowHp: new Float32Array(N),
  lowPair: new Int32Array(N).fill(-1),   // 2×1 廢棄轎車的配對格索引（-1 代表單格矮牆）
  reset() { this.cells.fill(null); },
  isObstacle(i) { const c = this.cells[i]; return !!c && c.type === 'obstacle'; },
  /** vault = 這個實體能不能跨越障礙（玩家、跑酷殭屍） */
  /** 可以翻越的格子：你放的障礙＋場景矮牆 */
  isVaultable(i) { return this.low[i] === 1 || this.isObstacle(i); },
  blocks(i, vault) { return this.rock[i] === 1 || (!vault && this.isVaultable(i)); },
  solid(x, y, vault) { return !inB(x, y) || this.blocks(idx(x, y), vault); },
  free(i) { return !this.rock[i] && !this.low[i] && !this.cells[i]; },
  place(i, type) { const d = CFG.BUILD[type]; this.cells[i] = { type, hp: d.hp || 0, uses: d.uses || 0, life: d.life || 0 }; },
  remove(i) { this.cells[i] = null; },
  breakLow(i) {
    this.low[i] = 0; this.lowHp[i] = 0;
    const p = this.lowPair[i];
    if (p >= 0) { this.lowPair[i] = -1; this.lowPair[p] = -1; this.low[p] = 0; this.lowHp[p] = 0; return p; }
    return -1;
  },
  count(type) { let n = 0; for (const c of this.cells) if (c && (!type || c.type === type)) n++; return n; },
  generate() {
    const M = CFG.MAP, rock = this.rock, low = this.low; rock.fill(0); low.fill(0); this.lowHp.fill(0); this.lowPair.fill(-1);
    const nearRadio = (x, y) => Math.hypot(x + 0.5 - RADIO.x, y + 0.5 - RADIO.y) < M.clearRadius;
    for (let k = 0; k < M.blobs; k++) {
      let x = Math.random() * C | 0, y = Math.random() * R | 0;
      const len = rnd(M.blobLen[0], M.blobLen[1]) | 0;
      for (let j = 0; j < len; j++) {
        if (!nearRadio(x, y)) rock[idx(x, y)] = 1;
        const [dx, dy] = DIR4[Math.random() * 4 | 0]; x = clamp(x + dx, 0, C - 1); y = clamp(y + dy, 0, R - 1);
      }
    }
    for (let k = 0; k < M.segments; k++) {
      const hor = Math.random() < 0.5, len = rnd(M.segLen[0], M.segLen[1]) | 0;
      let x = Math.random() * C | 0, y = Math.random() * R | 0;
      const isLow = Math.random() < M.lowShare;     // 大部分斷牆是矮牆，翻得過去
      for (let j = 0; j < len; j++) { if (inB(x, y) && !nearRadio(x, y) && !rock[idx(x, y)] && Math.random() > 0.12) (isLow ? low : rock)[idx(x, y)] = 1; hor ? x++ : y++; }
    }
    const seen = new Uint8Array(N), q = [cellOf(RADIO.x, RADIO.y)]; seen[q[0]] = 1;
    while (q.length) { const c = q.pop(); for (const [dx, dy] of DIR4) { const x = ix(c) + dx, y = iy(c) + dy; if (!inB(x, y)) continue; const n = idx(x, y); if (!seen[n] && !rock[n] && !low[n]) { seen[n] = 1; q.push(n); } } }
    for (let i = 0; i < N; i++) {
      if (!seen[i] && !low[i]) rock[i] = 1;   // 不翻牆到不了的空地封起來，確保殭屍都追得到你
      if (low[i]) this.lowHp[i] = CFG.BUILD.obstacle.hp;
    }
    // 打通單格寬度的死路（把三面被廢墟／邊界包住的格子打開一個出口），變成可逃生的通道
    for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < N; i++) {
        if (rock[i] || low[i]) continue;
        const x = ix(i), y = iy(i);
        let deg = 0, pick = -1, bestScore = -1;
        for (const [dx, dy] of DIR4) {
          const nx = x + dx, ny = y + dy;
          if (!inB(nx, ny)) continue;
          const ni = idx(nx, ny);
          if (!rock[ni]) { deg++; continue; }
          let openAdj = 0;
          for (const [ax, ay] of DIR4) if (inB(nx + ax, ny + ay) && !rock[idx(nx + ax, ny + ay)]) openAdj++;
          if (openAdj > bestScore) { bestScore = openAdj; pick = ni; }
        }
        if (deg <= 1 && pick >= 0) { rock[pick] = 0; changed = true; }
      }
    }
  },
};
