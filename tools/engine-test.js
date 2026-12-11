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
/* Referencia regenerada en CORE-05 (12 dic 2026): el mapa por fases consume
   más tiradas por mapa. La de CORE-02 era 6033273d8225…; esta fija la nueva. */
const CAREER_REF = '7183c72eede4c7d1162751c4dce1a0405c9df36f5154cfeebbbfede866f70686';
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
        assert.deepStrictEqual(Object.keys(r).sort(), ['pWin', 'phases', 'win']);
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

/* ---------- CORE-02 inc. 2: lineupStrength (núcleo puro) + teamStrength (adaptador) ---------- */
const W = DCS.engine.world;
assert.strictEqual(typeof W.lineupStrength, 'function', 'FALLO: falta world.lineupStrength');
/* referencia: cuerpo previo de teamStrength, escrito aparte */
function refStrength(state, team, includePlayer) {
  let sum = 0, n = 0;
  for (const m of team.roster) {
    if (m.isPlayer) {
      if (includePlayer === false) continue;
      const role = DCS.data.ROLES[state.player.role];
      sum += DCS.engine.player.effectiveLevel(state.player, team) * (1 + (role.impact - 0.22));
      n++;
    } else { sum += m.rating; n++; }
  }
  const avg = n ? sum / n : team.quality;
  const v = avg + (team.synergy - 55) * 0.10 + (team.resources - 50) * 0.03;
  return v < 5 ? 5 : (v > 99 ? 99 : v);
}
const roles = ['carry', 'mid', 'offlane', 'pos4', 'pos5'].filter(r => DCS.data.ROLES[r]);
let worldTeams = [];
['W1', 'W2', 'W3', 'W4'].forEach((sd, i) => {
  const st = S.newState({ seed: 'LS-' + sd, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: roles[i % roles.length], archetype: 'smart' });
  st.world.teams.forEach(t => {
    [undefined, true, false].forEach(ip => assert.strictEqual(W.teamStrength(st, t, ip), refStrength(st, t, ip), 'FALLO A2: teamStrength difiere (' + t.id + ')'));
    /* A5: con jugador inyectado en el roster */
    const tp = JSON.parse(JSON.stringify(t));
    tp.roster.push({ id: 'you', isPlayer: true, role: st.player.role, rating: st.player.overall });
    const role = DCS.data.ROLES[st.player.role];
    const levels = tp.roster.map(m => m.isPlayer ? DCS.engine.player.effectiveLevel(st.player, tp) * (1 + (role.impact - 0.22)) : m.rating);
    const ctx = { synergy: tp.synergy, resources: tp.resources, quality: tp.quality };
    [undefined, true].forEach(ip => {
      assert.strictEqual(W.teamStrength(st, tp, ip), refStrength(st, tp, ip), 'FALLO A2: con jugador');
      assert.strictEqual(W.teamStrength(st, tp, ip), W.lineupStrength(levels, ctx), 'FALLO A5: adaptador con jugador');
    });
    const noPlayer = { world: st.world }; /* sin state.player: false no debe leerlo */
    assert.strictEqual(W.teamStrength(noPlayer, tp, false), W.lineupStrength(t.roster.map(m => m.rating), ctx), 'FALLO A5: includePlayer false');
    /* roster vacío → quality */
    const te = Object.assign({}, t, { roster: [] });
    [undefined, true, false].forEach(ip => assert.strictEqual(W.teamStrength(st, te, ip), refStrength(st, te, ip), 'FALLO A2: roster vacío'));
  });
  worldTeams = worldTeams.concat(st.world.teams.filter(t => t.roster.length && !t.roster.some(m => m.isPlayer)));
});
assert.ok(worldTeams.length >= 2, 'mundo sin equipos');
/* negativos: vacío → quality con clamp; extremos → [5,99] */
assert.strictEqual(W.lineupStrength([], { quality: 70, synergy: 55, resources: 50 }), 70);
assert.strictEqual(W.lineupStrength([], { quality: 200, synergy: 55, resources: 50 }), 99);
assert.strictEqual(W.lineupStrength([60, 60], { quality: 0, synergy: 1e6, resources: 1e6 }), 99);
assert.strictEqual(W.lineupStrength([60, 60], { quality: 0, synergy: -1e6, resources: -1e6 }), 5);
/* A1/A4: núcleo puro bajo la trampa de state; dos equipos sin protagonista → serie neutral */
DCS.game.state = trap;
try {
  for (let i = 0; i + 1 < Math.min(worldTeams.length, 20); i += 2) {
    const [a, b] = [worldTeams[i], worldTeams[i + 1]];
    const lv = t => W.lineupStrength(t.roster.map(m => m.rating), { synergy: t.synergy, resources: t.resources, quality: t.quality });
    const ctx = { teamLevel: lv(a), oppLevel: lv(b), format: 'bo3' };
    const r = M.simulateTeamSeries(new Rng('LS' + i, 0), ctx);
    assert.deepStrictEqual(M.simulateTeamSeries(new Rng('LS' + i, 0), ctx), r, 'FALLO A4: no determinista');
    assert.strictEqual(Math.max(r.mapsWon, r.mapsLost), 2, 'FALLO A4: bo3 sin cumplir need');
  }
} finally { DCS.game.state = savedGame; }

/* CORE-02 (3/n): statLineFor, rate y newcomerPenaltyOf con entradas explícitas */
{
  const st = S.newState({ seed: 'SL-1', name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'aggressive' });
  const p = st.player;
  // el adaptador statLine(state) == statLineFor(perfil del protagonista) lo cubre CAREER_REF (las líneas entran en la huella)
  const acc = DCS.engine.stats.blank(p.role);
  acc.maps = 30; acc.wins = 17; acc.losses = 13;
  const rctx = { role: 'carry', tournaments: [{ placement: 2, field: 'regional', prestige: 6 }], oppLevel: 60, tier: 2 };
  DCS.game.state = trap;
  try {
    // NPC sin arquetipo: línea completa, determinista, sin state
    const npc = { role: 'pos5', cons: 55 };
    const l1 = M.statLineFor(npc, new Rng('NPC', 0), 62, true, { teamLevel: 60 });
    assert.deepStrictEqual(M.statLineFor(npc, new Rng('NPC', 0), 62, true, { teamLevel: 60 }), l1, 'statLineFor no determinista');
    assert.ok(Object.keys(l1).length > 3 && Object.values(l1).every(Number.isFinite), 'statLineFor incompleta');
    // el arquetipo cambia la dispersión: agresivo != neutro con la misma semilla
    const prof = { role: p.role, archetype: p.archetype, cons: p.attrs.cons };
    assert.notDeepStrictEqual(M.statLineFor(prof, new Rng('PL', 0), 70, false, null),
      M.statLineFor({ role: p.role, cons: p.attrs.cons }, new Rng('PL', 0), 70, false, null), 'arquetipo ignorado');
    // rate sin state: con rng explícito determinista; con null sin ruido ni tiradas
    const r1 = DCS.engine.performance.rate(null, acc, Object.assign({ rng: new Rng('RT', 0) }, rctx));
    assert.strictEqual(DCS.engine.performance.rate(null, acc, Object.assign({ rng: new Rng('RT', 0) }, rctx)), r1, 'rate no determinista');
    const quiet = Object.assign({ rng: null }, rctx);
    assert.strictEqual(DCS.engine.performance.rate(null, acc, quiet), DCS.engine.performance.rate(null, acc, quiet));
    assert.ok(r1 >= 5 && r1 <= 99);
    assert.strictEqual(W.newcomerPenaltyOf({ teamChanges: 2, attrs: { team: 40, adapt: 40 } }), 6 + 3.2 - 2);
  } finally { DCS.game.state = savedGame; }
  // rate de carrera (sin ctx.rng) sigue usando el runtime global; su equivalencia la fijan baseline/progression
  DCS.runtime.bind(st);
  const rc = DCS.engine.performance.rate(st, acc, rctx);
  assert.ok(rc >= 5 && rc <= 99);
}

console.log('OK: engine (carrera idéntica a la referencia ' + hash.slice(0, 12) + ')');
