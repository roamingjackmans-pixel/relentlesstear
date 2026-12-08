// Relentless Tear: boot. One canvas for the world, one DOM layer for the UI, one Game.
// the FlashGames SDK (window.FlashRun; inactive without ?flash=…), before anything looks at it
import './flash/flash-run.js';
import { audio } from './audio';
import { input } from './core/input';
import { Game } from './game/game';
import { registerPatterns } from './game/rewards';
import { ctx2d, fit, H, W, type View } from './render/canvas';
import { showTitle } from './ui/title';
import { REGION_LIST } from './world';
import { CUTSCENES } from './story';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const stage = document.getElementById('stage')!;
const wrap = document.getElementById('stage-wrap')!;
const view: View = { canvas, ctx: ctx2d(canvas), scale: 1 };
fit(view, wrap);
window.addEventListener('resize', () => fit(view, wrap));
input.attach(stage, W, H);

// sound can only start after the player touches something
const unlock = (): void => audio.unlock();
for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { passive: true });

registerPatterns();

const game = new Game(view);
(window as unknown as { rt: Game; rtInput: typeof input }).rt = game;
(window as unknown as { rtInput: typeof input }).rtInput = input;
(window as unknown as { rtRegions: typeof REGION_LIST }).rtRegions = REGION_LIST;
(window as unknown as { rtCutscenes: typeof CUTSCENES }).rtCutscenes = CUTSCENES;
game.start();

// wait (briefly) for the storybook fonts so the first canvas text uses them
const fonts = document.fonts ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve();
// a FlashGames run (?flash=…, src/flash) skips the title, sign-in and saves and goes straight into the gauntlet
void fonts.then(() => (window.FlashRun?.active ? import('./flash/boot').then((m) => m.flashBoot(game)) : showTitle(game)));
