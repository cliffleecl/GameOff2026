/* 族群進化：玩家做的事 → 哪一型變多，要直接對應（DESIGN.md 6.2）。 */
import { describe, it, expect, beforeEach } from 'vitest';
import { CFG } from '../../src/config.js';
import { Memory, knowsTrap } from '../../src/memory.js';
import { Game } from '../../src/game.js';

const E = CFG.MEMORY.evo;
const period = over => { Game.newPeriod(); return Object.assign(Game.period, over); };

beforeEach(() => Memory.reset());

describe('族群進化對應（動態換陣）', () => {
  it('障礙擋住殭屍 → 拆除型變多，沒用到的類型衰減', () => {
    const before = Memory.weights.breaker;
    const rusherBefore = Memory.weights.rusher;
    Memory.evolve(period({ stuck: 10 }));
    expect(Memory.weights.breaker).toBeGreaterThan(before);
    expect(Memory.weights.rusher).toBeCloseTo(rusherBefore * E.decay);
    expect(Memory.weights.vaulter).toBe(0);
  });

  it('翻越甩掉 → 跑酷型變多', () => {
    Memory.evolve(period({ vaults: 10 }));
    expect(Memory.weights.vaulter).toBeGreaterThan(E.start.vaulter);
    expect(Memory.weights.breaker).toBeLessThan(E.start.breaker);
  });

  it('陷阱、躲廢墟 → 繞路型變多；誘餌 → 盲衝型變多', () => {
    for (const k of ['snared', 'losEsc']) {
      Memory.reset();
      Memory.evolve(period({ [k]: 10 }));
      expect(Memory.weights.pathfinder, k).toBeGreaterThan(E.start.pathfinder);
    }
    Memory.reset();
    Memory.evolve(period({ baited: 10 }));
    expect(Memory.weights.rusher).toBeGreaterThan(E.start.rusher);
    expect(Memory.weights.pathfinder).toBeLessThan(E.start.pathfinder);
  });

  it('不保底盲衝：持續只用非誘餌招式，盲衝權重可衰減到 0', () => {
    for (let k = 0; k < 20; k++) Memory.evolve(period({ stuck: 3 }));
    expect(Memory.weights.rusher).toBe(0);
    expect(Memory.weights.breaker).toBeGreaterThan(0);
  });

  it('換打法後舊的反制類型會衰減退場', () => {
    for (let k = 0; k < 3; k++) Memory.evolve(period({ stuck: 8 }));
    const breakerPeak = Memory.weights.breaker;
    const rusherLow = Memory.weights.rusher;
    for (let k = 0; k < 2; k++) Memory.evolve(period({ baited: 6 }));
    expect(Memory.weights.breaker).toBeCloseTo(breakerPeak * E.decay * E.decay);
    expect(Memory.weights.rusher).toBeGreaterThan(rusherLow);
    expect(Game.evolvedTypes()).toContain('rusher');
  });

  it('整段沒觸發任何招式 → 舊陣型衰減、改演化繞路與跑酷反制純繞圈拉扯', () => {
    Memory.weights = { rusher: 1, pathfinder: 0.2, breaker: 1, vaulter: 0.2 };
    Memory.evolve(period({}));
    expect(Memory.weights.rusher).toBeCloseTo(E.decay);
    expect(Memory.weights.breaker).toBeCloseTo(E.decay);
    expect(Memory.weights.pathfinder).toBeCloseTo(0.2 * E.decay + E.kiteToPath);
    expect(Memory.weights.vaulter).toBeCloseTo(0.2 * E.decay + E.kiteToVaulter);
  });

  it('各型權重有上限', () => {
    for (let k = 0; k < 100; k++) Memory.evolve(period({ baited: 50, stuck: 50, vaults: 50, snared: 50 }));
    expect(Memory.weights.rusher).toBe(E.max.rusher);
    expect(Memory.weights.breaker).toBe(E.max.breaker);
    expect(Memory.weights.vaulter).toBe(E.max.vaulter);
    expect(Memory.weights.pathfinder).toBe(E.max.pathfinder);
  });
});

describe('陷阱與誘餌特性', () => {
  it('只有繞路型會認得並繞開陷阱，其他類型不會全體學會', () => {
    Game.reset();
    for (let k = 0; k < 10; k++) Memory.commit(period({ snared: 5 }), 0);
    expect(knowsTrap({ type: 'pathfinder', trapRoll: 0.99 })).toBe(true);
    expect(knowsTrap({ type: 'vaulter', trapRoll: 0 })).toBe(false);
    expect(knowsTrap({ type: 'breaker', trapRoll: 0 })).toBe(false);
    expect(knowsTrap({ type: 'rusher', trapRoll: 0 })).toBe(false);
  });
});
