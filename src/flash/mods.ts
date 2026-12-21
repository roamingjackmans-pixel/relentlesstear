// The FlashGames modifiers (public/flash.json is checked against this list by tests/flash.test.ts). Each one either
// shapes the gauntlet (which fights, what level, who fights) or edits a battle right after it is created (tweak).
// BState stays plain JSON: tweaks only change numbers and lists on it.
import { effSpd, MAX_AP, rnd, WEAVE_MAX } from '../battle/engine';
import type { BState } from '../battle/types';

export interface FlashMod {
  id: string;
  name: string;
  text: string;
  excludes?: string[];
}

export const FLASH_MODS: FlashMod[] = [
  { id: 'glass', name: 'Glass Thread', text: 'Your party has a third of its health, but every hit it lands is worth two and a half.' },
  { id: 'stuffed', name: 'Overstuffed', text: 'Every enemy has two and a half times the health, and is worth twice the points.' },
  { id: 'spool', name: 'Full Spool', text: 'Everyone starts every fight with a full 9 AP.' },
  { id: 'woven', name: 'Woven Together', text: 'The Weave meter starts every fight full: open with a Weave Art.', excludes: ['solo'] },
  { id: 'lucky', name: 'Lucky Needles', text: 'Half of all hits are critical, yours and theirs.' },
  { id: 'quick', name: 'Quickstep', text: 'Your party is 60% faster: more turns for you, fewer for them.', excludes: ['hurried'] },
  { id: 'hurried', name: 'Hurried Hems', text: 'Every enemy is 60% faster. Parry like you mean it.', excludes: ['quick'] },
  { id: 'dry', name: 'Empty Satchel', text: 'No tinctures and no items. Bring your own luck.', excludes: ['stocked'] },
  { id: 'stocked', name: 'Bottomless Satchel', text: 'Nine of every tincture and item, filled up before every fight.', excludes: ['dry'] },
  { id: 'bossrush', name: 'Boss Rush', text: 'Only the bosses, one after another, region after region.' },
  { id: 'under', name: 'Under-Threaded', text: 'Your party is four levels below where the story has it.' },
  { id: 'solo', name: 'Lone Thread', text: 'Ash fights alone, with three times the health and half again the punch.', excludes: ['woven'] },
  { id: 'unthreaded', name: 'Unthreaded', text: 'The hardest difficulty, and every enemy is worth double.' },
  { id: 'inside', name: 'Inside Out', text: 'Every enemy\'s weaknesses and resistances swap places.' },
  { id: 'loose', name: 'Loose Stitches', text: 'Every enemy\'s Break bar is a quarter of its length: they fall apart if you look at them hard.' },
  { id: 'norest', name: 'No Rest for the Woven', text: 'Nobody gets their breath back between fights, but every enemy is worth double.' },
];

export const BATTLE_ITEMS = ['honey_bun', 'smelling_salts', 'spool_of_will', 'golden_thread', 'ember_vial', 'frost_vial', 'storm_vial'];

/** edit a fresh battle for the day's modifiers */
export function tweakBattle(st: BState, mods: readonly string[]): void {
  const on = (id: string): boolean => mods.includes(id);
  for (const u of st.units) {
    if (u.side === 'party') {
      if (on('glass')) {
        u.maxHp = Math.max(1, Math.round(u.maxHp / 3));
        u.hp = Math.min(u.hp, u.maxHp);
        u.atk = Math.round(u.atk * 2.5);
      }
      if (on('solo')) {
        u.maxHp *= 3;
        u.hp *= 3;
        u.atk = Math.round(u.atk * 1.5);
      }
      if (on('quick')) u.spd = Math.round(u.spd * 1.6);
      if (on('spool')) u.ap = MAX_AP;
      if (on('lucky')) u.crit = 0.5;
    } else {
      if (on('stuffed')) {
        u.maxHp = Math.round(u.maxHp * 2.5);
        u.hp = Math.round(u.hp * 2.5);
        u.breakHp = Math.round(u.breakHp * 2.5);
      }
      if (on('loose')) u.breakHp = Math.max(1, Math.round(u.breakHp / 4));
      if (on('hurried')) u.spd = Math.round(u.spd * 1.6);
      if (on('lucky')) u.crit = 0.5;
      if (on('spool')) u.ap = MAX_AP;
      if (on('inside')) [u.weak, u.resist] = [u.resist, u.weak];
    }
  }
  if (on('woven')) st.weave = WEAVE_MAX;
  // speeds changed: redo the opening turn order the way createBattle does
  if (on('quick') || on('hurried')) for (const u of st.units) u.next = (1000 / effSpd(u)) * (0.25 + 0.75 * rnd(st, 'init', u.uid));
}

/** points for one enemy beaten */
export function enemyPoints(level: number, mods: readonly string[]): number {
  return level * 10 * (mods.includes('stuffed') ? 2 : 1) * (mods.includes('unthreaded') ? 2 : 1) * (mods.includes('norest') ? 2 : 1);
}
