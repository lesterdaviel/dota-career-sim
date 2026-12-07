'use strict';
/* CORE-03: torneos de la IA jugados (rkSimPlacements) sobre dist/index.html.
   `node tools/aisim-test.js`. Determinismo, integridad de puestos en todas
   las plantillas, resultados no fijos, independencia de state.player y del
   rng de carrera, ranking = puestos jugados, rendimiento. exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, W = E.world, D = DCS.data;
const T = D.TOURNAMENT_TEMPLATES;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const clone = o => JSON.parse(JSON.stringify(o));
const newCareer = seed => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });

/* todas las ediciones del cierre: [tpl, region|null, key] */
function editions(s) {
  const out = [];
  Object.keys(T).forEach(id => {
    const tpl = T[id];
    if (tpl && tpl.regional) D.REGION_LIST.forEach(r => out.push([tpl, r, W.rankKey(tpl, s.year, s.year, r)]));
  });
  (D.COMPETITIONS || []).forEach(c => { const tpl = T[c.templateId]; if (tpl) out.push([tpl, null, W.rankKey(tpl, s.year, s.year, null)]); });
  return out;
}
const sim = (s, e, pid) => W.rankSimPlacements(s, e[0], e[1], e[2], pid);
const lvl = t => W.lineupStrength(t.roster.filter(m => !m.isPlayer).map(m => m.rating), t);

const s = newCareer('AISIM-1');
const pid = s.player.teamId;
const eds = editions(s);
ok(eds.length > 10, 'pocas ediciones (' + eds.length + ')');

/* A1 determinismo */
const sc = clone(s), s2 = clone(s); s2.seed = 'AISIM-OTHER';
let differs = 0;
eds.forEach(e => {
  const a = JSON.stringify(sim(s, e, pid));
  ok(a === JSON.stringify(sim(s, e, pid)), 'no determinista ' + e[2]);
  ok(a === JSON.stringify(sim(sc, e, pid)), 'distinto sobre clon ' + e[2]);
  if (a !== JSON.stringify(sim(s2, e, pid))) differs++;
});
ok(differs > 0, 'otra semilla no cambia ningún torneo');

/* A2 integridad */
eds.forEach(e => {
  const [tpl, reg] = e, cap = Math.max(1, tpl.tier);
  const cands = s.world.teams.filter(t => t && t.id !== pid && (!reg || t.region === reg) &&
    (reg ? Math.abs(t.tier - tpl.tier) <= 1 : (t.tier <= cap || Math.abs(t.tier - tpl.tier) <= 1)));
  const pl = sim(s, e, pid), N = Math.min(tpl.field, cands.length), ids = new Set(cands.map(t => t.id));
  ok(pl.length === N, e[2] + ': N=' + pl.length + ' esperado ' + N);
  ok(new Set(pl.map(x => x.teamId)).size === N, e[2] + ': equipos repetidos');
  pl.forEach((x, i) => { ok(x.p === i + 1, e[2] + ': p no contiguo'); ok(ids.has(x.teamId) && x.teamId !== pid, e[2] + ': equipo fuera del campo'); });
  if (N > 1) ok(pl.final && pl.final.winner === pl[0].teamId && [pl.final.a, pl.final.b].includes(pl[1].teamId), e[2] + ': el campeón no ganó la final');
});

/* A3 resultados jugados: 250 semillas sobre un campo fijo */
const e3 = eds.filter(e => e[1] === null)[0] || eds[0];
const field3 = sim(s, e3, pid).map(x => W.getTeam(s, x.teamId));
const fav = field3.slice().sort((a, b) => lvl(b) - lvl(a))[0].id, weak = field3.slice().sort((a, b) => lvl(a) - lvl(b))[0].id;
let favWins = 0, others = 0, favSum = 0, weakSum = 0;
const RUNS = 250, s3 = clone(s);
for (let i = 0; i < RUNS; i++) {
  s3.seed = 'A3-' + i;
  const pl = sim(s3, e3, pid);
  if (pl[0].teamId === fav) favWins++; else others++;
  favSum += (pl.find(x => x.teamId === fav) || { p: pl.length }).p;
  weakSum += (pl.find(x => x.teamId === weak) || { p: pl.length }).p;
}
const favRate = favWins / RUNS;
ok(favRate >= 0.15 && favRate <= 0.85, 'favorito gana ' + (favRate * 100).toFixed(1) + '%');
ok(others > 0, 'sin campeones no favoritos');
ok(favSum / RUNS < weakSum / RUNS, 'favorito no mejora al más flojo en puesto medio');

/* A4 sin state.player y sin consumir el rng de carrera */
const s4 = clone(s); s4.player = null;
DCS.runtime.bind(s4);
const cur0 = s4.cursor, rc0 = DCS.runtime.get().cursor;
const t0 = Date.now();
const awarded = W.rankSeasonClose(s4);
const ms = Date.now() - t0;
ok(awarded > 0, 'cierre sin jugador no puntúa');
ok(s4.cursor === cur0 && DCS.runtime.get().cursor === rc0, 'cursor de carrera cambiado');
ok(DCS.runtime.get().float() === new DCS.rng.Rng(s4.seed, rc0).float(), 'siguiente tirada de carrera distinta');
ok(ms < 2000, 'cierre lento: ' + ms + ' ms');
const s4b = clone(s); s4b.player = null;
try { W.evolveWorld(s4b, new DCS.rng.Rng('evo', 0), []); } catch (err) { fail('evolveWorld sin jugador lanza: ' + err.message); }

/* A5 ranking = puestos jugados */
const s5 = clone(s); s5.player = null;
W.ensureRanking(s5.world, s5.year);
const y = s5.year, cfg = W.RANKING_CONFIG, before = {}, expect = {};
s5.world.teams.forEach(t => { before[t.id] = (t.rk.y[y] || 0); expect[t.id] = 0; });
const ledger0 = Object.keys(s5.world.rkLedger);
let champ = null;
eds.forEach(e => {
  const [tpl, reg, key] = e;
  if (ledger0.includes(key) || (reg && ledger0.some(k => k.indexOf((tpl.series || tpl.id) + '|') === 0 && k.endsWith('|' + y + '|' + reg)))) return;
  const pl = sim(s5, e, null), field = Math.max(tpl.field || 0, pl.length, 1);
  pl.forEach(x => {
    expect[x.teamId] += Math.round((tpl.prestige || 1) * cfg.scale * Math.pow((field - x.p + 1) / field, cfg.gamma) * (x.p === 1 ? 1 + cfg.championBonus : 1));
  });
  if (!reg && pl.length) champ /* el último: rk.last se recorta a recentN */ = { id: pl[0].teamId, n: tpl.label };
});
W.rankSeasonClose(s5);
s5.world.teams.forEach(t => ok((t.rk.y[y] || 0) - before[t.id] === expect[t.id], 'rk.y de ' + t.id + ' no cuadra con los puestos jugados'));
ok(champ, 'sin campeón internacional');
const ct = W.getTeam(s5, champ.id);
ok(ct.rk.titles.some(x => x.n === champ.n && x.y === y), 'campeón sin título');
ok(ct.rk.last.some(x => x.n === champ.n && x.pl === 1), 'campeón sin rk.last pl 1');
const y5 = JSON.stringify(s5.world.teams.map(t => t.rk.y[y]));
ok(W.rankSeasonClose(s5) === 0 && JSON.stringify(s5.world.teams.map(t => t.rk.y[y])) === y5, 'el ledger no impide puntuar dos veces');

/* Torneo del jugador: su equipo conserva el puesto ganado y el resto del
   campo sale de un cuadro jugado entre ellos (no del orden por fuerza). */
let liveDiffers = 0, liveRuns = 0;
for (let i = 0; i < 40; i++) {
  const sl = newCareer('LIVE-' + i);
  const reg = eds.find(e => e[1]);                       // una edición regional
  const tpl = reg[0];
  const pool = sl.world.teams.filter(t => t.region === reg[1]).slice(0, Math.min(tpl.field, 8));
  if (pool.length < 4) continue;
  const mine = pool[0], placement = 1 + (i % pool.length);
  const live = { year: sl.year, edition: sl.year, region: reg[1], field: { teams: pool.map(t => ({ id: t.id })) } };
  const key = W.rankKey(tpl, sl.year, sl.year, reg[1]);
  const others = pool.slice(1);
  const expected = W.playBracket(sl, tpl, W.rankOrder(sl, others, key), key);
  const cur = DCS.runtime.get && DCS.runtime.get() ? DCS.runtime.get().cursor : null;
  E.tournaments.awardLiveRanking(sl, live, mine, tpl, placement);
  ok(!DCS.runtime.get || !DCS.runtime.get() || DCS.runtime.get().cursor === cur, 'el torneo del jugador consume el rng de la carrera');
  const pl = id => { const t = W.getTeam(sl, id); return t.rk.last.length ? t.rk.last[t.rk.last.length - 1].pl : null; };
  ok(pl(mine.id) === placement, 'el jugador no conserva su puesto');
  const got = others.map(t => t.id).sort((a, b) => pl(a) - pl(b));
  ok(JSON.stringify(got) === JSON.stringify(expected), 'el resto del campo no sale del cuadro jugado');
  const seen = new Set(pool.map(t => pl(t.id)));
  ok(seen.size === pool.length && Math.min(...seen) === 1 && Math.max(...seen) === pool.length, 'puestos del torneo del jugador no contiguos');
  if (JSON.stringify(expected) !== JSON.stringify(W.rankOrder(sl, others, key).map(t => t.id))) liveDiffers++;
  liveRuns++;
}
ok(liveRuns >= 20 && liveDiffers > 0, 'el cuadro jugado nunca difiere del orden por fuerza (' + liveDiffers + '/' + liveRuns + ')');

console.log('OK: aisim torneo del jugador jugado (' + liveDiffers + '/' + liveRuns + ' distintos del orden por fuerza), ' + eds.length + ' ediciones, favorito campeón ' + (favRate * 100).toFixed(1) + '% (' + RUNS + ' semillas), puesto medio fav ' +
  (favSum / RUNS).toFixed(2) + ' vs flojo ' + (weakSum / RUNS).toFixed(2) + ', cierre ' + ms + ' ms');
