/* 整局冒煙測試：用 sim/ 的模擬玩家跑完整局，確認不會卡死、不會丟例外。
 * 這不是平衡測試（平衡看 `npm run sim` 的前後比較），只是保證「每一局都會結束」。 */
import { describe, it, expect, afterEach } from 'vitest';
import { run } from '../../sim/sim.mjs';
import { Game } from '../../src/game.js';
import { seedRandom, restoreRandom } from '../helpers/seed.js';

afterEach(restoreRandom);

describe('模擬玩家整局', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    for (const nobuild of [false, true]) {
      it(`種子 ${seed}${nobuild ? '（不用道具）' : ''}：900 秒內結束`, () => {
        seedRandom(seed);
        const r = run({ nobuild });
        expect(r.timeout).toBe(false);
        expect(Game.phase).toBe('over');
        for (const z of Game.zombies) { expect(Number.isFinite(z.x) && Number.isFinite(z.y)).toBe(true); }
      });
    }
  }
});

describe('單一打法換陣驗證（整局實際邏輯）', () => {
  const avgRun = (only, seeds, nobuild = false) => {
    const runs = seeds.map(seed => { seedRandom(seed); return run({ nobuild, only }); });
    const avg = f => runs.reduce((a, r) => a + f(r), 0) / runs.length;
    return {
      rusher: avg(r => r.share.rusher),
      tracker: avg(r => r.share.tracker),
      breaker: avg(r => r.share.breaker),
      runner: avg(r => r.share.runner),
      stuck: avg(r => r.events.stuck),
      vaults: avg(r => r.events.vaults),
      snared: avg(r => r.events.snared),
      baited: avg(r => r.events.baited),
      evolutions: avg(r => r.evolutions),
    };
  };

  it('單用障礙 → 拆除型明顯上升（因同時翻越自己放的路障，拆除與跑酷會一起長）', () => {
    const r = avgRun('obstacle', [11, 12, 13, 14, 15]);
    expect(r.evolutions).toBeGreaterThanOrEqual(2);
    expect(r.stuck).toBeGreaterThan(3);
    expect(r.breaker).toBeGreaterThan(0.35);
    expect(r.breaker).toBeGreaterThan(r.rusher);
    expect(r.breaker).toBeGreaterThan(r.tracker);
  });

  it('單用翻越 → 跑酷型成為最高比例', () => {
    const r = avgRun('vault', [11, 12, 13, 14, 15], true);
    expect(r.vaults).toBeGreaterThan(3);
    expect(r.runner).toBeGreaterThan(r.rusher);
    expect(r.runner).toBeGreaterThan(r.tracker);
    expect(r.runner).toBeGreaterThan(r.breaker);
  });

  it('單用陷阱 → 追蹤型成為最高比例', () => {
    const r = avgRun('trap', [11, 12, 13, 14, 15]);
    expect(r.evolutions).toBeGreaterThanOrEqual(2);
    expect(r.snared).toBeGreaterThan(5);
    expect(r.tracker).toBeGreaterThan(r.rusher);
    expect(r.tracker).toBeGreaterThan(r.breaker);
    expect(r.tracker).toBeGreaterThan(r.runner);
  });

  it('單用誘餌 → 誘餌有實際生效且盲衝型維持最高比例', () => {
    const r = avgRun('bait', [11, 12, 13, 14, 15]);
    expect(r.evolutions).toBeGreaterThanOrEqual(1);
    expect(r.baited).toBeGreaterThan(2);
    expect(r.rusher).toBeGreaterThan(r.tracker);
    expect(r.rusher).toBeGreaterThan(r.breaker);
    expect(r.rusher).toBeGreaterThan(r.runner);
  });
});

describe('id 不重複（曾經因為註解吃掉欄位而全部共用同一個 id）', () => {
  it('同一局內每隻殭屍 id 都不同', () => {
    seedRandom(9);
    Game.reset(); Game.begin();
    for (let k = 0; k < 20; k++) Game.spawnZombie('rusher');
    const ids = Game.zombies.map(z => z.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
