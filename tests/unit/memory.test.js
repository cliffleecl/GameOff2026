/* 族群進化：玩家做的事 → 哪一型變多，要直接對應（DESIGN.md 6.2）。 */
import { describe, it, expect, beforeEach } from 'vitest';
import { CFG } from '../../src/config.js';
import { Memory, knowsTrap } from '../../src/memory.js';
import { Game } from '../../src/game.js';

const E = CFG.MEMORY.evo;
const period = over => { Game.newPeriod(); return Object.assign(Game.period, over); };

beforeEach(() => Memory.reset());

describe('族群進化對應', () => {
  it('障礙擋住殭屍 → 拆除型變多', () => {
    const before = Memory.weights.breaker;
    Memory.evolve(period({ stuck: 10 }));
    expect(Memory.weights.breaker).toBeGreaterThan(before);
    expect(Memory.weights.vaulter).toBe(E.start.vaulter);
  });

  it('翻越甩掉 → 跑酷型變多', () => {
    Memory.evolve(period({ vaults: 10 }));
    expect(Memory.weights.vaulter).toBeGreaterThan(E.start.vaulter);
    expect(Memory.weights.breaker).toBe(E.start.breaker);
  });

  it('陷阱、躲廢墟 → 繞路型變多；誘餌不額外增加繞路型', () => {
    for (const k of ['snared', 'losEsc']) {
      Memory.reset();
      Memory.evolve(period({ [k]: 10 }));
      expect(Memory.weights.pathfinder, k).toBeGreaterThan(E.start.pathfinder);
    }
    Memory.reset();
    Memory.evolve(period({ baited: 10 }));
    expect(Memory.weights.pathfinder).toBe(E.start.pathfinder);
  });

  it('有用招 → 盲衝變少，但不低於下限', () => {
    for (let k = 0; k < 50; k++) Memory.evolve(period({ stuck: 1 }));
    expect(Memory.weights.rusher).toBe(E.rusherMin);
  });

  it('什麼都沒做 → 族群不變', () => {
    Memory.evolve(period({}));
    expect(Memory.weights).toEqual(E.start);
  });

  it('改換打法後，沒再用的破解型比例會逐漸回落（障礙不會永久失效）', () => {
    Memory.evolve(period({ stuck: 15, vaults: 10 }));
    const peakBreaker = Memory.weights.breaker, peakVaulter = Memory.weights.vaulter;
    Memory.evolve(period({ snared: 10 }));
    expect(Memory.weights.breaker).toBeLessThan(peakBreaker);
    expect(Memory.weights.vaulter).toBeLessThan(peakVaulter);
    expect(Memory.weights.pathfinder).toBeGreaterThan(E.start.pathfinder);
  });

  it('各型權重有上限', () => {
    for (let k = 0; k < 100; k++) Memory.evolve(period({ stuck: 50, vaults: 50, snared: 50 }));
    expect(Memory.weights.breaker).toBe(E.max.breaker);
    expect(Memory.weights.vaulter).toBe(E.max.vaulter);
    expect(Memory.weights.pathfinder).toBe(E.max.pathfinder);
  });
});

describe('全屍群學習（即時生效）', () => {
  it('誘餌用越多，全體殭屍越能識破誘餌，上限 baitMax', () => {
    Game.reset();
    Memory.commit(period({ baited: 3 }), 0);
    expect(Memory.baitWise).toBeCloseTo(E.baitLearn * 3);
    for (let k = 0; k < 30; k++) Memory.commit(period({ baited: 5 }), 0);
    expect(Memory.baitWise).toBe(E.baitMax);
  });
  it('只有繞路型會認得並繞開陷阱，其他類型不會全體學會', () => {
    Game.reset();
    for (let k = 0; k < 10; k++) Memory.commit(period({ snared: 5 }), 0);
    expect(knowsTrap({ type: 'pathfinder', trapRoll: 0.99 })).toBe(true);
    expect(knowsTrap({ type: 'vaulter', trapRoll: 0 })).toBe(false);
    expect(knowsTrap({ type: 'breaker', trapRoll: 0 })).toBe(false);
    expect(knowsTrap({ type: 'rusher', trapRoll: 0 })).toBe(false);
  });
});
