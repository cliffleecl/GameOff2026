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
});
