// FlashGames mode (src/flash): flash.json matches the modifiers, every region of the gauntlet has fights, and the
// battle tweaks do what their cards say, alone and together.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as E from '../src/battle/engine';
import type { BState } from '../src/battle/types';
import { skill } from '../src/data/skills';
import { ENCOUNTERS } from '../src/data/encounters';
import type { CharId } from '../src/data/types';
import { registerPatterns } from '../src/game/rewards';
import { newSave } from '../src/game/state';
import { enterLeg, LEGS, regionFights, regionLevel, START_LEGS } from '../src/flash/gauntlet';
import { enemyPoints, FLASH_MODS, tweakBattle } from '../src/flash/mods';

registerPatterns();
const FJ = JSON.parse(readFileSync(new URL('../public/flash.json', import.meta.url), 'utf8')) as {
  pick: [number, number];
  modifiers: { id: string; name: string; text: string; excludes?: string[] }[];
};

function battleFor(mods: string[], enc: string, legIndex = 0): BState {
  const s = newSave(mods.includes('unthreaded') ? 'unthreaded' : 'mender');
  enterLeg(s, LEGS[legIndex]!, mods.includes('under') ? -4 : 0);
  const party = (mods.includes('solo') ? ['ash'] : s.active) as CharId[];
  const ctrl: Partial<Record<CharId, string>> = {};
  for (const p of party) ctrl[p] = 'ai';
  const st = E.createBattle(s, ENCOUNTERS[enc]!, { seed: 7, first: null, ctrl, party }, 'village_autumn', 'battle');
  tweakBattle(st, mods);
  return st;
}

describe('flash', () => {
  it('flash.json lists exactly the modifiers the game knows, with the same words', () => {
    expect(FJ.modifiers.map((m) => m.id)).toEqual(FLASH_MODS.map((m) => m.id));
    for (const m of FJ.modifiers) {
      const k = FLASH_MODS.find((x) => x.id === m.id)!;
      expect(m.name).toBe(k.name);
      expect(m.text).toBe(k.text);
      expect(m.excludes ?? []).toEqual(k.excludes ?? []);
      for (const x of m.excludes ?? []) expect(FJ.modifiers.find((y) => y.id === x)?.excludes ?? []).toContain(m.id);
    }
    expect(FJ.modifiers.length).toBeGreaterThanOrEqual(12);
  });

  it('every region of the gauntlet has fights, a level, and bosses last', () => {
    expect(START_LEGS).toBeLessThanOrEqual(LEGS.length);
    for (const leg of LEGS) {
      const f = regionFights(leg.region);
      expect(f.length, leg.region).toBeGreaterThan(0);
      expect(regionLevel(leg.region)).toBeGreaterThan(0);
      const firstBoss = f.findIndex((e) => ENCOUNTERS[e]!.boss);
      if (firstBoss >= 0) expect(f.slice(firstBoss).every((e) => ENCOUNTERS[e]!.boss), leg.region).toBe(true);
    }
    // Boss Rush skips a region with no boss of its own, so every start needs bosses in it or the next region
    for (let i = 0; i < START_LEGS; i++) expect(LEGS.slice(i, i + 2).some((l) => regionFights(l.region).some((e) => ENCOUNTERS[e]!.boss)), LEGS[i]!.region).toBe(true);
  });

  it('the party is levelled for the region, and Under-Threaded is four below', () => {
    const s = newSave('mender');
    enterLeg(s, LEGS[3]!, 0);
    const L = regionLevel(LEGS[3]!.region);
    for (const id of s.active) expect(s.chars[id].level).toBeGreaterThanOrEqual(L);
    for (const id of s.active) expect(s.chars[id].attrPts).toBe(0);
    const u = newSave('mender');
    enterLeg(u, LEGS[3]!, -4);
    expect(u.chars.ash.level).toBe(Math.max(1, L - 4));
  });

  it('the battle tweaks do what they say', () => {
    const enc = regionFights('thimble_fields')[0]!;
    const base = battleFor([], enc, 1);
    const pick = (st: BState, side: 'party' | 'enemy') => st.units.filter((u) => u.side === side);
    const glass = battleFor(['glass'], enc, 1);
    expect(pick(glass, 'party')[0]!.maxHp).toBe(Math.round(pick(base, 'party')[0]!.maxHp / 3));
    expect(pick(glass, 'party')[0]!.atk).toBe(Math.round(pick(base, 'party')[0]!.atk * 2.5));
    const stuffed = battleFor(['stuffed'], enc, 1);
    expect(pick(stuffed, 'enemy')[0]!.maxHp).toBe(Math.round(pick(base, 'enemy')[0]!.maxHp * 2.5));
    expect(pick(battleFor(['spool'], enc, 1), 'party').every((u) => u.ap === E.MAX_AP)).toBe(true);
    expect(battleFor(['woven'], enc, 1).weave).toBe(E.WEAVE_MAX);
    expect(pick(battleFor(['lucky'], enc, 1), 'enemy').every((u) => u.crit === 0.5)).toBe(true);
    expect(pick(battleFor(['quick'], enc, 1), 'party')[0]!.spd).toBe(Math.round(pick(base, 'party')[0]!.spd * 1.6));
    expect(pick(battleFor(['hurried'], enc, 1), 'enemy')[0]!.spd).toBe(Math.round(pick(base, 'enemy')[0]!.spd * 1.6));
    const solo = battleFor(['solo'], enc, 1);
    expect(pick(solo, 'party').map((u) => u.id)).toEqual(['ash']);
    const inside = battleFor(['inside'], enc, 1);
    expect(pick(inside, 'enemy')[0]!.weak).toEqual(pick(base, 'enemy')[0]!.resist);
    expect(battleFor(['unthreaded'], enc, 1).difficulty).toBe('unthreaded');
    expect(pick(battleFor(['loose'], enc, 1), 'enemy')[0]!.breakHp).toBe(Math.round(pick(base, 'enemy')[0]!.breakHp / 4));
    expect(enemyPoints(5, ['norest'])).toBe(100);
    expect(enemyPoints(5, ['norest', 'stuffed', 'unthreaded'])).toBe(400);
  });

  it('every pair of modifiers that may go together makes a battle the AI can play to the end', () => {
    const ids = FJ.modifiers.map((m) => m.id);
    const ex = (a: string, b: string): boolean => !!FJ.modifiers.find((m) => m.id === a)?.excludes?.includes(b);
    const enc = regionFights('hollowmere')[0]!;
    for (const a of ids)
      for (const b of ids) {
        if (a >= b || ex(a, b) || ex(b, a)) continue;
        const st = battleFor([a, b], enc, 0);
        const items: Record<string, number> = { tincture_heal: 3 };
        for (let n = 0; n < 400 && st.phase === 'turn'; n++) {
          const ts = E.startTurn(st);
          if (!ts) break;
          if (!ts.skip && st.phase === 'turn') {
            const u = E.unit(st, ts.uid)!;
            if (u.side === 'party') {
              const act = E.aiAction(st, u.uid, items);
              const sk = act.k === 'skill' ? skill(act.id) : null;
              E.applyAction(st, u.uid, act, sk ? E.aiQuals(st, u.uid, sk) : [], items);
            }
            else {
              const plan = E.planEnemy(st, u.uid);
              const defs: Record<string, ('none' | 'dodge' | 'parry' | 'jump')[]> = {};
              for (const t of plan.targets) defs[t] = E.aiDefense(st, plan, t);
              E.applyEnemy(st, plan, defs);
            }
          }
          if (st.phase === 'turn') E.endTurn(st, ts.uid);
        }
        expect(['won', 'lost'], `${a}+${b}`).toContain(st.phase);
        expect(() => JSON.stringify(st)).not.toThrow();
      }
  });
});
