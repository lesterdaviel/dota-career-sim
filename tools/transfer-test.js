'use strict';
/* WORLD-AI-01: mercado IA de las organizaciones NPC sobre dist/index.html.
   `node tools/transfer-test.js`. Contratos NPC válidos (validate vacío),
   cada movimiento registrado con motivo, salario dentro del techo y
   cláusula = contracts.buyout, integridad de plantillas + pool, regiones,
   tierHistory, protagonista intocable, decisión justificada (barato
   asequible > caro; mayor valor entre asequibles; región local primero),
   tryout sin candidatos, determinismo y migración idempotente. exit 1. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, W = E.world, D = DCS.data, K = E.contracts;
const ROLES = D.ROLE_LIST.slice().sort().join();
const REASONS = ['renewal', 'freeAgent', 'transfer', 'tryout', 'retire', 'release', 'paycut', 'dissolved'];

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const newCareer = (seed, region, role) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: region || 'weu', role: role || 'mid', archetype: 'mechanical' });

function check(s, label) {
  const where = {}, nicks = {};
  ok(s.world.teams.length === 35, label + ': equipos ' + s.world.teams.length);
  ok(new Set(s.world.teams.map(t => t.region)).size === 6, label + ': no hay 6 regiones');
  let seen = 0;
  s.world.teams.forEach(t => {
    ok(t.roster.length === 5 && t.roster.map(m => m.role).sort().join() === ROLES, label + ': plantilla inválida en ' + t.id);
    t.roster.forEach(m => {
      if (m.isPlayer) { seen++; ok(s.player && s.player.teamId === t.id, label + ': jugador fantasma'); return; }
      ok(!where[m.id], label + ': NPC ' + m.id + ' en dos sitios');
      ok(!nicks[m.nick], label + ': nick repetido ' + m.nick);
      where[m.id] = t.id; nicks[m.nick] = 1;
      const v = K.validate(m.contract, t, 0);
      ok(m.contract && v.length === 0 && typeof m.contract.signedYear === 'number', label + ': contrato inválido ' + m.id + ' en ' + t.id + ' ' + JSON.stringify(m.contract) + ' ' + v.join());
    });
  });
  ok(seen === (s.player && s.player.teamId ? 1 : 0), label + ': jugador en ' + seen + ' plantillas');
  (s.world.freeAgents || []).forEach(m => {
    ok(!where[m.id], label + ': ' + m.id + ' en plantilla y en el pool');
    ok(!nicks[m.nick], label + ': nick repetido en pool ' + m.nick);
    ok(!m.contract && m.age <= 33, label + ': agente libre con contrato o retirable ' + m.id);
    where[m.id] = 'pool'; nicks[m.nick] = 1;
  });
  ok((s.world.freeAgents || []).length <= 40 && (s.world.transfers || []).length <= 120, label + ': pool/registro sin acotar');
}

/* evolveWorld con verificación de los movimientos del año */
function evolve(s, rng) {
  const caps = {}, contracts = {}, y = s.year;
  s.world.teams.forEach(t => {
    caps[t.id] = K.budgetCap({ tier: t.tier, resources: t.resources }, 0);
    t.roster.forEach(m => { if (!m.isPlayer) contracts[m.id] = Object.assign({}, m.contract); });
  });
  const before = (s.world.transfers || []).length ? s.world.transfers[s.world.transfers.length - 1] : null;
  const nDiss = (s.world.dissolutions || []).length;
  W.evolveWorld(s, rng, []);
  const all = s.world.transfers;
  const moves = all.slice(before ? all.lastIndexOf(before) + 1 : 0);
  ok(moves.length > 0, y + ': ningún movimiento en el año');
  /* disolución: los 5 de la plantilla constan como dissolved (al pool) o retire */
  (s.world.dissolutions || []).slice(nDiss).forEach(d => {
    const out = moves.filter(e => e.teamId === d.id && (e.reason === 'dissolved' || e.reason === 'retire') && e.out);
    ok(out.length >= 5, y + ': la plantilla de ' + d.id + ' desaparece sin registro (' + out.length + ')');
  });
  moves.forEach(e => {
    if (e.reason === 'paycut') ok(e.from > e.salary && e.in,y + ': recorte mal registrado ' + JSON.stringify(e));
    ok(e.year === y && REASONS.indexOf(e.reason) >= 0 && D.ROLE_LIST.indexOf(e.role) >= 0, y + ': movimiento mal formado ' + JSON.stringify(e));
    ok(e.salary <= caps[e.teamId], y + ': salario sobre el techo ' + JSON.stringify(e) + ' techo ' + caps[e.teamId]);
    if (e.reason === 'transfer') {
      const c = Object.assign({}, contracts[e.in]);
      if (c.signedYear !== y) c.years--;
      ok(e.from && e.from !== e.teamId && e.buyout === K.buyout(c, y), y + ': cláusula incorrecta ' + JSON.stringify(e));
    }
  });
  s.year++;
  return moves;
}

/* 1. mundo sin protagonista: 8 temporadas × 2 semillas, determinista */
function worldRun(seed, years) {
  const s = newCareer(seed); s.player = null; s.season = null;
  DCS.runtime.bind(s);
  const y0 = s.year, count = {};
  check(s, seed + '@inicio');
  for (let k = 0; k < years; k++) {
    evolve(s, new DCS.rng.Rng(seed + '|world', s.year)).forEach(e => (count[e.reason] = (count[e.reason] || 0) + 1));
    check(s, seed + '@' + s.year);
  }
  const reborn = new Set((s.world.dissolutions || []).map(d => d.replacedBy));
  s.world.teams.forEach(t => { if (!reborn.has(t.id)) for (let y = y0; y <= s.year; y++) ok(typeof t.tierHistory[y] === 'number', seed + ': tierHistory sin ' + y + ' en ' + t.id); });
  const ids = new Set(s.world.teams.map(t => t.id).concat((s.world.dissolutions || []).map(d => d.id)));
  const cat = new Set((D.TEAMS || []).map(t => t.id));
  ids.forEach(id => ok(cat.has(id), seed + ': equipo fuera del catálogo ' + id));
  return { s, count };
}
const totals = {};
['XFER-A', 'XFER-B'].forEach(seed => {
  const a = worldRun(seed, 8), b = worldRun(seed, 8);
  ok(JSON.stringify(a.s.world.transfers) === JSON.stringify(b.s.world.transfers), seed + ': misma semilla, traspasos distintos');
  ok(JSON.stringify(a.s.world) === JSON.stringify(b.s.world), seed + ': misma semilla, mundo distinto');
  Object.keys(a.count).forEach(r => (totals[r] = (totals[r] || 0) + a.count[r]));
});
['renewal', 'freeAgent', 'tryout', 'retire', 'release', 'transfer', 'dissolved', 'paycut'].forEach(r => ok(totals[r] > 0, 'nunca hay «' + r + '»: ' + JSON.stringify(totals)));

/* 2. carrera con protagonista 5 temporadas: nunca pierde su asiento */
function step(a) {
  if (a.pending) {
    const t = a.pending.type;
    if (t === 'event') E.season.resolvePendingEvent(a, 0);
    else if (t === 'wealth') E.finance.resolveSpecial(a, false);
    else if (t === 'tournament') { E.season.playLive(a, true); a.pending = null; if (a.season.liveTour && a.season.liveTour.done) E.season.continueCompetition(a); }
    else { a.pending = null; a.career.lastRetirementPrompt = a.year; }
    return;
  }
  const o = E.season.advance(a);
  if (o && o.blocked && o.reason === 'offers' && a.offers.length) { E.market.acceptOffer(a, a.offers.slice().sort((x, y) => y.salary - x.salary)[0]); a.offers = []; }
}
['XCAR-1', 'XCAR-2'].forEach((seed, i) => {
  const a = newCareer(seed, i ? 'cn' : 'weu', i ? 'carry' : 'mid');
  DCS.game.state = a; DCS.runtime.bind(a);
  const y0 = a.year;
  let y = a.year, guard = 0;
  while (a.year < y0 + 5 && !a.finished && guard++ < 5000) {
    const team = a.player.teamId, expiring = a.player.contract && a.player.contract.years <= 1;
    step(a);
    if (a.year !== y) {
      check(a, seed + '@' + a.year);
      if (team && !expiring) ok(a.player.teamId === team && W.getTeam(a, team).roster.some(m => m.isPlayer), seed + ': el protagonista perdió su asiento');
      (a.world.transfers || []).filter(e => e.year === y).forEach(e => {
        const t = W.getTeam(a, e.teamId);
        ok(e.out !== 'you' && e.in !== 'you', seed + ': el mercado NPC movió al protagonista');
        if (e.reason === 'transfer') ok(!t || !t.hasPlayer || e.teamId !== a.player.teamId, seed + ': el club del protagonista fichó con cláusula');
      });
      y = a.year;
    }
  }
  ok(a.year >= y0 + 5 || a.finished, seed + ': la carrera no avanza');
});

/* 3. A5 decisión justificada + región local primero + tryout sin candidatos */
{
  const s = newCareer('XUNIT'); s.player = null; s.season = null;
  DCS.runtime.bind(s);
  s.world.freeAgents = []; s.world.transfers = [];
  const team = s.world.teams.filter(t => t.tier === 2).sort((a, b) => D.REGIONS[a.region].strength - D.REGIONS[b.region].strength)[0];
  team.resources = 3;
  const cap = K.budgetCap(team, 0), thr = 61 + (D.REGIONS[team.region].strength - 0.9) * 16 - 6;
  let r = 30; while (W.npcAsk({ rating: r + 1 }) <= cap) r++;            /* r = mejor rating asequible */
  team.quality = r - 4;                                                   /* r entra bajo el techo del proyecto (calidad + 8) */
  const npc = (id, rating, region) => ({ id, nick: 'x' + id, name: id, role: 'pos4', age: 28, rating, potential: rating, region, isPlayer: false });
  ok(r + 2 >= thr + 6, 'unitario: techo demasiado bajo para la prueba');
  const rng = new DCS.rng.Rng('XUNIT', 1);
  /* caro (mejor) vs barato (peor): gana el barato */
  s.world.freeAgents = [npc('fCaro', r + 6, team.region), npc('fBarato', r, team.region)];
  ok(W.npcAsk(s.world.freeAgents[0]) > cap, 'unitario: el caro no supera el techo');
  let got = W.recruitNpc(s, team, 'pos4', rng, { bought: {}, sold: {}, noTransfer: true });
  ok(got.id === 'fBarato' && got.contract.salary <= cap && K.validate(got.contract, team, 0).length === 0, 'A5: no ficha al asequible (' + got.id + ')');
  ok(s.world.freeAgents.length === 1 && s.world.freeAgents[0].id === 'fCaro', 'A5: pool incoherente');
  /* dos asequibles: gana el de mayor valor */
  s.world.freeAgents = [npc('fA', r - 2, team.region), npc('fB', r, team.region)];
  got = W.recruitNpc(s, team, 'pos4', rng, { bought: {}, sold: {}, noTransfer: true });
  ok(got.id === 'fB', 'A5: entre asequibles no gana el de mayor valor');
  /* región: local algo peor > extranjero mejor */
  const other = Object.keys(D.REGIONS).find(x => x !== team.region);
  s.world.freeAgents = [npc('fFuera', r, other), npc('fLocal', r - 1, team.region)];
  got = W.recruitNpc(s, team, 'pos4', rng, { bought: {}, sold: {}, noTransfer: true });
  ok(got.id === 'fLocal', 'A4: no prefiere la región local');
  /* sin candidatos: prueba/canterano con contrato válido */
  s.world.freeAgents = [];
  got = W.recruitNpc(s, team, 'pos4', rng, { bought: {}, sold: {}, noTransfer: true });
  const last = s.world.transfers[s.world.transfers.length - 1];
  ok(last.reason === 'tryout' && last.in === got.id && K.validate(got.contract, team, 0).length === 0, 'sin candidatos no hay tryout con contrato');
  /* sanity: un contrato inválido inyectado se detecta */
  ok(K.validate({ salary: cap + 500, years: 2, signedYear: 1 }, team, 0).indexOf('budget') >= 0, 'validate no detecta el salario sobre el techo');
  ok(K.validate({ salary: 1000, years: 4, signedYear: 1 }, team, 0).indexOf('years') >= 0, 'validate no detecta los años');
}

/* 3b. un Tier 1 atrae a una estrella libre asequible (sin techo de proyecto) */
{
  const s = newCareer('XSTAR'); s.player = null; s.season = null;
  DCS.runtime.bind(s);
  W.evolveWorld(s, new DCS.rng.Rng('XSTAR', s.year), []); s.year++;
  const team = s.world.teams.find(t => t.tier === 1 && !t.hasPlayer);
  team.reputation = 99; team.resources = 99;
  const cur = team.roster.find(m => m.role === 'offlane');
  cur.rating = 70; cur.contract = { salary: 20000, years: 3, signedYear: s.year - 1 };
  const star = { id: 'xStar', nick: 'xStar', name: 'xStar', role: 'offlane', age: 24, rating: 95, potential: 95, region: team.region, isPlayer: false };
  s.world.freeAgents.push(star);
  ok(W.npcAsk(star) <= K.budgetCap(team, 0), 'estrella: no es asequible para la prueba');
  const t1 = new Set(s.world.teams.filter(t => t.tier === 1).map(t => t.id));
  W.evolveWorld(s, new DCS.rng.Rng('XSTAR', s.year), []);
  /* fichada por un Tier 1: sigue allí, o ese club se disolvió en el mismo cierre
     (el alta puede haber salido ya del registro acotado a 120) */
  ok(s.world.teams.some(t => t1.has(t.id) && t.roster.some(m => m.id === 'xStar')) ||
    s.world.transfers.some(e => (e.in === 'xStar' && e.reason === 'freeAgent' || e.out === 'xStar' && e.reason === 'dissolved') && t1.has(e.teamId)),
    'un Tier 1 no ficha a la estrella libre asequible');
}

/* 4. club con protagonista: nadie le ficha a nadie con cláusula ni toca al jugador */
{
  const s = newCareer('XPROT');
  DCS.runtime.bind(s); DCS.game.state = s;
  const team = s.world.teams.find(t => t.tier === 3 && t.region === 'weu');
  W.joinTeam(s, team, { years: 3, salary: 1000, signedYear: s.year });
  for (let k = 0; k < 6; k++) {
    evolve(s, new DCS.rng.Rng('XPROT|w', s.year));
    check(s, 'XPROT@' + s.year);
    ok(team.roster.some(m => m.isPlayer && m.id === 'you') && team.hasPlayer, 'el club perdió al protagonista');
  }
  const bad = s.world.transfers.filter(e => e.reason === 'transfer' && (e.from === team.id || e.teamId === team.id));
  ok(bad.length === 0, 'fichaje con cláusula desde/hacia el club del protagonista');
  /* pantalla Mercado: la tarjeta del circuito muestra movimientos y agentes libres (ES/EN) */
  const shown = s.world.transfers.filter(e => e.reason !== 'renewal').slice(-1)[0];
  const topFa = s.world.freeAgents.slice().sort((a, b) => b.rating - a.rating)[0];
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    s.offers = [];
    const html = DCS.ui.screens.offers(s);
    ok(html.indexOf(DCS.i18n.t('market.worldTitle')) >= 0 && !/market\.(world|mv)/.test(html), 'pantalla ' + lang + ': tarjeta del circuito ausente o sin traducir');
    ok(shown && html.indexOf(shown.nick) >= 0, 'pantalla ' + lang + ': no muestra el último movimiento');
    ok(topFa && html.indexOf(topFa.nick) >= 0, 'pantalla ' + lang + ': no muestra al mejor agente libre');
  });
  DCS.i18n.setLang('es', { render: false });
}

/* 5. migración de un guardado antiguo (sin contratos ni pool) e idempotencia */
{
  const s = newCareer('XMIG');
  DCS.runtime.bind(s); DCS.game.state = s;
  s.world.teams.forEach(t => t.roster.forEach(m => delete m.contract));
  delete s.world.freeAgents; delete s.world.transfers;
  const old = JSON.parse(JSON.stringify(s));
  DCS.store.migrate(old);
  check(old, 'migrado');
  const again = JSON.parse(JSON.stringify(old)); DCS.store.migrate(again);
  ok(JSON.stringify(again.world) === JSON.stringify(old.world), 'la migración de contratos no es idempotente');
  const twin = JSON.parse(JSON.stringify(s)); DCS.store.migrate(twin);
  ok(JSON.stringify(twin.world) === JSON.stringify(old.world), 'la migración no es determinista');
}

console.log('OK: transfer — 2 mundos × 8 temporadas deterministas ' + JSON.stringify(totals) + ', contratos NPC válidos, salarios ≤ techo, cláusulas = contracts.buyout, plantillas+pool sin duplicados, 35 equipos/6 regiones, 2 carreras con protagonista intocable, decisión justificada (A5) y región local, tryout sin candidatos, migración idempotente.');
