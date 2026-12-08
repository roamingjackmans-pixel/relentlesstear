// The FlashGames gauntlet: the campaign's fights region by region, back to back, with the party the story would have
// there and geared the way the balance sim gears it (tests/balance.test.ts). Pure data and save edits: no DOM.
import { CHAR_SKILLS, skill } from '../data/skills';
import { ENCOUNTERS } from '../data/encounters';
import { ENEMIES } from '../data/enemies';
import { WEAPONS } from '../data/items';
import type { CharId, Cmd, ThemeId } from '../data/types';
import { availableSkills, type SaveData } from '../game/state';
import { CUTSCENES } from '../story';
import { SCENES } from '../world';

export interface Leg {
  region: string;
  ch: number;
  active: CharId[];
  roster: CharId[];
}

/** the campaign's regions in story order, with who is in the party there */
export const LEGS: Leg[] = [
  { region: 'hollowmere', ch: 0, active: ['ash', 'corin', 'wick', 'orrin'], roster: ['ash', 'corin', 'wick', 'orrin'] },
  { region: 'thimble_fields', ch: 1, active: ['ash', 'corin', 'wick', 'orrin'], roster: ['ash', 'corin', 'wick', 'orrin'] },
  { region: 'lanternmere', ch: 2, active: ['ash', 'corin', 'wick', 'orrin'], roster: ['ash', 'corin', 'wick', 'orrin', 'maudra'] },
  { region: 'cindermill', ch: 3, active: ['ash', 'corin', 'wick', 'maudra'], roster: ['ash', 'corin', 'wick', 'orrin', 'maudra', 'rook'] },
  { region: 'selvage', ch: 4, active: ['ash', 'corin', 'wick', 'rook'], roster: ['ash', 'corin', 'wick', 'orrin', 'maudra', 'rook'] },
  { region: 'frayed_expanse', ch: 5, active: ['ash', 'corin', 'wick', 'maudra'], roster: ['ash', 'corin', 'wick', 'maudra', 'rook'] },
  { region: 'spindlehold', ch: 6, active: ['ash', 'corin', 'maudra', 'rook'], roster: ['ash', 'corin', 'wick', 'maudra', 'rook'] },
  { region: 'glass_orchard', ch: 6, active: ['ash', 'maudra', 'rook', 'wick'], roster: ['ash', 'corin', 'wick', 'maudra', 'rook'] },
  { region: 'seam_of_ages', ch: 7, active: ['ash', 'corin', 'wick', 'maudra'], roster: ['ash', 'corin', 'wick', 'maudra', 'rook'] },
  { region: 'underweave', ch: 8, active: ['ash', 'wick', 'maudra', 'rook'], roster: ['ash', 'wick', 'maudra', 'rook', 'tess'] },
  { region: 'loomspire', ch: 9, active: ['ash', 'wick', 'tess', 'rook'], roster: ['ash', 'wick', 'maudra', 'rook', 'tess'] },
  { region: 'first_thread', ch: 10, active: ['ash', 'tess', 'maudra', 'rook'], roster: ['ash', 'wick', 'maudra', 'rook', 'tess'] },
];

/** a day's run starts in one of the first regions, so it can always go somewhere */
export const START_LEGS = 6;

function battlesIn(cmds: Cmd[], out: string[], alt: boolean, alts: Set<string>): void {
  for (const c of cmds) {
    if (c.t === 'battle') {
      out.push(c.enc);
      if (alt) alts.add(c.enc);
    }
    if (c.t === 'choice') c.options.forEach((o, i) => battlesIn(o.cmds, out, alt || i > 0, alts));
    if (c.t === 'if') {
      battlesIn(c.then, out, alt, alts);
      battlesIn(c.else ?? [], out, alt, alts);
    }
  }
}

/** a region's fights in story order: roaming groups, then its bosses (no tutorials, scripted duels or the other
 *  ending's side of a choice) */
export function regionFights(region: string): string[] {
  const out: string[] = [];
  const alts = new Set<string>();
  const seen = new Set<string>();
  const add = (e: string): void => {
    if (!seen.has(e)) {
      seen.add(e);
      out.push(e);
    }
  };
  for (const s of Object.values(SCENES).filter((x) => x.region === region)) {
    const cs = [s.onEnter, ...s.objects.flatMap((o) => (o.kind === 'trigger' ? [o.cutscene] : o.kind === 'boss' ? [o.before, o.after] : []))].filter(Boolean) as string[];
    for (const id of cs) {
      const list: string[] = [];
      battlesIn(CUTSCENES[id]?.cmds ?? [], list, false, alts);
      list.forEach(add);
    }
    for (const o of s.objects) if (o.kind === 'enemy' || o.kind === 'boss') add(o.enc);
  }
  const ok = out.filter((e) => {
    const d = ENCOUNTERS[e];
    // a fight for one hero alone is a tutorial (the sparring match); a named party of four is a real fight
    return d && (d.only?.length ?? 4) > 1 && !d.endAtHp && !alts.has(e);
  });
  // roaming groups first, bosses last
  return [...ok.filter((e) => !ENCOUNTERS[e]!.boss), ...ok.filter((e) => ENCOUNTERS[e]!.boss)];
}

export function regionTheme(region: string): ThemeId {
  return Object.values(SCENES).find((s) => s.region === region)?.theme ?? 'village_autumn';
}

/** the level the party fights a region at: a level above its weakest group, like a player who fought most of it */
export function regionLevel(region: string): number {
  const lv = regionFights(region).flatMap((e) => ENCOUNTERS[e]!.enemies.map((id) => ENEMIES[id]?.level ?? 1));
  return Math.max(1, Math.min(...lv) + 1);
}

/** set up the save for a leg: its party, story flags, levels (never down), points spent, skills learned, weapons */
export function enterLeg(s: SaveData, leg: Leg, levelOffset: number): void {
  s.roster = [...leg.roster];
  s.active = [...leg.active];
  s.chapter = leg.ch;
  for (let k = 0; k < leg.ch; k++) s.flags[`ch${k}_done`] = true;
  const L = Math.max(1, regionLevel(leg.region) + levelOffset);
  for (const id of s.roster) {
    const c = s.chars[id];
    while (c.level < L) {
      c.level++;
      c.attrPts += 3;
      c.sp += 1;
    }
    const order: (keyof typeof c.attrs)[] = ['vit', 'might', 'might', 'agi', 'vit', 'def'];
    let i = 0;
    while (c.attrPts > 0) {
      c.attrs[order[i++ % order.length]!]++;
      c.attrPts--;
    }
    for (const sid of CHAR_SKILLS[id]) {
      const sk = skill(sid);
      if (!sk || c.learned.includes(sid)) continue;
      if ((sk.req ?? []).every((r) => c.learned.includes(r)) && (!sk.flag || s.flags[sk.flag]) && c.sp >= (sk.cost ?? 1)) {
        c.sp -= sk.cost ?? 1;
        c.learned.push(sid);
      }
    }
    const avail = availableSkills(s, id);
    c.equipped = avail.filter((x) => (skill(x)?.ap ?? 0) > 0 || x === 'wick_fray').slice(-6);
    const tier = leg.ch >= 8 ? 4 : leg.ch >= 5 ? 3 : leg.ch >= 2 ? 2 : 1;
    const ws = WEAPONS.filter((w) => w.who === id && Number(w.id.slice(-1)) <= tier);
    const w = ws[ws.length - 1];
    if (w) {
      c.weapon = w.id;
      s.weapons[w.id] = Math.min(30, 1 + leg.ch * 3);
    }
    c.hpFrac = 1;
  }
  s.tinct = { ...s.tinctMax };
}
