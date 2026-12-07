'use strict';
/* FIX-02: disolución con catálogo lleno (35/35). El club disuelto no
   vuelve a su tier/fuerza de catálogo ni pierde tierHistory; los
   supervivientes conservan progresión; 35 equipos, ids únicos, seis
   regiones. Semillas fijas. `node tools/dissolve-test.js` */
const assert = require('assert');
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const D = DCS.data, W = DCS.engine.world;
const CAT = {}; D.TEAMS.forEach(t => (CAT[t.id] = t));
const opts = { name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' };

let dissolved = 0, awayFromCatalog = 0, promos = 0, demos = 0;
for (const seed of ['DISS-1', 'DISS-2', 'DISS-3', 'DISS-4']) {
  const s = DCS.store.newState(Object.assign({ seed }, opts));
  const rng = new DCS.rng.Rng(seed + '-world');
  for (let y = 0; y < 12; y++) {
    const before = {};
    s.world.teams.forEach(t => (before[t.id] = { tier: t.tier, hist: Object.assign({}, t.tierHistory), name: t.name, region: t.region, obj: t }));
    const nDiss = (s.world.dissolutions || []).length;
    const log = [];
    W.evolveWorld(s, rng, log);

    const teams = s.world.teams;
    assert.strictEqual(teams.length, 35, seed + ' y' + s.year + ': 35 equipos');
    assert.strictEqual(new Set(teams.map(t => t.id)).size, 35, 'ids únicos');
    teams.forEach(t => assert.ok(CAT[t.id], 'fuera de catálogo: ' + t.id));
    assert.strictEqual(new Set(teams.map(t => t.region)).size, 6, 'seis regiones');

    const fresh = (s.world.dissolutions || []).slice(nDiss);
    const goneIds = new Set(fresh.map(d => d.id));
    fresh.forEach(d => {
      dissolved++;
      assert.strictEqual(d.year, s.year, 'año de la disolución');
      assert.strictEqual(d.replacedBy, d.id, 'catálogo lleno: refundación del mismo club');
      const t = teams.find(x => x.id === d.id);
      assert.strictEqual(t, before[d.id].obj, 'mismo objeto, sin duplicar identidad');
      assert.strictEqual(t.tier, d.tier, 'conserva el tier actual, no el de catálogo');
      assert.strictEqual(t.name, before[d.id].name); assert.strictEqual(t.region, before[d.id].region);
      if (t.tier !== CAT[t.id].tier) awayFromCatalog++;
      Object.keys(before[d.id].hist).forEach(k => assert.strictEqual(t.tierHistory[k], before[d.id].hist[k], 'tierHistory del disuelto intacto'));
      assert.ok(log.some(l => l.includes(t.name) && l.includes('refunda')), 'desaparición registrada en el log');
    });

    teams.forEach(t => {
      const b = before[t.id];
      Object.keys(b.hist).forEach(k => assert.strictEqual(t.tierHistory[k], b.hist[k], 'tierHistory nunca se reescribe'));
      assert.ok(Math.abs(t.tier - b.tier) <= 1, 'como mucho un tier por año');
      if (!goneIds.has(t.id)) {
        assert.strictEqual(t, b.obj, 'superviviente: mismo objeto');
        if (t.tier < b.tier) promos++; if (t.tier > b.tier) demos++;
      }
      assert.strictEqual(t.tierHistory[s.year + 1], t.tier, 'tier de la próxima temporada registrado');
    });
    s.year++;
  }
}
assert.ok(dissolved >= 5, 'pocas disoluciones para probar: ' + dissolved);
assert.ok(awayFromCatalog >= 1, 'ninguna disolución de un club fuera de su tier de catálogo');
assert.ok(promos > 0 && demos > 0, 'sin ascensos o descensos');

/* Catálogo con hueco libre: entra un club nuevo, nunca uno ya disuelto. */
{
  const s = DCS.store.newState(Object.assign({ seed: 'DISS-FREE' }, opts));
  const out = s.world.teams.pop();               // hueco: 34 en el mundo
  s.world.dissolutions = [{ year: 0, id: out.id }]; // y ese club ya desapareció antes
  const rng = new DCS.rng.Rng('free');
  for (let y = 0; y < 15 && !(s.world.dissolutions.length > 1); y++) { W.evolveWorld(s, rng, []); s.year++; }
  const d = s.world.dissolutions[1];
  assert.ok(d, 'sin disolución en el escenario con hueco');
  assert.strictEqual(d.replacedBy, d.id, 'un club ya disuelto no vuelve con datos de catálogo');
  assert.ok(!s.world.teams.some(t => t.id === out.id), 'el disuelto anterior no reaparece');
}

console.log('OK: disolución — ' + dissolved + ' disoluciones (' + awayFromCatalog + ' fuera de su tier de catálogo) conservan tier, identidad y tierHistory; '
  + promos + ' ascensos / ' + demos + ' descensos intactos; 35 equipos, 6 regiones, ids únicos.');
