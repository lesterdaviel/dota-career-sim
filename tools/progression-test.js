'use strict';
/* Progresión de carrera sobre el artefacto real (dist/index.html vía
   load-dist.js). `node tools/progression-test.js`. Determinista.

   MUESTRAS (no se mezclan entre sí ni con baseline-test, que usa 20
   carreras AUDIT-i todas weu/mid/mechanical):
   - inicial: 360 carreras PROG-0..359 (HERO-01: 120 era ruido junto a la cota), región/rol/arquetipo rotando; el
     jugador acepta siempre la oferta de mayor salario y nunca espera en el
     mercado de agentes libres (un jugador real puede esperar).
   - mitad / élite: 20 carreras PROG-0..19 con firma forzada en un Tier 2 /
     Tier 1 el primer año (mide la retención, no la llegada).
   Denominadores: % de carreras sobre n carreras; «sin equipo» sobre el
   total de temporadas de la muestra. Temporada sin equipo = ninguna etapa
   con mapas (lo que el juego llama «Sin equipo»), no history.teamId vacío.

   FALLA (exit 1):
   1. Invariantes: history estable tras guardar/cargar dos veces; todos los
      equipos con tierHistory (tras jugar y tras migrar); cargar no reescribe
      tierHistory; TEAM_SNAPSHOT fechado con fuente; toda temporada con mapas
      registra su teamId (FIX-03: el debut contaba como «sin equipo»).
   2. GUARDS: cotas de regresión con margen sobre la medición actual, no
      objetivos de diseño (justificación junto a GUARDS).
   SOLO INFORMA: TARGETS de diseño aún no cumplidos; su recalibración es
   DCS-18 y no se ajusta aquí. Cifras actuales en README («Progresión»). */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine;
const REGIONS = ['weu', 'eeu', 'cn', 'sea', 'na', 'sa'];
const ROLES = ['carry', 'mid', 'offlane', 'pos4', 'pos5'];
const ARCHS = ['mechanical', 'smart', 'aggressive', 'consistent', 'leader'];

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }

function newCareer(i) {
  return DCS.store.newState({ seed: 'PROG-' + i, name: 'T', nick: 't', nationality: 'España',
    region: REGIONS[i % 6], role: ROLES[i % 5], archetype: ARCHS[i % 5] });
}

/* Firma forzada con la función real del mercado (acceptOffer). buildOffer
   no está exportado: se construye una oferta mínima con los campos que lee
   acceptOffer. ponytail: salario fijo por tier, no el de salaryFor. */
function forceSign(s, tier) {
  const teams = s.world.teams;
  const team = teams.find(t => t.tier === tier && t.region === s.player.region) || teams.find(t => t.tier === tier);
  if (!team) return false;
  const ok = E.market.acceptOffer(s, { id: 'force-' + tier, teamId: team.id, teamName: team.name, region: team.region,
    tier: team.tier, role: s.player.role, years: 2, salary: tier === 1 ? 120000 : 40000, expectation: team.expectation });
  s.offers = [];
  return ok !== false;
}

function play(s) {
  DCS.game.state = s; let g = 0;
  while (!s.finished && g++ < 4000) {
    if (s.pending) {
      const t = s.pending.type;
      if (t === 'event') E.season.resolvePendingEvent(s, 0);
      else if (t === 'wealth') E.finance.resolveSpecial(s, false);
      else if (t === 'tournament') { E.season.playLive(s, true); s.pending = null; if (s.season.liveTour && s.season.liveTour.done) E.season.continueCompetition(s); }
      else { s.pending = null; s.career.lastRetirementPrompt = s.year; }
      continue;
    }
    const o = E.season.advance(s);
    if (o && o.blocked && o.reason === 'offers' && s.offers.length) { E.market.acceptOffer(s, s.offers.slice().sort((a, b) => b.salary - a.salary)[0]); s.offers = []; }
  }
  if (!s.finished) E.retirement.retire(s, 'audit');
  return s;
}

function tierHistories(s) { return JSON.stringify(s.world.teams.map(t => [t.id, t.tierHistory])); }
function allHaveTierHistory(s) { return s.world.teams.every(t => t && t.tierHistory && typeof t.tierHistory === 'object'); }
function histKey(s) { return JSON.stringify(s.history.map(h => [h.tier, h.teamName, h.teamId])); }

function checkInvariants(s, label) {
  if (!allHaveTierHistory(s)) fail(label + ': equipo sin tierHistory tras jugar');
  const before = histKey(s), len = s.history.length, th = tierHistories(s);
  DCS.store.setSilent(false); DCS.store.save(s); DCS.store.setSilent(true);
  const l1 = DCS.store.load();
  if (!l1) fail(label + ': load() devolvió null');
  localStorage.setItem(DCS.store.KEY, JSON.stringify(l1));
  const l2 = DCS.store.load();
  [l1, l2].forEach((l, k) => {
    if (l.history.length !== len || histKey(l) !== before) fail(label + ': history cambia tras carga ' + (k + 1));
    if (tierHistories(l) !== th) fail(label + ': tierHistory reescrito al cargar ' + (k + 1));
  });
  const stripped = JSON.parse(JSON.stringify(l2));
  stripped.world.teams.forEach(t => { if (t) delete t.tierHistory; });
  /* partida antigua: el año jugado tras firmar en pretemporada sin teamId */
  const h0 = stripped.history[0], last0 = h0 && (h0.stints || []).filter(x => x.acc && x.acc.maps > 0).pop();
  if (last0 && h0.teamId === last0.teamId) h0.teamId = null;
  localStorage.setItem(DCS.store.KEY, JSON.stringify(stripped));
  const l3 = DCS.store.load();
  if (!l3 || !allHaveTierHistory(l3)) fail(label + ': migrate no crea tierHistory');
  if (histKey(l3) !== before) fail(label + ': migrate no recupera el teamId de un año jugado');
  localStorage.removeItem(DCS.store.KEY);
}

function played(h) { return (h.stints || []).some(x => x.acc && x.acc.maps > 0); }
function row(s) {
  const h = s.history || [], c = s.career || {};
  const firstT1 = h.findIndex(x => x.tier === 1);
  return {
    t2: h.some(x => x.tier === 2 || x.tier === 1), t1: firstT1 >= 0,
    yearsToT1: firstT1 >= 0 ? firstT1 + 1 : null,
    seasons: h.length, idle: h.filter(x => !played(x)).length,
    orphan: h.filter(x => played(x) && !x.teamId).length,
    titles: Array.isArray(c.titles) ? c.titles.length : (c.titles || 0), ti: c.tiWon || 0
  };
}

function q(v, p) { v = v.slice().sort((a, b) => a - b); return v.length ? v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)] : null; }
function pct(n, d) { return d ? Math.round(n * 1000 / d) / 10 : 0; }
/* IC 95 % de Wilson: cuánto ruido tiene un % con n observaciones */
function wilson(k, n) {
  if (!n) return [0, 0];
  const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.round((c - m) / d * 1000) / 10, Math.round((c + m) / d * 1000) / 10];
}
function rate(k, n) { return { k, n, pct: pct(k, n), ic95: wilson(k, n) }; }
function spread(v) { return { p10: q(v, 0.1), med: q(v, 0.5), p90: q(v, 0.9), max: v.length ? Math.max.apply(null, v) : null }; }
function summary(rows) {
  const n = rows.length, seasons = rows.reduce((a, r) => a + r.seasons, 0), idle = rows.reduce((a, r) => a + r.idle, 0);
  return {
    n, t2: rate(rows.filter(r => r.t2).length, n), t1: rate(rows.filter(r => r.t1).length, n),
    yearsT1: spread(rows.filter(r => r.t1).map(r => r.yearsToT1)), seasons: spread(rows.map(r => r.seasons)),
    idle: rate(idle, seasons), titles: spread(rows.map(r => r.titles)),
    noTitles: rate(rows.filter(r => !r.titles).length, n),
    ti: rate(rows.filter(r => r.ti > 0).length, n), tiMax: Math.max.apply(null, rows.map(r => r.ti)),
    orphan: rows.reduce((a, r) => a + r.orphan, 0)
  };
}

const snap = DCS.data.TEAM_SNAPSHOT;
if (!snap || snap.asOf !== '2026-11-23' || !Array.isArray(snap.sources) || snap.sources.length < 1) fail("TEAM_SNAPSHOT debe tener asOf '2026-11-23' y al menos una fuente");

const initial = [];
for (let i = 0; i < 360; i++) {
  const s = newCareer(i);
  if (!allHaveTierHistory(s) || !s.world.teams.every(t => t.tierHistory[s.year] === t.tier)) fail('PROG-' + i + ': tierHistory inicial incompleto');
  play(s);
  checkInvariants(s, 'PROG-' + i);
  initial.push(row(s));
}

function forced(tier) {
  const rows = [];
  for (let i = 0; i < 20; i++) {
    const s = newCareer(i);
    if (!forceSign(s, tier)) fail('no se pudo firmar con un Tier ' + tier + ' (PROG-' + i + ')');
    play(s);
    checkInvariants(s, 'T' + tier + '-PROG-' + i);
    rows.push(row(s));
  }
  return summary(rows);
}

const ini = summary(initial), mid = forced(2), eli = forced(1);
console.log(JSON.stringify({ inicial: ini, mitad: mid, elite: eli }, null, 2));

[['inicial', ini], ['mitad', mid], ['élite', eli]].forEach(([l, m]) => {
  if (m.orphan) fail(l + ': ' + m.orphan + ' temporadas con mapas registradas sin teamId');
});

/* GUARDS (fallan): cotas de regresión sobre semillas fijas, por fuera del
   IC 95 % de la medición actual, para que solo salten con un cambio real
   del motor y no por ruido de muestra.
   - T1 inicial ≥ 4 %: por debajo Tier 1 es inalcanzable en la práctica
     (medido 10/120, IC 4,6-14,7). HERO-01 (12 dic 2026): la tasa real ya
     rondaba la cota (CORE-05 6,5 %, HERO-01 5,3 % en 720 carreras, diferencia
     ~1 error típico), así que con n=120 saltaba por ruido: n=360 y suelo 4 %.
     ≤ 25 %: techo de diseño, no se regala.
   - T2 inicial ≥ 42 %: el escalón intermedio debe ser lo normal. PERSONA-01
     (12 dic 2026, decisión del usuario): bajado de 45 %; con n=360 (±5 puntos)
     todas las variantes medidas caían entre 42 y 46 %, así que la cota de 45
     saltaba por ruido de muestra y no por regresión del motor.
   - Sin equipo < 35 % de temporadas: más es una carrera de banquillo
     (medido 673/2640 = 25,5 %, IC 23,9-27,2; incluye los años finales de
     un jugador que nunca acepta retirarse: las 360 duran 22 temporadas).
   - Mitad: T2 ≥ 90 %; élite: T1 ≥ 80 % (firmar en un tier es jugarlo). */
const GUARDS = [
  ['T1 inicial ≥ 4 %', ini.t1.pct >= 4], ['T1 inicial ≤ 25 %', ini.t1.pct <= 25],
  ['T2 inicial ≥ 42 %', ini.t2.pct >= 42], ['sin equipo inicial < 35 % de temporadas', ini.idle.pct < 35],
  ['mitad T2 ≥ 90 %', mid.t2.pct >= 90], ['élite T1 ≥ 80 %', eli.t1.pct >= 80]
];
GUARDS.forEach(([label, ok]) => console.log('guarda   ' + (ok ? 'PASS' : 'FAIL') + '  ' + label));
const broken = GUARDS.filter(g => !g[1]).map(g => g[0]);
if (broken.length) fail('umbrales de guarda incumplidos: ' + broken.join('; '));

/* TARGETS: objetivos de diseño, solo informan (recalibración en DCS-18). */
[['T1 inicial 10-25 %', ini.t1.pct >= 10 && ini.t1.pct <= 25],
 ['carreras sin títulos < 50 %', ini.noTitles.pct < 50],
 ['TI ganado en ≥ 2 carreras de la muestra inicial', ini.ti.k >= 2]
].forEach(([label, ok]) => console.log('objetivo ' + (ok ? 'dentro' : 'FUERA (DCS-18)') + '  ' + label));

console.log('OK: progresión — inicial n=' + ini.n + ' T2 ' + ini.t2.pct + '% / T1 ' + ini.t1.k + '/' + ini.n + ' (' + ini.t1.pct +
  '%), sin equipo ' + ini.idle.k + '/' + ini.idle.n + ' temp. (' + ini.idle.pct + '%), mitad T2 ' + mid.t2.pct + '% / T1 ' + mid.t1.pct +
  '%, élite T1 ' + eli.t1.pct + '%; invariantes y guardas en verde');
