'use strict';
/* UI-08 · audio opcional (DCS.ui.sfx) y atajo «espacio» traducido, sobre
   dist/index.html. `node tools/sfx-test.js`. Comprueba: nivel por defecto
   apagado, cycle 0→1→2→0 persistido en 'dcs.sfx', nivel guardado leído al
   cargar (proceso hijo), play() sin AudioContext no lanza, con un
   AudioContext falso crea osciladores solo si el nivel > 0, botón de la
   topbar con aria-label ES/EN y el botón de avance en EN dice «space». exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
const SAVED = process.argv[2] === '--saved';
if (SAVED) mem['dcs.sfx'] = '2';
require('./load-dist.js')();

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const X = DCS.ui.sfx;
ok(X && typeof X.level === 'function' && typeof X.cycle === 'function' && typeof X.play === 'function', 'falta DCS.ui.sfx');

if (SAVED) { ok(X.level() === 2, 'nivel guardado no se lee al cargar: ' + X.level()); process.exit(0); }

/* nivel y persistencia */
ok(X.level() === 0, 'nivel por defecto ≠ 0: ' + X.level());
const NAMES = ['tap', 'ok', 'err', 'win', 'loss', 'trophy'];
[1, 2, 0].forEach(n => { ok(X.cycle() === n && X.level() === n && mem['dcs.sfx'] === String(n), 'cycle no llega a ' + n + ' o no persiste'); });
const cp = require('child_process').spawnSync(process.execPath, [__filename, '--saved'], { encoding: 'utf8' });
ok(cp.status === 0, 'proceso hijo: ' + (cp.stderr || '').trim());

/* sin AudioContext (node) no lanza en ningún nivel */
for (let i = 0; i < 3; i++) {
  NAMES.forEach(n => { try { X.play(n); } catch (e) { fail('play(' + n + ') lanza sin AudioContext: ' + e.message); } });
  X.cycle();
}
ok(X.level() === 0, 'tras 3 cycle debe volver a 0');

/* AudioContext falso */
let oscs = 0;
global.AudioContext = class {
  constructor() { this.currentTime = 0; this.destination = {}; this.state = 'running'; }
  createOscillator() { oscs++; return { type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }; }
  createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
};
X.play('win');
ok(oscs === 0, 'con nivel 0 no debe crear osciladores (' + oscs + ')');
X.cycle();
X.play('win');
ok(oscs > 0, 'con nivel 1 play(win) no crea osciladores');
NAMES.forEach(n => X.play(n));
X.cycle(); X.cycle();

/* topbar y botón de avance ES/EN */
const app = DCS.ui.app;
DCS.store.setSilent(true);
const st = DCS.game.start({ seed: 'UI08', name: 'Ana Ruiz', nick: 'lester', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
DCS.runtime.bind(st); DCS.game.state = st;
const labels = {};
['es', 'en'].forEach(l => {
  DCS.i18n.setLang(l, { render: false });
  const tb = app.topbar({ mode: 'player', nick: 'lester' });
  ok(tb.indexOf('data-action="sfx-cycle"') >= 0, 'topbar/' + l + ': falta sfx-cycle');
  const m = tb.match(/data-action="sfx-cycle"[^>]*aria-label="([^"]+)"/);
  ok(m && !/\bsfx\./.test(m[1]), 'topbar/' + l + ': aria-label sin traducir');
  ok(/aria-pressed="false"/.test(tb), 'topbar/' + l + ': aria-pressed debe ser false con nivel 0');
  labels[l] = m[1];
  const bar = app.advanceBar(st);
  ok(bar.indexOf('data-action="advance"') >= 0, 'advance/' + l + ': falta el botón de avance');
  if (l === 'en') ok(/space/i.test(bar) && !/espacio/i.test(bar), 'advance/en: atajo sin traducir');
  else ok(/espacio/i.test(bar), 'advance/es: falta «espacio»');
});
ok(labels.es !== labels.en, 'aria-label igual en ES y EN');

console.log('OK: sfx — nivel 0 por defecto, cycle 0→1→2→0 persistido y leído al cargar, play() seguro sin AudioContext, osciladores solo con nivel > 0, botón sfx-cycle con aria-label ES/EN y atajo «space» en EN.');
