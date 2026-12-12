'use strict';
/* CAL-01: validación del circuito sobre dist/index.html. `node tools/calendar-test.js`.
   Catálogo (validateTemplates), real/ficticio, planes de planSeason sin
   protagonista (validatePlan) en 6 semillas x 5 años x tiers 1/2/3 de las 6
   regiones, cierre de ranking sin doble conteo, puestos de rkSimPlacements,
   eventPayout y barrido de accessRoute. exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, W = E.world, D = DCS.data, TR = E.tournaments;
const T = D.TOURNAMENT_TEMPLATES;
const REGIONS = ['weu', 'eeu', 'cn', 'sea', 'na', 'sa'];

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const clone = o => JSON.parse(JSON.stringify(o));

/* A1 catálogo real válido; plantillas corrompidas rechazadas */
const v = TR.validateTemplates();
ok(v.ok, 'catálogo real inválido: ' + v.errors.join('; '));
function rejects(mut, why) {
  const bad = clone(T);
  mut(bad);
  const r = TR.validateTemplates(bad);
  ok(!r.ok && r.errors.some(e => why.test(e)), 'no rechaza ' + why + ' (' + r.errors.join('; ') + ')');
}
rejects(b => { b.ti.cut = 32; }, /^ti: corte 32 > field/);
rejects(b => { b.dreamleague.cut = 4; }, /^dreamleague: cut 4 no es 2\^playoff/);
rejects(b => { b.t3_open.format = 'bo7'; }, /^t3_open: format inválido bo7/);
rejects(b => { b.t2_intl.playoffFormat = 'bo4'; }, /^t2_intl: playoffFormat inválido/);
rejects(b => { b.t3_league.split = 'nope'; }, /^t3_league: split inexistente nope/);
rejects(b => { b.t2_qual.level = 'major'; }, /^t2_qual: level inválido/);
rejects(b => { b.t3_online.groupSeries = 99; }, /^t3_online: groupSeries inválido/);
rejects(b => { b.t3_open.qualSlots = 16; }, /^t3_open: qualSlots 16/);
rejects(b => { b.esl_one.id = 'ti'; }, /^ti: id duplicado/);
rejects(b => { delete b.t1_major.real; }, /^t1_major: sin campo real/);
rejects(b => { b.t1_elite.real = true; }, /^t1_elite: real sin series/);
rejects(b => { b.esl_one.real = false; }, /^esl_one: ficticio con series/);
rejects(b => { b.ti_qual.realOf = 't2_intl'; }, /^ti_qual: real sin series ni realOf válido/);
rejects(b => { b.ti_qual.real = false; }, /^ti_qual: ficticio con series\/realOf ti/);
ok(TR.validateTemplates([T.ti, T.ti]).errors.some(e => /id duplicado/.test(e)), 'array con ids repetidos aceptado');

/* A4 real / ficticio */
/* ti_qual: real por decisión del usuario (realOf: 'ti', sin series → no cambia el ranking) */
const REAL = ['pgl_wallachia', 'blast_slam', 'dreamleague', 'esl_one', 'epl_masters', 'ti', 'ti_qual'];
ok(!T.ti_qual.series && T.ti_qual.realOf === 'ti', 'ti_qual: debe ser real sin series propia');
Object.keys(T).forEach(id => ok(D.isRealEvent(T[id]) === REAL.includes(id), id + ': isRealEvent incorrecto'));
(D.COMPETITIONS || []).forEach(c => ok(D.isRealEvent(T[c.templateId]), 'competición ' + c.id + ' no es real'));
ok(D.isRealEvent(null) === false, 'isRealEvent(null)');

/* A2 validatePlan: casos negativos sobre un plan válido */
const P = [
  { tpl: 't2_league', gid: 't2_league', role: 'main', access: null },
  { tpl: 't3_open', gid: 't2_intl', role: 'open' },
  { tpl: 't2_qual', gid: 't2_intl', role: 'closed' },
  { tpl: 't2_intl', gid: 't2_intl', role: 'main', access: 'open' },
  { tpl: 'ti_qual', gid: 'ti', role: 'closed' },
  { tpl: 'ti', gid: 'ti', role: 'main', access: 'closed' }
];
ok(TR.validatePlan(P).ok, 'plan de referencia inválido: ' + TR.validatePlan(P).errors.join('; '));
function planRejects(mut, why) {
  const p = clone(P);
  mut(p);
  const r = TR.validatePlan(p);
  ok(!r.ok && r.errors.some(e => why.test(e)), 'plan: no rechaza ' + why + ' (' + r.errors.join('; ') + ')');
}
planRejects(p => p.push(clone(p[0])), /gid\+role duplicado/);
planRejects(p => p.splice(4, 1), /acceso closed sin clasificatoria closed/);
planRejects(p => p.splice(1, 1), /acceso open sin clasificatoria open/);
planRejects(p => p.splice(3, 1), /clasificatoria sin main posterior/);
planRejects(p => { const q = p.splice(4, 1)[0]; p.push(q); }, /clasificatoria sin main posterior/);
planRejects(p => p.push({ tpl: 'ti', gid: 'ti2', role: 'main', access: 'invite' }), /dos mains de la serie ti|más de un TI/);
planRejects(p => p.push({ tpl: 'pgl_wallachia', gid: 'a', role: 'main' }, { tpl: 'pgl_wallachia', gid: 'b', role: 'main' }), /dos mains de la serie pgl_wallachia/);
planRejects(p => p.push({ tpl: 'no_existe', gid: 'x', role: 'main' }), /plantilla inexistente/);
planRejects(p => { const q = p[1]; p[1] = p[2]; p[2] = q; }, /open después de la closed/);

/* A5 eventPayout = pool·split y reputación del cálculo de closeTournament */
const s0 = DCS.store.newState({ seed: 'CAL-PAY', name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
Object.keys(T).forEach(id => {
  const tpl = T[id];
  [s0.year, s0.year + 3].forEach(y => {
    const pool = D.prizePoolFor(s0, tpl, y);
    let sum = 0, prevRep = Infinity;
    for (let p = 1; p <= tpl.field + 1; p++) {
      const pay = D.eventPayout(s0, tpl, y, p);
      ok(pay.pool === pool && pay.split === D.prizeSplitFor(tpl, p), id + ' p' + p + ': pool/split distintos');
      ok(pay.teamPrize === Math.round(pool * D.prizeSplitFor(tpl, p)), id + ' p' + p + ': teamPrize != pool·split');
      ok(pay.rep === D.reputationFor(tpl, p, tpl.field), id + ' p' + p + ': rep distinta de reputationFor');
      ok(pay.rep <= prevRep, id + ': la reputación sube al empeorar el puesto (p' + p + ')');
      prevRep = pay.rep;
      if (p <= tpl.field) sum += pay.teamPrize;
    }
    ok(sum <= pool, id + ' ' + y + ': reparte ' + sum + ' de ' + pool);
    ok(D.eventPayout(s0, tpl, y, 1, 12345).pool === 12345, id + ': ignora el bote fijado');
  });
});

/* A6 barrido de accessRoute con rng fijo */
const ROUTE = { invite: '', closed: 'closed', open: 'open,closed' };
const GATED = Object.keys(T).filter(id => T[id].gated);
let sweeps = 0;
s0.world.teams.slice(0, 35).forEach(base => {
  [1, 2, 3].forEach(tier => [0, 18, 40, 55, 70, 85, 99].forEach(rep => [30, 50, 62, 78, 95].forEach(q => {
    const team = Object.assign({}, base, { tier, reputation: rep, quality: q });
    const rng = new DCS.rng.Rng('CAL-AR|' + base.id + '|' + tier + '|' + rep + '|' + q, 0);
    GATED.forEach(id => {
      const r = TR.accessRoute(s0, rng, team, T[id]);
      sweeps++;
      if (!r) return;
      ok(!(tier === 3 && T[id].level === 'ti'), 'Tier 3 recibe The International');
      ok(!(tier === 3 && r.route.includes('ti_qual')), 'Tier 3 recibe ti_qual');
      const want = T[id].level === 'ti' && r.access === 'closed' ? 'ti_qual' : ROUTE[r.access];
      ok(r.route.join(',') === want, id + ' t' + tier + ': acceso ' + r.access + ' con ruta ' + r.route.join(','));
    });
  })));
});

/* A3 planes y cierre de temporada sin protagonista */
const SEEDS = ['CAL-1', 'CAL-2', 'CAL-3', 'CAL-4', 'CAL-5', 'CAL-6'];
const YEARS = 5;
let plans = 0, entries = 0, closes = 0, sims = 0, maxWeek = 0;
const perRegion = {};
SEEDS.forEach((seed, si) => {
  const s = DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: REGIONS[si], role: 'mid', archetype: 'mechanical' });
  s.player = null;
  DCS.runtime.bind(s);
  const prng = new DCS.rng.Rng('CAL-PLAN|' + seed, 0);
  for (let y = 0; y < YEARS; y++) {
    const teams = s.world.teams.filter(t => t && t.region);
    if (si === 0 && y === 0) teams.forEach(t => { const k = t.region; perRegion[k] = perRegion[k] || { t1: 0, t2: 0, t3: 0 }; perRegion[k]['t' + t.tier]++; });
    REGIONS.forEach(reg => [1, 2, 3].forEach(tier => {
      const team = teams.find(t => t.region === reg && t.tier === tier) ||
        Object.assign({}, teams.find(t => t.region === reg), { tier });
      const plan = TR.planSeason(s, prng, team);
      const r = TR.validatePlan(plan);
      ok(r.ok, seed + ' año ' + s.year + ' ' + reg + ' t' + tier + ': ' + r.errors.join('; '));
      ok(plan.length > 0, seed + ' ' + reg + ' t' + tier + ': plan vacío');
      /* CAL-02: todas las etapas con semanas; cada clasificatoria acaba antes de su evento */
      ok(plan.every(e => e.week >= 1 && e.weeks >= 1), seed + ' ' + reg + ' t' + tier + ': etapa sin semanas');
      plan.forEach(e => {
        if (e.role === 'main') return;
        const m = plan.find(x => x.gid === e.gid && x.role === 'main');
        ok(e.week + e.weeks <= m.week, seed + ' ' + reg + ' t' + tier + ': la clasificatoria ' + e.tpl + ' no acaba antes de ' + m.tpl);
      });
      maxWeek = Math.max(maxWeek, ...plan.map(e => e.week + e.weeks - 1));
      if (tier === 3) ok(!plan.some(e => e.tpl === 'ti' || e.tpl === 'ti_qual'), 'Tier 3 con TI en el plan');
      plans++; entries += plan.length;
    }));
    /* puestos únicos 1..n, n <= field, en todas las ediciones del cierre */
    const eds = [];
    Object.keys(T).forEach(id => { if (T[id].regional) REGIONS.forEach(r => eds.push([T[id], r])); });
    (D.COMPETITIONS || []).forEach(c => eds.push([T[c.templateId], null]));
    eds.forEach(([tpl, reg]) => {
      const pl = W.rankSimPlacements(s, tpl, reg, W.rankKey(tpl, s.year, s.year, reg), null);
      ok(pl.length <= tpl.field, tpl.id + ': ' + pl.length + ' > field');
      ok(new Set(pl.map(x => x.teamId)).size === pl.length, tpl.id + ': equipos repetidos');
      pl.forEach((x, i) => ok(x.p === i + 1, tpl.id + ': puestos no contiguos'));
      sims++;
    });
    /* cada edición puntúa una sola vez */
    W.ensureRanking(s.world, s.year);
    const before = new Set(Object.keys(s.world.rkLedger));
    const awarded = W.rankSeasonClose(s);
    ok(awarded > 0, seed + ' año ' + s.year + ': el cierre no puntúa');
    const added = Object.keys(s.world.rkLedger).filter(k => !before.has(k));
    ok(added.length === eds.length && new Set(added).size === added.length, seed + ': ' + added.length + ' ediciones puntuadas, esperadas ' + eds.length);
    const snap = JSON.stringify(s.world.teams.map(t => t && t.rk && t.rk.y[s.year]));
    ok(W.rankSeasonClose(s) === 0 && JSON.stringify(s.world.teams.map(t => t && t.rk && t.rk.y[s.year])) === snap, seed + ': segunda puntuación de la misma temporada');
    closes++;
    W.evolveWorld(s, new DCS.rng.Rng('CAL-EVO|' + seed + '|' + y, 0), []);
    s.year++;
  }
});

/* CAL-02 calendario semanal: solapes y semanas fuera de temporada se rechazan */
{
  ok(maxWeek <= TR.SEASON_WEEKS, 'una etapa acaba en la semana ' + maxWeek + ' > ' + TR.SEASON_WEEKS);
  const s = DCS.store.newState({ seed: 'CAL-WK', name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  s.player = null; DCS.runtime.bind(s);
  const base = TR.planSeason(s, new DCS.rng.Rng('CAL-WK', 0), s.world.teams.find(t => t.tier === 1));
  ok(TR.validatePlan(base).ok && base.length >= 3, 'plan semanal de referencia inválido');
  const overl = clone(base); overl[2].week = overl[1].week;
  ok(TR.validatePlan(overl).errors.some(e => /se solapa/.test(e)), 'no detecta el solapamiento');
  const late = clone(base); late[late.length - 1].week = TR.SEASON_WEEKS;
  ok(TR.validatePlan(late).errors.some(e => /fuera de la temporada/.test(e)), 'no detecta semanas fuera de la temporada');
  ok(JSON.stringify(TR.scheduleSeason(clone(base))) === JSON.stringify(base), 'scheduleSeason no es determinista');
  /* pantalla de temporada: el calendario muestra las semanas (ES/EN) */
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    const w = DCS.i18n.t('calendar.weeks', { a: 1, b: 2 });
    ok(w && !/calendar\./.test(w), 'falta calendar.weeks en ' + lang);
  });
  DCS.i18n.setLang('es', { render: false });
}

/* CAL-04 premios y reputación de los equipos IA (con tope, una vez por año, nunca el club del protagonista) */
let econTeams = 0, econPrize = 0;
{
  const s = DCS.store.newState({ seed: 'CAL-ECON', name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  DCS.runtime.bind(s); DCS.game.state = s;
  const mine = s.world.teams.find(t => t.tier === 3 && t.region === 'weu');
  W.joinTeam(s, mine, { years: 2, salary: 1000, signedYear: s.year });
  W.ensureRanking(s.world, s.year);
  W.rankSeasonClose(s);
  ok(!mine.econ, 'el club del protagonista cobra también en la economía IA (doble cobro)');
  const paid = s.world.teams.filter(t => t.econ && t.econ.y === s.year);
  ok(paid.length >= s.world.teams.length - 1 && paid.some(t => t.econ.prize > 0), 'los equipos IA no reciben premios');
  econTeams = paid.length; econPrize = paid.reduce((a, t) => a + t.econ.prize, 0);
  const champ = paid.slice().sort((a, b) => b.econ.prize - a.econ.prize)[0];
  const r0 = champ.resources, p0 = champ.reputation;
  const e = W.econApply(champ, s.year);
  ok(e && e.applied && e.dRes >= 0 && e.dRes <= W.ECON.resCap + 0.05 && e.dRep >= 0 && e.dRep <= W.ECON.repCap + 0.05, 'econApply fuera de tope ' + JSON.stringify(e));
  ok(champ.resources >= r0 && champ.reputation >= p0 && champ.resources - r0 <= W.ECON.resCap + 1 && champ.reputation - p0 <= W.ECON.repCap + 1, 'el campeón no mejora o pasa del tope');
  const r1 = champ.resources, p1 = champ.reputation;
  ok(W.econApply(champ, s.year) === null && champ.resources === r1 && champ.reputation === p1, 'econApply se aplica dos veces el mismo año');
  /* un equipo sin resultados no gana nada */
  const idle = { id: 'x', tier: 3, resources: 40, reputation: 20, econ: { y: s.year, prize: 0, rep: 0, n: 0 } };
  W.econApply(idle, s.year);
  ok(idle.resources === 40 && idle.reputation === 20, 'sin premios ni puestos, la economía IA cambia');
}

/* CAL-03 circuito por tier configurable desde datos */
const vc = TR.validateCircuit();
ok(vc.ok, 'circuito real inválido: ' + vc.errors.join('; '));
function circRejects(mut, why) {
  const c = clone(D.CIRCUIT); mut(c);
  const r = TR.validateCircuit(c);
  ok(!r.ok && r.errors.some(e => e.indexOf(why) >= 0), 'circuito: no detecta «' + why + '» → ' + r.errors.join('; '));
}
circRejects(c => c[2].push({ id: 'nope' }), 'inexistente');
circRejects(c => c[1].push({ id: 't2_qual' }), 'clasificatoria');
circRejects(c => c[1].push({ id: 't1_league' }), 'repetido');
circRejects(c => c[3].push({ id: 'ti', gated: true }), 'International');
circRejects(c => (c[2][1].chance = 1.5), 'chance');
circRejects(c => (c[3] = []), 'sin etapas');
{
  const s = DCS.store.newState({ seed: 'CAL-CIRC', name: 'T', nick: 't', nationality: 'España', region: 'weu', role: 'mid', archetype: 'mechanical' });
  s.player = null; DCS.runtime.bind(s);
  const saved = D.CIRCUIT;
  D.CIRCUIT = { 1: [{ id: 't1_league' }, { id: 'esl_one', gated: true }], 2: [{ id: 't2_league' }], 3: [{ id: 't3_online' }] };
  const t1 = s.world.teams.find(t => t.tier === 1), t3 = s.world.teams.find(t => t.tier === 3);
  const p1 = TR.planSeason(s, new DCS.rng.Rng('CAL-CIRC', 0), t1), p3 = TR.planSeason(s, new DCS.rng.Rng('CAL-CIRC', 0), t3);
  D.CIRCUIT = saved;
  ok(p1[0].tpl === 't1_league' && p1.filter(e => e.role === 'main').map(e => e.tpl).join() === 't1_league,esl_one' && TR.validatePlan(p1).ok, 'planSeason no obedece al circuito configurado (T1)');
  ok(p3.length === 1 && p3[0].tpl === 't3_online', 'planSeason no obedece al circuito configurado (T3)');
}

console.log('Equipos por región (t1/t2/t3): ' + REGIONS.map(r => r + ' ' + ((perRegion[r] && [perRegion[r].t1, perRegion[r].t2, perRegion[r].t3].join('/')) || '0')).join(', '));
console.log('OK: catálogo válido (' + Object.keys(T).length + ' plantillas, ' + REAL.length + ' reales), ' + plans + ' planes (' + entries + ' etapas) válidos, ' +
  closes + ' cierres sin doble conteo, ' + sims + ' cuadros IA, ' + sweeps + ' rutas de acceso, circuito configurable validado (6 corrupciones detectadas, circuito propio aplicado), calendario semanal sin solapes (última semana usada ' + maxWeek + '/' + TR.SEASON_WEEKS + '), economía IA: ' + econTeams + ' clubes cobran ' + econPrize + ' $ en una temporada');
