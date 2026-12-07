'use strict';
/* Modelo NPC: ocho atributos simulados, rol, edad, id estable y potencial.
   Rangos, distribución por tier, evaluación por rol, determinismo,
   migración de partidas antiguas, persistencia, progresión y
   compatibilidad Player Career. `node tools/npc-test.js` */
const assert = require('assert');
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const S = DCS.store, W = DCS.engine.world, PL = DCS.engine.player, KEYS = DCS.data.ATTR_KEYS;
const opts = seed => ({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
const npcs = s => s.world.teams.flatMap(t => t.roster.filter(m => !m.isPlayer).map(m => Object.assign({ tier: t.tier }, m)));

function checkNpc(m, label) {
  assert.strictEqual(m.simulated, true, label + ': sin etiqueta de simulado');
  assert.ok(typeof m.id === 'string' && m.id, label + ': sin id');
  assert.ok(DCS.data.ROLES[m.role], label + ': rol');
  assert.deepStrictEqual(Object.keys(m.attrs).sort(), KEYS.slice().sort(), label + ': atributos');
  KEYS.forEach(k => assert.ok(Number.isInteger(m.attrs[k]) && m.attrs[k] >= 3 && m.attrs[k] <= 99, label + ': rango ' + k));
  assert.ok(m.potential >= m.rating && m.potential <= 99, label + ': potencial');
  assert.ok(Math.abs(PL.roleRating(m.attrs, m.role) - m.rating) <= 2, label + ': evaluación por rol ' + PL.roleRating(m.attrs, m.role) + ' vs ' + m.rating);
}

/* 1. mundo nuevo: rangos, evaluación por rol, distribución por tier */
let all = [];
for (const seed of ['NPC-1', 'NPC-2', 'NPC-3']) {
  const s = S.newState(opts(seed));
  npcs(s).forEach((m, i) => checkNpc(m, seed + '#' + i));
  all = all.concat(npcs(s));
}
const avg = (xs, f) => xs.reduce((a, x) => a + f(x), 0) / xs.length;
const byTier = [1, 2, 3].map(t => all.filter(m => m.tier === t));
const tierAvg = byTier.map(xs => avg(xs, m => m.rating));
assert.ok(tierAvg[0] > tierAvg[1] && tierAvg[1] > tierAvg[2], 'rating medio por tier ' + tierAvg.map(Math.round));
const mechAvg = byTier.map(xs => avg(xs, m => m.attrs.mech));
assert.ok(mechAvg[0] > mechAvg[2], 'atributos siguen al tier');
/* el perfil depende del rol: un carry pesa más en mecánica que un pos5 de rating parecido */
const carry = all.filter(m => m.role === 'carry'), pos5 = all.filter(m => m.role === 'pos5');
assert.ok(avg(carry, m => m.attrs.mech - m.rating) > avg(pos5, m => m.attrs.mech - m.rating), 'perfil por rol');
/* jóvenes con margen; veteranos sin él */
const young = all.filter(m => m.age <= 20), vets = all.filter(m => m.age >= 28);
assert.ok(avg(young, m => m.potential - m.rating) > 4 && vets.every(m => m.potential === m.rating || m.potential >= m.rating), 'potencial por edad');

/* 2. determinismo e identidad: mismo id/rol/edad/rating → mismo modelo */
const s = S.newState(opts('NPC-DET'));
const m0 = s.world.teams[0].roster.find(m => !m.isPlayer);
assert.deepStrictEqual(W.npcModel(m0).attrs, m0.attrs, 'modelo determinista');

/* 3. migración de partida antigua (solo rating y edad): determinista e idéntica */
const snap = JSON.parse(JSON.stringify(s));
const old = JSON.parse(JSON.stringify(s));
old.world.teams.forEach(t => t.roster.forEach(m => { if (!m.isPlayer) { delete m.attrs; delete m.potential; delete m.simulated; delete m.model; } }));
localStorage.setItem(S.KEY, JSON.stringify(old));
const migrated = S.load();
migrated.world.teams.forEach((t, i) => t.roster.forEach((m, j) => {
  if (m.isPlayer) return;
  checkNpc(m, 'migrado');
  assert.deepStrictEqual(m.attrs, snap.world.teams[i].roster[j].attrs, 'migración = modelo de creación');
}));
localStorage.setItem(S.KEY, JSON.stringify(old));
assert.deepStrictEqual(S.load().world.teams, migrated.world.teams, 'migración idempotente/determinista');

/* 4. persistencia: guardar y cargar no cambia nada */
S.setSilent(false); S.save(migrated); S.setSilent(true);
assert.deepStrictEqual(S.load().world.teams, migrated.world.teams, 'persistencia');

/* 5. progresión: tras evolucionar el mundo los NPC siguen coherentes; el potencial no baja */
const pot = {}; migrated.world.teams.forEach(t => t.roster.forEach(m => { if (!m.isPlayer) pot[m.id] = m.potential; }));
const rng = new DCS.rng.Rng('npc-evo', 0);
for (let y = 0; y < 4; y++) { W.evolveWorld(migrated, rng, []); migrated.year++; }
npcs(migrated).forEach((m, i) => {
  checkNpc(m, 'evolucionado#' + i);
  if (pot[m.id] !== undefined) assert.ok(m.potential >= pot[m.id], 'el potencial no baja');
});

/* 6. Player Career: el protagonista no recibe modelo NPC y su overall usa la misma evaluación */
const pr = S.newState(opts('NPC-PC'));
assert.strictEqual(PL.overall(pr.player), PL.roleRating(pr.player.attrs, pr.player.role));
pr.world.teams.forEach(t => t.roster.forEach(m => { if (m.isPlayer) assert.ok(!m.simulated && !m.attrs, 'protagonista sin modelo NPC'); }));

console.log('OK: npc — ' + all.length + ' NPC con 8 atributos simulados en rango, rol ≈ rating (±2), tiers ' +
  tierAvg.map(Math.round).join('/') + ', perfil por rol y edad, migración determinista, persistencia, progresión y Player Career.');
