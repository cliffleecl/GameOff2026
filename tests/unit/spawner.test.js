/* 殭屍總數硬上限與遠處回收優先權。 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { CFG, idx, resetCfg } from '../../src/config.js';
import { Grid } from '../../src/grid.js';
import { Game, gameTimers } from '../../src/game.js';
import { seedRandom, restoreRandom } from '../helpers/seed.js';

function setup() {
  seedRandom(42); gameTimers.length = 0;
  Game.reset(); Game.begin();
  Grid.rock.fill(0); Grid.low.fill(0); Grid.reset();
  Game.zombies = [];
  Object.assign(Game.player, { x: 20.5, y: 15.5 });
}
beforeEach(setup);
afterEach(() => { restoreRandom(); resetCfg(); });

describe('殭屍總數上限（totalCap）', () => {
  it('連續生成超過 totalCap 時，場上數量不會超過上限', () => {
    const cap = CFG.SPAWN.totalCap;
    for (let k = 0; k < cap + 25; k++) Game.spawnZombie('rusher', undefined, idx(1, 1));
    expect(Game.zombies.length).toBe(cap);
  });

  it('達上限時優先回收最遠的遊蕩殭屍，而不是身邊的追兵', () => {
    CFG.SPAWN.totalCap = 3;
    const nearChaser = Game.spawnZombie('rusher', undefined, idx(22, 15));
    const farChaser = Game.spawnZombie('tracker', undefined, idx(1, 1));
    const farWander = Game.spawnZombie('breaker', undefined, idx(2, 2));
    Game.makeWanderer(farWander);

    const fresh = Game.spawnZombie('runner', undefined, idx(10, 10));
    expect(Game.zombies.length).toBe(3);
    expect(Game.zombies).toContain(nearChaser);
    expect(Game.zombies).toContain(farChaser);
    expect(Game.zombies).toContain(fresh);
    expect(Game.zombies).not.toContain(farWander);
    expect(farWander.dead).toBe(true);
  });

  it('開場材料為 ITEM_COST 整數倍，不會有半格', () => {
    expect(CFG.START_MATERIALS % CFG.ITEM_COST).toBe(0);
    expect(CFG.MAX_MATERIALS % CFG.ITEM_COST).toBe(0);
  });

  it('進化時只把畫面外（>12 格）的遊蕩殭屍換成新演化類型', () => {
    const nearW = Game.spawnZombie('rusher', undefined, idx(24, 15));
    const farW = Game.spawnZombie('rusher', undefined, idx(1, 1));
    Game.makeWanderer(nearW); Game.makeWanderer(farW);
    Game.shiftWanderers(['breaker']);
    expect(nearW.type).toBe('rusher');
    expect(farW.type).toBe('breaker');
    expect(farW.def).toBe(CFG.ZOMBIE.breaker);
  });

  it('最後 30 秒啟動撤離時，所有遊蕩殭屍都會開始朝玩家衝', () => {
    const w1 = Game.spawnZombie('rusher', undefined, idx(1, 1));
    const w2 = Game.spawnZombie('tracker', undefined, idx(35, 25));
    Game.makeWanderer(w1); Game.makeWanderer(w2);
    Game.evac = 'ready';
    Object.assign(Game.player, { x: 20, y: 15 });
    Game.updateEvac(0.016);
    expect(Game.evac).toBe('active');
    expect(w1.mode).toBe('chase');
    expect(w2.mode).toBe('predict');
  });
});
