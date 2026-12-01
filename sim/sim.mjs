/* 模擬玩家：不開瀏覽器，直接跑遊戲邏輯。
 * 主要用途：
 *   1. 冒煙測試（tests/unit/sim.test.js）：確認改動不會造成卡死、NaN 或拋出例外
 *   2. 換陣驗證（--shift）：確認「單用一招」在實際跑完整局時，屍群會不會正確演化出對應反制型
 *
 *   npm run sim                    → 跑 30 局預設模擬
 *   npm run sim -- --runs 50       → 指定局數
 *   npm run sim -- --nobuild       → 不用道具的對照組
 *   npm run sim -- --only trap     → 單用一招（obstacle | trap | bait | vault）
 *   npm run sim -- --shift         → 一次驗證四種單一打法的實際換陣結果
 *   npm run sim -- --cfg tune.json → 套用參數面板「複製修改」的 JSON 再跑
 *
 * 注意：模擬玩家不會急轉、假動作或利用廢墟切視線，勝率與存活時間不能當成真人難度，
 * 難度平衡請以真人試玩為準。 */
import { pathToFileURL } from 'node:url';
import { CFG, C, R, idx, ix, iy, inB, RADIO, HELIPAD, TYPES, applyCfg } from '../src/config.js';
import { readFileSync } from 'node:fs';
import { Grid } from '../src/grid.js';
import { Memory } from '../src/memory.js';
import { Game, gameTimers } from '../src/game.js';
import { I18N, t as tr } from '../src/i18n.js';
I18N.lang = 'zh-Hant';   // 模擬輸出給設計者看，用繁中

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i < 0 ? def : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const RUNS = +opt('runs', 30), MAX_T = 900, DT = 0.033;
let NOBUILD = !!opt('nobuild', false);
const ONLY = opt('only', null);
const SHIFT_CHECK = !!opt('shift', false);
// --cfg 檔案.json：套用參數面板「複製修改」出來的 JSON，直接拿調過的數值跑模擬
const CFG_FILE = opt('cfg', null);
if (CFG_FILE) { applyCfg(JSON.parse(readFileSync(CFG_FILE, 'utf8'))); console.log('套用參數：', CFG_FILE); }

function freshAgg() {
  return { dmg: {}, spawned: {}, evolutions: 0, stuck: 0, vaults: 0, snared: 0, baited: 0, dodged: 0, shares: [] };
}
export const agg = freshAgg();
const hurt0 = Game.hurtPlayer.bind(Game);
Game.hurtPlayer = function (z) { if (this.player.iframe <= 0) agg.dmg[z.type] = (agg.dmg[z.type] || 0) + z.def.dmg; hurt0(z); };
const spawn0 = Game.spawnZombie.bind(Game);
Game.spawnZombie = function (...a) { const z = spawn0(...a); if (z) agg.spawned[z.type] = (agg.spawned[z.type] || 0) + 1; return z; };
const period0 = Game.newPeriod.bind(Game);
Game.newPeriod = function () { const p = this.period; if (p) for (const k of ['stuck', 'vaults', 'snared', 'baited', 'dodged']) agg[k] += p[k]; period0(); };

const minZ = (x, y) => { let s = 99; for (const z of Game.zombies) if (z.mode !== 'wander') s = Math.min(s, Math.hypot(z.x - x, z.y - y)); return s; };

/** 尋找附近可翻越、且對面較安全的矮牆落點（給 only: 'vault' 驗證翻越進化用） */
function findVaultPoint(P, near) {
  const px = Math.floor(P.x), py = Math.floor(P.y);
  let best = null, bs = -1e9;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const wx = px + dx, wy = py + dy;
    if (!inB(wx, wy) || !Grid.low[idx(wx, wy)]) continue;
    const ox = wx + Math.sign(wx - px), oy = wy + Math.sign(wy - py);
    if (!inB(ox, oy) || Grid.solid(ox, oy, true)) continue;
    const zLand = minZ(ox + 0.5, oy + 0.5);
    if (zLand < Math.max(1.5, near - 0.5)) continue;
    const s = zLand * 2 - Math.hypot(wx + 0.5 - P.x, wy + 0.5 - P.y);
    if (s > bs) { bs = s; best = [ox + 0.5, oy + 0.5]; }
  }
  return best;
}

/** 跑一局。測試（tests/unit/sim.test.js）也會直接呼叫這個函式。 */
export function run({ nobuild = NOBUILD, only = ONLY } = {}) {
  NOBUILD = nobuild;
  gameTimers.length = 0; Game.reset(); Game.begin();
  let t = 0, think = 0, lastDrop = -9;
  const ev = { stuck: 0, vaults: 0, snared: 0, baited: 0, placed: 0 };
  const recordPeriod = () => { const p = Game.period; if (p) for (const k in ev) ev[k] += p[k] || 0; };
  const origNewPeriod = Game.newPeriod;
  Game.newPeriod = function () { recordPeriod(); origNewPeriod.call(this); };

  try {
    while (Game.phase === 'play' && t < MAX_T) {
      Game.update(DT); t += DT; think -= DT;
      if (think > 0) continue;
      think = 0.4;
      const P = Game.player, near = minZ(P.x, P.y);
      let target = null;
      if (Game.evac === 'ready') target = [RADIO.x + 0.5, RADIO.y + 0.5];
      else if (Game.evac === 'pickup') target = [HELIPAD.x, HELIPAD.y];
      else if (Game.part) target = [Game.part.x, Game.part.y];
      else { let bd = 1e9; for (const s of Game.scraps) { const d = Math.hypot(s.x - P.x, s.y - P.y) + (minZ(s.x, s.y) < 3 ? 15 : 0); if (d < bd) { bd = d; target = [s.x, s.y]; } } }

      // 誘餌流：只要周圍有會吃誘餌的非盲衝追兵，就主動朝前方丟肉
      if (!NOBUILD && only === 'bait' && t - lastDrop > 2.2 && Game.materials >= CFG.ITEM_COST) {
        const hasTarget = Game.zombies.some(z => z.mode !== 'wander' && z.type !== 'rusher' && Math.hypot(z.x - P.x, z.y - P.y) < CFG.BUILD.bait.lure);
        if (hasTarget && Game.drop('bait')) lastDrop = t;
      }

      if (near < 4) {                       // 被追：在周圍取樣，挑離殭屍遠、又不要離目標太遠的點
        let best = only === 'vault' ? findVaultPoint(P, near) : null;
        if (!best) {
          let bs = -1e9;
          for (let k = 0; k < 20; k++) {
            const a = Math.random() * 6.283, r = 2 + Math.random() * 4, x = P.x + Math.cos(a) * r, y = P.y + Math.sin(a) * r;
            if (Grid.solid(Math.floor(x), Math.floor(y), true)) continue;
            // 驗證單一道具流（陷阱／誘餌）時避免順便翻矮牆，以免混入跑酷進化
            if ((only === 'trap' || only === 'bait') && Grid.isVaultable(idx(Math.floor(x), Math.floor(y)))) continue;
            let s = Math.min(minZ(x, y), 6) * 2; if (target) s -= Math.hypot(target[0] - x, target[1] - y) * 0.3;
            if (s > bs) { bs = s; best = [x, y]; }
          }
        }
        if (best) Game.moveTo(best[0], best[1]);
        if (!NOBUILD && only !== 'vault' && only !== 'bait' && t - lastDrop > 1.5 && near < 3.5) {
          let nz = null, nd = 9;
          for (const z of Game.zombies) { const d = Math.hypot(z.x - P.x, z.y - P.y); if (d < nd) { nd = d; nz = z; } }
          if (nz) {
            const back = Math.atan2(nz.y - P.y, nz.x - P.x), fb = P.face + Math.PI;
            const da = Math.abs(Math.atan2(Math.sin(back - fb), Math.cos(back - fb)));
            if (da < 0.8 && Game.materials >= CFG.ITEM_COST) {
              const item = only === 'obstacle' ? 'obstacle' : only === 'trap' ? 'trap' : (nz.type === 'runner' ? 'trap' : 'obstacle');
              if (Game.drop(item)) lastDrop = t;
            }
          }
        }
      } else if (target) Game.moveTo(target[0], target[1]);
    }
    recordPeriod();
  } finally {
    Game.newPeriod = origNewPeriod;
  }
  const share = Memory.share();
  agg.evolutions += Memory.updates; agg.shares.push(Game.compositionLine());
  return { win: Game.win, t: Math.round(t), parts: Game.parts, evolutions: Memory.updates, share, events: ev, timeout: t >= MAX_T };
}

/** 驗證四種「單用一招」在實際跑完整局時，是否正確換陣成對應反制型 */
function runShiftCheck(runsPerStyle = 15) {
  const cases = [
    { only: 'obstacle', label: '單用障礙', expect: 'breaker', evKey: 'stuck' },
    { only: 'vault',    label: '單用翻越', expect: 'runner',  evKey: 'vaults' },
    { only: 'trap',     label: '單用陷阱', expect: 'tracker', evKey: 'snared' },
    { only: 'bait',     label: '單用誘餌', expect: 'rusher',  evKey: 'baited' },
  ];
  console.log(`=== 單一打法換陣驗證（各 ${runsPerStyle} 局）===`);
  for (const c of cases) {
    Object.assign(agg, freshAgg());
    const res = [];
    for (let i = 0; i < runsPerStyle; i++) res.push(run({ nobuild: c.only === 'vault', only: c.only }));
    const avgShare = {};
    for (const ty of TYPES) avgShare[ty] = res.reduce((a, r) => a + r.share[ty], 0) / res.length;
    const avgEvo = res.reduce((a, r) => a + r.evolutions, 0) / res.length;
    const avgEv = res.reduce((a, r) => a + r.events[c.evKey], 0) / res.length;
    const avgT = res.reduce((a, r) => a + r.t, 0) / res.length;
    const top = TYPES.slice().sort((a, b) => avgShare[b] - avgShare[a])[0];
    const ok = top === c.expect ? '✓' : '✗';
    const dist = TYPES.map(ty => `${tr('z.' + ty)} ${(avgShare[ty] * 100).toFixed(0)}%`).join('  ');
    console.log(`${ok} ${c.label}（預期 ${tr('z.' + c.expect)}↑｜最高：${tr('z.' + top)}）｜存活 ${avgT.toFixed(0)}s｜進化 ${avgEvo.toFixed(1)} 次｜觸發 ${avgEv.toFixed(1)} 次｜${dist}`);
  }
}

// 直接用 node 執行才跑統計；被測試 import 時只提供 run()
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

function main() {
  if (SHIFT_CHECK) { runShiftCheck(opt('runs', null) ? RUNS : 15); return; }
  const res = []; for (let i = 0; i < RUNS; i++) res.push(run());
  const avg = f => (res.reduce((a, r) => a + f(r), 0) / res.length);
  const tag = NOBUILD ? '[不用道具] ' : ONLY ? `[單用:${ONLY}] ` : '[預設冒煙] ';
  console.log(`${tag}勝率 ${res.filter(r => r.win).length}/${res.length}　平均 ${avg(r => r.t).toFixed(0)} 秒　平均零件 ${avg(r => r.parts).toFixed(1)}/${CFG.PARTS.goal}　平均進化 ${(agg.evolutions / RUNS).toFixed(1)} 次`);
  if (res.some(r => r.timeout)) console.log(`⚠ 有 ${res.filter(r => r.timeout).length} 局超過 ${MAX_T} 秒沒結束（可能卡死，要查）`);
  console.log('各類型生成數：', TYPES.map(t => `${tr('z.' + t)} ${agg.spawned[t] || 0}`).join('　'));
  console.log('各類型造成傷害：', TYPES.map(t => `${tr('z.' + t)} ${agg.dmg[t] || 0}`).join('　'));
  console.log(`學習事件（總計）：障礙擋住 ${agg.stuck}　翻越甩掉 ${agg.vaults}　陷阱夾到 ${agg.snared}　閃過陷阱 ${agg.dodged}　誘餌騙到 ${agg.baited}`);
  console.log('最後族群（前 3 局）：', agg.shares.slice(0, 3).join('  ||  '));
}
