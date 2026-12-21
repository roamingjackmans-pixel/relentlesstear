// A FlashGames run (?flash=…, C:\dev\FlashGames\docs\PROTOCOL.md): the Loom's Gauntlet. The day's seed picks a
// starting region; its fights come back to back (roaming groups, then the bosses), then the next region's, with the
// party the story has there. No title, sign-in, saves, tutorials or reward screens: a throwaway in-memory game.
// Score: 10 × level per enemy beaten, 1,000 per boss, 500 per region cleared.
import type { BState } from '../battle/types';
import type { FlashHooks, Game } from '../game/game';
import { newProfile, newSave } from '../game/state';
import { ENCOUNTERS } from '../data/encounters';
import { ENEMIES } from '../data/enemies';
import { h, pushLayer } from '../ui/dom';
import { REGION_MAP } from '../world';
import { enterLeg, LEGS, regionFights, regionTheme, START_LEGS } from './gauntlet';
import { BATTLE_ITEMS, enemyPoints, FLASH_MODS, tweakBattle } from './mods';

export async function flashBoot(game: Game): Promise<void> {
  const F = window.FlashRun;
  const mods = F.mods;
  const on = (id: string): boolean => mods.includes(id);
  // a throwaway profile: the player's own comfort settings (read only, never saved), nothing else
  game.profile = { ...newProfile(), settings: { ...game.profile.settings } };
  game.applySettings();
  const s = newSave(on('unthreaded') ? 'unthreaded' : 'mender');
  game.save = s;
  game.mode = 'void';
  game.titleBg = null;

  let current: BState | null = null;
  const hooks: FlashHooks = {
    theme: 'village_autumn',
    frozen: false,
    tweak(st, items) {
      current = st;
      if (on('dry')) for (const k of Object.keys(items)) items[k] = 0;
      if (on('stocked')) for (const k of [...Object.keys(s.tinctMax), ...BATTLE_ITEMS]) items[k] = 9;
      tweakBattle(st, mods);
    },
  };
  game.flash = hooks;

  // the day's modifiers in a corner
  const names = mods.map((m) => FLASH_MODS.find((x) => x.id === m)?.name ?? m);
  document.getElementById('ui')?.append(
    h('div', { style: 'position:absolute;right:10px;bottom:10px;z-index:5;pointer-events:none;display:flex;flex-direction:column;gap:4px;align-items:flex-end' },
      ...names.map((n) => h('div', { style: 'background:rgba(18,12,16,0.8);color:#f3e6c8;border:1px solid #e7b75a;border-radius:6px;padding:3px 8px;font:600 13px Spectral, Georgia' }, n))),
  );

  let score = 0;
  let beaten = 0;
  let bosses = 0;
  let cleared = 0;
  let where = '';
  let best = 0;
  let detail = '';
  const report = (extra = 0, extraKos = 0): void => {
    // the score never goes down; the line under it follows the run (from the first region on, before any points)
    const n = Math.max(best, score + extra);
    const line = `${where} · ${beaten + extraKos} foes · ${bosses} bosses · ${cleared} regions`;
    if (n > best || line !== detail) {
      best = n;
      detail = line;
      F.score(best, detail);
    }
  };
  /** enemies beaten in a battle, and their points */
  const kos = (st: BState | null): { n: number; pts: number } => {
    let n = 0;
    let pts = 0;
    for (const u of st?.units ?? []) {
      if (u.side === 'enemy' && u.ko) {
        n++;
        pts += enemyPoints(ENEMIES[u.id]?.level ?? u.level, mods);
      }
    }
    return { n, pts };
  };
  const endCard = (title: string): void => {
    pushLayer(
      h('div', { class: 'panel dark rewards', style: 'text-align:center' },
        h('p', { class: 'big' }, title),
        h('p', { class: 'muted' }, detail),
        h('p', { style: 'font-size:28px;font-weight:700;color:#ffe08a' }, best.toLocaleString())),
      undefined,
      { noFocus: true },
    );
  };

  F.onEnd(() => {
    // time is up: the battle on screen counts what it has beaten so far, then everything stops
    if (current) {
      const k = kos(current);
      report(k.pts, k.n);
    }
    hooks.frozen = true;
    endCard('Time!');
  });

  const first = Math.floor(F.rng('region')() * START_LEGS);
  await F.ready();
  for (let li = first; li < LEGS.length; li++) {
    const leg = LEGS[li]!;
    enterLeg(s, leg, on('under') ? -4 : 0);
    if (on('solo')) {
      s.roster = ['ash'];
      s.active = ['ash'];
      hooks.party = ['ash'];
    }
    hooks.theme = regionTheme(leg.region);
    where = REGION_MAP[leg.region]?.name ?? leg.region;
    report();
    let fights = regionFights(leg.region);
    if (on('bossrush')) fights = fights.filter((e) => ENCOUNTERS[e]?.boss);
    if (!fights.length) continue; // nothing to fight here today: straight on to the next region
    await game.titleCard(where, on('bossrush') ? 'Boss Rush' : `${fights.length} fights`, 1400);
    for (const enc of fights) {
      if (F.isOver() || hooks.frozen) return;
      current = null;
      const r = await game.battle(enc, { noFlee: true, loseOk: true });
      if (F.isOver() || hooks.frozen) return;
      const k = kos(current);
      current = null;
      beaten += k.n;
      score += k.pts;
      if (r === 'won' && ENCOUNTERS[enc]?.boss) {
        bosses++;
        score += 1000;
      }
      report();
      if (r === 'lost') {
        F.over(best, detail, 'dead');
        endCard('The thread snaps');
        return;
      }
      // a breather between fights: everyone gets a quarter of their health back (the fallen get up with it)
      if (!on('norest')) for (const id of s.roster) s.chars[id].hpFrac = Math.min(1, s.chars[id].hpFrac + 0.25);
    }
    cleared++;
    score += 500;
    report();
  }
  // the whole campaign, start to finish
  F.over(best + Math.round(F.timeLeft() / 1000) * 10, `${detail} · the Loom is mended!`, 'won');
  endCard('The Loom is mended!');
}
