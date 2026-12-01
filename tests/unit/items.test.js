/* 放道具：障礙放前方一道 3 格、陷阱放腳下、誘餌往前丟（DESIGN.md 第 4 節）。 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CFG, N, idx, ix, iy, cellOf } from '../../src/config.js';
import { FX } from '../../src/fx.js';
import { Grid } from '../../src/grid.js';
import { Game, gameTimers } from '../../src/game.js';
import { seedRandom, restoreRandom } from '../helpers/seed.js';

/** 開一局，清空地形與殭屍，玩家站在 (10.5, 10.5) 面向右 */
function setup() {
  seedRandom(11); gameTimers.length = 0;
  Game.reset(); Game.begin();
  Grid.rock.fill(0); Grid.low.fill(0); Grid.reset();
  Game.zombies = []; Game.scraps = []; Game.part = null;
  Object.assign(Game.player, { x: 10.5, y: 10.5, face: 0 });
}
const cellsOf = type => Grid.cells.map((c, i) => c && c.type === type ? i : -1).filter(i => i >= 0);

beforeEach(setup);
afterEach(restoreRandom);

describe('障礙', () => {
  it('放在正前方，一道 3 格寬，扣 8 材料', () => {
    const m = Game.materials;
    expect(Game.drop('obstacle')).toBe(true);
    const cs = cellsOf('obstacle');
    expect(cs.length).toBe(3);
    expect(cs.every(i => ix(i) === 11)).toBe(true);                 // 前方一格的那一排
    expect(cs.map(iy).sort((a, b) => a - b)).toEqual([9, 10, 11]);
    expect(Game.materials).toBe(m - CFG.ITEM_COST);
    expect(Game.period.placed).toBe(1);
  });

  it('放下時跟殭屍重疊 → 撞暈他', () => {
    const z = Game.spawnZombie('rusher', undefined, idx(11, 10));
    Game.drop('obstacle');
    expect(z.stun).toBeGreaterThan(0);
  });

  it('前方被擋住就往旁邊偏，不會放在玩家腳下', () => {
    Grid.rock[idx(11, 10)] = 1; Grid.rock[idx(12, 10)] = 1;
    expect(Game.drop('obstacle')).toBe(true);
    expect(Grid.cells[cellOf(10.5, 10.5)]).toBeNull();
  });
});

describe('陷阱', () => {
  it('放在腳下', () => {
    expect(Game.drop('trap')).toBe(true);
    expect(Grid.cells[cellOf(10.5, 10.5)]?.type).toBe('trap');
  });
  it('腳下已經有陷阱 → 改放後方', () => {
    Game.drop('trap'); Game.drop('trap');
    const cs = cellsOf('trap');
    expect(cs.length).toBe(2);
    expect(cs).toContain(idx(9, 10));
  });
});

describe('誘餌', () => {
  it('往前丟約 5 格', () => {
    expect(Game.drop('bait')).toBe(true);
    const [b] = cellsOf('bait');
    expect(ix(b)).toBe(15); expect(iy(b)).toBe(10);
  });
  it('廢墟擋住就丟近一點', () => {
    Grid.rock[idx(13, 10)] = 1;
    Game.drop('bait');
    const [b] = cellsOf('bait');
    expect(ix(b)).toBeLessThan(13);
  });
  it('盲衝型一律無視誘餌（含直接踩過），其餘三種 100% 上鉤', () => {
    Game.drop('bait');
    const [b] = cellsOf('bait');
    const r = Game.spawnZombie('rusher', undefined, idx(14, 10));
    Game.checkBait(r);
    expect(r.baitT).toBe(-1);
    r.x = ix(b) + 0.5; r.y = iy(b) + 0.5;
    Game.trackCell(r);
    expect(r.stun).toBe(0);
    for (const ty of ['tracker', 'breaker', 'runner']) {
      const z = Game.spawnZombie(ty, undefined, idx(14, 10));
      Game.checkBait(z);
      expect(z.baitT, ty).toBe(b);
    }
  });
});

describe('限制', () => {
  it('材料不夠就放不了，也不扣錢', () => {
    Game.materials = 5;
    expect(Game.drop('obstacle')).toBe(false);
    expect(Game.materials).toBe(5);
    expect(Grid.count()).toBe(0);
  });
  it('還沒開始（標題畫面）不能放', () => {
    Game.phase = 'title';
    expect(Game.drop('trap')).toBe(false);
  });
});

describe('統一價格、材料上限、路障方向、統計', () => {
  it('三種道具價格都一樣', () => {
    for (const ty of ['obstacle', 'trap', 'bait']) expect(Game.costOf(ty)).toBe(CFG.ITEM_COST);
  });
  it('撿材料不會超過上限', () => {
    Game.materials = CFG.MAX_MATERIALS - 2;
    Game.scraps = [{ id: 1, x: Game.player.x, y: Game.player.y, value: 15 }];
    Game.updatePickups(0.016);
    expect(Game.materials).toBe(CFG.MAX_MATERIALS);
    expect(Game.stats.scraps).toBe(1);
  });
  it('路障記錄放置方向（面向下方 → 朝下）', () => {
    Game.player.face = Math.PI / 2;
    Game.drop('obstacle');
    const cs = cellsOf('obstacle');
    expect(cs.length).toBe(3);
    for (const c of cs) expect(Grid.cells[c].face).toBeCloseTo(Math.PI / 2);
  });
  it('成功放置才算「使用道具」；失敗時觸發 FX.deny', () => {
    const denied = [];
    const orig = FX.deny;
    FX.deny = ty => denied.push(ty);
    try {
      Game.drop('trap'); Game.materials = 0; Game.drop('trap');
      expect(Game.stats.items).toBe(1);
      expect(denied).toEqual(['trap']);
    } finally { FX.deny = orig; }
  });
});

describe('撤離接送區', () => {
  it('直升機降落後，要進直升機範圍才算撤離（基地台不算）', () => {
    Game.evac = 'pickup';
    Game.player.x = 20; Game.player.y = 15; // RADIO
    Game.updateEvac(0.016);
    expect(Game.phase).toBe('play');
    Game.player.x = 22.5; Game.player.y = 15; // HELIPAD
    Game.updateEvac(0.016);
    expect(Game.phase).toBe('over');
    expect(Game.win).toBe(true);
  });
});

describe('道具壽命與進化前盲衝限定', () => {
  it('誘餌 8 秒後會自動過期消失，期間被吸引的殭屍會繞著誘餌轉', () => {
    Game.drop('bait');
    const [b] = cellsOf('bait');
    expect(Grid.cells[b].life).toBe(CFG.BUILD.bait.life);
    const z = Game.spawnZombie('tracker', undefined, idx(15, 10));
    Game.checkBait(z);
    expect(z.baitT).toBe(b);
    for (let k = 0; k < 20; k++) Game.update(0.1);   // 約 2 秒：誘餌還在，殭屍維持被吸引
    expect(Grid.cells[b]?.type).toBe('bait');
    expect(z.baitT).toBe(b);
    for (let k = 0; k < 70; k++) Game.update(0.1);   // 超過 8 秒：誘餌消失，殭屍恢復追擊
    expect(Grid.cells[b]).toBeNull();
    expect(z.baitT).toBe(-1);
  });

  it('陷阱觸發 uses 次（8 次）後會損毀消失', () => {
    Game.drop('trap');
    const [tCell] = cellsOf('trap');
    const z = Game.spawnZombie('runner', undefined, idx(11, 10));
    for (let k = 0; k < CFG.BUILD.trap.uses; k++) {
      z.cell = -1; z.x = ix(tCell) + 0.5; z.y = iy(tCell) + 0.5;
      Game.trackCell(z);
    }
    expect(Grid.cells[tCell]).toBeNull();
  });

  it('呼叫救援時會把玩家材料補滿', () => {
    Game.evac = 'ready';
    Game.materials = 0;
    Game.player.x = 20; Game.player.y = 15; // RADIO
    Game.updateEvac(0.016);
    expect(Game.evac).toBe('active');
    expect(Game.materials).toBe(CFG.MAX_MATERIALS);
  });

  it('進化前（含開場遊蕩殭屍）只會出現盲衝型', () => {
    Game.reset();
    expect(Game.zombies.length).toBeGreaterThan(0);
    expect(Game.zombies.every(z => z.type === 'rusher')).toBe(true);
    Game.time = 120;
    for (let k = 0; k < 20; k++) expect(Game.rollType()).toBe('rusher');
  });
});
