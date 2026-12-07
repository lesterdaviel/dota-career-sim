'use strict';
/* CORE-02: ruta neutral de partido (simulateTeamMap/simulateTeamSeries) sin
   state, sin mutaciones y determinista; y la ruta de carrera
   (simulateMap/simulateSeries/stepOpenSeries) idéntica byte a byte a la
   referencia previa a la extracción (resultado + consumos de rng).
   `node tools/engine-test.js`  (`--dump` imprime la huella de carrera) */
const assert = require('assert');
const crypto = require('crypto');
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const M = DCS.engine.match, S = DCS.store, Rng = DCS.rng.Rng;

/* rng con registro de llamadas de primer nivel (las internas no cuentan) */
function traced(seed) {
  const r = new Rng(seed, 0), log = [];
  let depth = 0;
  Object.getOwnPropertyNames(Rng.prototype).forEach(k => {
    if (k === 'constructor') return;
    const f = r[k];
    r[k] = function () { if (!depth) log.push(k); depth++; try { return f.apply(this, arguments); } finally { depth--; } };
  });
  r.log = log;
  return r;
}

/* ---------- A3: huella de la ruta de carrera ---------- */
/* Referencia generada con el código previo a CORE-02 (mismo generador). */
const CAREER_REF = '6033273d82252fdd3471ea3cead145338cbb7513519c2d0e65c5fbcf4d884921';
function careerTrace() {
  const out = [];
  const players = [['mid', 'mechanical'], ['pos5', 'smart'], ['carry', 'aggressive'], ['offlane', 'consistent']];
  const teams = [null, { synergy: 40 }, { synergy: 70 }];
  const pairs = [[60, 60], [72, 58], [55, 75]];
  ['A', 'B', 'C', 'D'].forEach((sd, i) => {
    const pl = players[i % players.length];
    const st = S.newState({ seed: 'ENG-' + sd, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: pl[0], archetype: pl[1] });
    ['bo1', 'bo2', 'bo3', 'bo5'].forEach(format => [null, 6, 8, 10].forEach(prestige => pairs.forEach(([tl, ol], j) => {
      const team = teams[(i + j) % teams.length];
      const r = traced('S-' + sd + format + prestige + tl);
      const res = M.simulateSeries(st, r, { team, teamLevel: tl, oppLevel: ol, format, prestige });
      out.push({ k: 'series', res, cur: r.cursor, log: r.log.join(',') });
    })));
    [null, { us: 1.5, them: -0.5, dp: 0.05, dayVarMul: 1.3, lvlShiftStat: 4 }, { dp: -0.2, resetMomentum: true }].forEach((mods, m) => {
      const r = traced('M-' + sd + m);
      const res = M.simulateMap(st, r, { team: teams[m], teamLevel: 64, oppLevel: 61, momentum: m - 1, varMul: m ? 1.2 : undefined, prestige: [null, 8, 10][m], mods });
      out.push({ k: 'map', res, cur: r.cursor, log: r.log.join(',') });
      const open = { fmt: ['bo2', 'bo3', 'bo5'][m], oppLevel: 63, mapsWon: 0, mapsLost: 0, momentum: 0, maps: [] };
      const r2 = traced('O-' + sd + m);
      let o;
      for (let g = 0; g < 6 && !(o && o.done); g++) o = M.stepOpenSeries(st, r2, open, { team: teams[m], teamLevel: 62, prestige: 8, mods });
      out.push({ k: 'open', o, cur: r2.cursor, log: r2.log.join(',') });
    });
    assert.ok(st.player, 'state intacto');
  });
  return JSON.stringify(out);
}
const trace = careerTrace();
const hash = crypto.createHash('sha256').update(trace).digest('hex');
if (process.argv.includes('--dump')) { console.log(hash + '\n' + trace); process.exit(0); }
assert.strictEqual(hash, CAREER_REF, 'FALLO A3: la ruta de carrera cambió');

/* ---------- A1/A2: ruta neutral sin state ---------- */
assert.strictEqual(typeof M.simulateTeamMap, 'function', 'FALLO A1: falta simulateTeamMap');
assert.strictEqual(typeof M.simulateTeamSeries, 'function', 'FALLO A1: falta simulateTeamSeries');
/* cualquier acceso a state/game.state.player en la ruta neutral lanza */
const trap = new Proxy({}, { get() { throw new Error('FALLO A1: la ruta neutral leyó state'); } });
const savedGame = DCS.game.state;
DCS.game.state = trap;
try {
  const NEED = { bo1: 1, bo3: 2, bo5: 3 };
  const mods = { us: 1, them: -1, dp: 0.2, dayVarMul: 2, lvlShiftStat: 5 };
  [null, 6, 8, 10].forEach(prestige => {
    const b = M.mapBounds({ prestige });
    for (let i = 0; i < 40; i++) {
      [undefined, mods].forEach(md => {
        const ctx = { teamLevel: 50 + i, oppLevel: 70 - i, momentum: (i % 5) - 2, prestige, mods: md };
        const before = JSON.stringify(ctx);
        const r = M.simulateTeamMap(new Rng('N' + i, 0), ctx);
        assert.strictEqual(JSON.stringify(ctx), before, 'FALLO A2: ctx mutado (map)');
        assert.deepStrictEqual(Object.keys(r).sort(), ['pWin', 'win']);
        assert.ok(typeof r.win === 'boolean' && r.pWin >= b.lo && r.pWin <= b.hi, 'FALLO: pWin fuera de mapBounds');
        assert.deepStrictEqual(M.simulateTeamMap(new Rng('N' + i, 0), ctx), r, 'FALLO A2: no determinista');
      });
    }
    Object.keys(NEED).forEach(format => {
      let favWins = 0;
      const N = 200;
      for (let i = 0; i < N; i++) {
        const ctx = { teamLevel: 72, oppLevel: 60, format, prestige };
        const before = JSON.stringify(ctx);
        const r = M.simulateTeamSeries(new Rng('S' + format + i, 0), ctx);
        assert.strictEqual(JSON.stringify(ctx), before, 'FALLO A2: ctx mutado (series)');
        assert.deepStrictEqual(M.simulateTeamSeries(new Rng('S' + format + i, 0), ctx), r, 'FALLO A2: no determinista');
        assert.strictEqual(r.maps.length, r.mapsWon + r.mapsLost);
        assert.strictEqual(Math.max(r.mapsWon, r.mapsLost), NEED[format], 'FALLO: serie ' + format + ' sin cumplir need');
        assert.strictEqual(r.won, r.mapsWon > r.mapsLost);
        if (r.won) favWins++;
      }
      assert.ok(favWins > N / 2, 'FALLO: el favorito no gana >50% en ' + format + ' (' + favWins + ')');
    });
  });
  /* bo2: siempre 2 mapas; empate → null */
  let draws = 0;
  for (let i = 0; i < 100; i++) {
    const r = M.simulateTeamSeries(new Rng('D' + i, 0), { teamLevel: 60, oppLevel: 60, format: 'bo2', prestige: null });
    assert.strictEqual(r.maps.length, 2);
    if (r.mapsWon === 1) { draws++; assert.strictEqual(r.won, null, 'FALLO: bo2 empate debe ser null'); }
    else assert.strictEqual(r.won, r.mapsWon === 2);
  }
  assert.ok(draws > 0, 'bo2 sin empates en 100 semillas');
} finally { DCS.game.state = savedGame; }

console.log('OK: engine (carrera idéntica a la referencia ' + hash.slice(0, 12) + ')');
