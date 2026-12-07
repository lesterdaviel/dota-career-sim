'use strict';
/* FIX-04: plan de entrenamiento. Rutinas válidas, plan neutro, sin plan
   dominante (rendimientos decrecientes + fatiga), dos planes con la misma
   semilla, guardado/carga, cambio de temporada, trainingMod sin reinicio
   indebido y migración. `node tools/training-test.js` */
const assert = require('assert');
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, P = E.progression, S = DCS.store;
const PLANS = Object.keys(P.TRAINING_PLANS);
const opts = seed => ({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });

function step(s) {
  if (s.pending) {
    const t = s.pending.type;
    if (t === 'event') E.season.resolvePendingEvent(s, 0);
    else if (t === 'wealth') E.finance.resolveSpecial(s, false);
    else if (t === 'tournament') { E.season.playLive(s, true); s.pending = null; if (s.season.liveTour && s.season.liveTour.done) E.season.continueCompetition(s); }
    else { s.pending = null; s.career.lastRetirementPrompt = s.year; }
    return;
  }
  const o = E.season.advance(s);
  if (o && o.blocked && o.reason === 'offers' && s.offers.length) { E.market.acceptOffer(s, s.offers.slice().sort((a, b) => b.salary - a.salary)[0]); s.offers = []; }
}
function untilSeasons(s, n) { DCS.game.state = s; for (let g = 0; s.history.length < n && !s.finished && g < 2000; g++) step(s); }
function untilPhaseLeaves(s, phase) { DCS.game.state = s; for (let g = 0; s.season.phase === phase && g < 50; g++) step(s); }

/* 1. rutinas: los presets son válidos; las inválidas se rechazan con motivo */
PLANS.forEach(id => assert.strictEqual(P.validateRoutine(P.TRAINING_PLANS[id]), null, id));
assert.strictEqual(P.validateRoutine({ ranked: 10, nap: 3, rest: 8 }), 'unknown:nap');
assert.strictEqual(P.validateRoutine({ ranked: 21, scrims: 10, rest: 8 }), 'hours:ranked');
assert.strictEqual(P.validateRoutine({ ranked: 7.5, scrims: 10, rest: 8 }), 'hours:ranked');
assert.strictEqual(P.validateRoutine({ ranked: 20, scrims: 20, mechanics: 20, rest: 12 }), 'total');
assert.strictEqual(P.validateRoutine({ ranked: 12, scrims: 12, rest: 1 }), 'rest');
assert.strictEqual(P.validateRoutine({ ranked: 5, rest: 5 }), 'total');

/* 2. equilibrado = neutro; 3. ningún plan domina; el grind se paga en el 2.º año */
{
  const s = S.newState(opts('TR-FX')); s.season.plan = new Array(6);
  const team = { synergy: 55 };
  const fx = {}; PLANS.forEach(id => (fx[id] = P.planEffects(s, id, team)));
  const b = fx.balanced;
  assert.ok(b.mod === 0 && b.form === 0 && b.morale === 0 && b.synergy === 0 && b.fatigue === 0, 'equilibrado neutro');
  assert.ok(Object.values(b.focus).every(v => v === 1), 'equilibrado sin foco');
  const vec = f => [f.mod, f.form, f.morale, f.synergy, -f.fatigue].concat(Object.values(f.focus));
  PLANS.forEach(a => PLANS.forEach(c => {
    if (a === c) return;
    const va = vec(fx[a]), vc = vec(fx[c]);
    assert.ok(!(va.every((x, i) => x >= vc[i]) && va.some((x, i) => x > vc[i])), a + ' domina a ' + c);
  }));
  assert.ok(fx.grind.mod > 0 && fx.grind.fatigue > 0, 'grind: más desarrollo el primer año, con fatiga');
  s.player.fatigue = fx.grind.fatigue;
  const y2 = P.planEffects(s, 'grind', team);
  assert.ok(y2.fatigue > fx.grind.fatigue && y2.mod < 0, 'grind: la fatiga acumulada lo vuelve negativo');
  assert.ok(P.planEffects(s, 'recovery', team).fatigue < fx.grind.fatigue, 'recuperación limpia fatiga');
  assert.ok(P.planEffects(s, 'collective', { synergy: 40 }).synergy > fx.collective.synergy, 'la química cunde más donde falta');
  s.season.plan = new Array(2); const light = P.planEffects(s, 'competition', team).form;
  s.season.plan = new Array(8);
  assert.ok(P.planEffects(s, 'competition', team).form > light, 'calendario cargado: más forma preparando rivales');
}

/* 4. dos planes con semilla idéntica: deterministas y con efectos distintos */
function oneYear(seed, plan) {
  const s = S.newState(opts(seed));
  assert.ok(P.setTrainingPlan(s, plan), 'elegir plan en pretemporada');
  untilSeasons(s, 1);
  return s;
}
let mechDiff = 0, teamDiff = 0, n = 0;
for (let i = 0; i < 12; i++) {
  const seed = 'TR-' + i, a = oneYear(seed, 'hands'), b = oneYear(seed, 'collective');
  assert.strictEqual(JSON.stringify(oneYear(seed, 'hands').player), JSON.stringify(a.player), 'determinista');
  assert.strictEqual(a.history[0].training.plan, 'hands'); assert.strictEqual(b.history[0].training.plan, 'collective');
  if (a.player.attrs.mech > b.player.attrs.mech) mechDiff++;
  if (b.player.attrs.team > a.player.attrs.team) teamDiff++;
  n++;
}
/* por semillas ganadas, no por suma: un breakout/slump del azar (±50) no debe mandar */
assert.ok(mechDiff >= 9, 'Manos sube más la mecánica que Bloque en ' + mechDiff + '/' + n);
assert.ok(teamDiff >= 9, 'Bloque sube más el teamplay que Manos en ' + teamDiff + '/' + n);

/* 5. guardado y carga: plan, fatiga y efectos medidos sobreviven */
const s = S.newState(opts('TR-SAVE'));
P.setTrainingPlan(s, 'grind');
untilPhaseLeaves(s, 'preseason');
assert.ok(s.season.training && s.season.training.plan === 'grind' && s.player.fatigue > 0, 'aplicado en pretemporada');
assert.strictEqual(P.setTrainingPlan(s, 'recovery'), false, 'bloqueado una vez empezado el año');
S.setSilent(false); S.save(s); S.setSilent(true);
const l = S.load();
assert.strictEqual(l.player.trainingPlan, 'grind'); assert.strictEqual(l.player.fatigue, s.player.fatigue);
assert.deepStrictEqual(l.season.training, s.season.training, 'efectos del año tras cargar');

/* 6. cambio de temporada: el plan sigue, la fatiga se arrastra, se puede cambiar en la nueva pretemporada */
function untilWindow(s) {
  DCS.game.state = s;
  for (let g = 0; !P.planWindow(s) && g < 200; g++) step(s);
  assert.ok(P.planWindow(s), 'se llega a la ventana entre temporadas');
}
untilSeasons(l, 1);
assert.strictEqual(l.history[0].training.plan, 'grind', 'efectos medidos en el histórico');
untilWindow(l);
assert.strictEqual(l.season.phase, 'done', 'la ventana es «Empezar año»');
assert.strictEqual(l.player.trainingPlan, 'grind', 'el plan persiste entre temporadas');
const fat1 = l.player.fatigue, y1 = l.season.training;
step(l);                                   // Empezar año: nueva temporada + pretemporada
assert.ok(l.season.training && l.season.training !== y1 && l.season.training.plan === 'grind', 'el plan se aplica al nuevo año');
assert.ok(l.season.training.fatigue > fat1 * 0.5, 'la fatiga se arrastra');
untilSeasons(l, 2);
untilWindow(l);
assert.ok(P.setTrainingPlan(l, 'recovery'), 'cambio entre temporadas');
step(l);
assert.strictEqual(l.season.training.plan, 'recovery', 'el cambio vale para el año siguiente');
assert.ok(l.season.training.fatigue < l.history[1].training.fatigue, 'recuperación baja la fatiga arrastrada');

/* 7. trainingMod: la pretemporada ya no lo pone a 0; develop lo consume */
{
  const t = S.newState(opts('TR-MOD'));
  const draw = E.events.draw; E.events.draw = () => null;
  try {
    t.player.trainingMod = 0.2;              // lo que dejó un suceso de fin de año
    untilPhaseLeaves(t, 'preseason');
    assert.strictEqual(t.player.trainingMod, 0.2, 'pretemporada no reinicia trainingMod');
    untilSeasons(t, 1);
    assert.strictEqual(t.player.trainingMod, 0, 'consumido en el desarrollo del año');
  } finally { E.events.draw = draw; }
}

/* 8. migración: partida sin plan ni fatiga */
{
  const t = S.newState(opts('TR-MIG'));
  delete t.player.trainingPlan; delete t.player.fatigue;
  localStorage.setItem(S.KEY, JSON.stringify(t));
  const m = S.load();
  assert.strictEqual(m.player.trainingPlan, 'balanced'); assert.strictEqual(m.player.fatigue, 0);
}

console.log('OK: entrenamiento — ' + PLANS.length + ' planes válidos y ninguno domina, equilibrado neutro, grind con fatiga acumulada, '
  + 'Manos/Bloque con semilla idéntica (mecánica ' + mechDiff + '/' + n + ', teamplay ' + teamDiff + '/' + n + '), guardado, cambio de temporada, trainingMod sin reinicio y migración.');
