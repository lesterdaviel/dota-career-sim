'use strict';
/* PERSONA-01: perfiles de personalidad sobre dist/index.html.
   `node tools/persona-test.js`. P1 perfiles válidos y deterministas (jugador,
   plantillas y agentes libres) · P2 migración idempotente · P3 impacto con
   tope (química, fichajes, entrenamiento, progresión NPC, moral) · P4 los
   eventos de vestuario solo salen con contexto, cambian algo y dejan memoria
   · P5 memoria acotada · P6 carreras de varias temporadas íntegras · P7 i18n
   ES/EN y pantallas Equipo/Perfil. exit 1 al fallar. */
const mem = {};
global.localStorage = { setItem: (k, v) => (mem[k] = String(v)), getItem: k => (k in mem ? mem[k] : null), removeItem: k => delete mem[k] };
require('./load-dist.js')();
DCS.store.setSilent(true);
const E = DCS.engine, P = E.persona, W = E.world, D = DCS.data;

function fail(msg) { console.error('FALLO: ' + msg); process.exit(1); }
function ok(c, msg) { if (!c) fail(msg); }
const newCareer = (seed, region, role) => DCS.store.newState({ seed, name: 'T', nick: 't', nationality: 'España', region: region || 'weu', role: role || 'mid', archetype: 'leader' });
const everyone = s => s.world.teams.flatMap(t => t.roster.filter(m => !m.isPlayer)).concat(s.world.freeAgents || []);
const EV = id => D.EVENTS.find(e => e.id === id);
const PERSONA_EVENTS = ['persona_clash', 'persona_confidence', 'persona_support', 'persona_lead_defeat', 'persona_newcomer', 'persona_pressure'];
const MEM_KEYS = ['clash_mediated', 'clash_failed', 'clash_confronted', 'clash_escalated', 'clash_ignored', 'support', 'lead_defeat', 'arrival_good', 'arrival_bad', 'pressure_backed', 'pressure_calmed'];

function checkProfiles(s, label) {
  ok(P.valid(s.player && s.player.persona), label + ': protagonista sin perfil válido');
  everyone(s).forEach(m => ok(P.valid(m.persona), label + ': NPC ' + m.id + ' sin perfil válido'));
  const B = s.career.bonds || {};
  ok(Object.keys(B).length <= P.BONDS_MAX, label + ': memoria sin acotar');
  Object.values(B).forEach(b => ok(b.trust >= -5 && b.trust <= 5 && b.log.length <= P.BOND_LOG && b.log.every(e => MEM_KEYS.includes(e.k)), label + ': vínculo inválido ' + JSON.stringify(b)));
}

/* P1 perfiles válidos, variados y deterministas */
const a = newCareer('PER-1'), a2 = newCareer('PER-1');
checkProfiles(a, 'P1');
ok(JSON.stringify(a.player.persona) === JSON.stringify(a2.player.persona), 'P1: perfil del jugador no determinista');
ok(JSON.stringify(everyone(a).map(m => m.persona)) === JSON.stringify(everyone(a2).map(m => m.persona)), 'P1: perfiles NPC no deterministas');
P.KEYS.forEach(k => {
  const v = everyone(a).map(m => m.persona[k]), mu = v.reduce((x, y) => x + y, 0) / v.length;
  const sd = Math.sqrt(v.reduce((x, y) => x + (y - mu) * (y - mu), 0) / v.length);
  ok(sd > 8 && mu > 40 && mu < 62, 'P1: ' + k + ' sin variedad (media ' + mu.toFixed(1) + ', sd ' + sd.toFixed(1) + ')');
});
ok(JSON.stringify(P.generate('x', null)) === JSON.stringify(P.generate('x', null)) && JSON.stringify(P.generate('x')) !== JSON.stringify(P.generate('y')), 'P1: generate no es estable por id');

/* P2 migración: guardado sin perfiles ni memoria → mismos perfiles, idempotente */
{
  const s = newCareer('PER-MIG');
  const want = JSON.stringify({ p: s.player.persona, n: everyone(s).map(m => m.persona) });
  delete s.player.persona; everyone(s).forEach(m => delete m.persona); delete s.career.bonds;
  const old = JSON.parse(JSON.stringify(s));
  DCS.store.migrate(old);
  checkProfiles(old, 'P2');
  ok(JSON.stringify({ p: old.player.persona, n: everyone(old).map(m => m.persona) }) === want, 'P2: la migración cambia los perfiles');
  const again = JSON.parse(JSON.stringify(old)); DCS.store.migrate(again);
  ok(JSON.stringify(again.world) === JSON.stringify(old.world) && JSON.stringify(again.player.persona) === JSON.stringify(old.player.persona), 'P2: migración no idempotente');
}

/* P3 impacto con tope (extremos construidos) */
{
  const all = v => { const o = {}; P.KEYS.forEach(k => (o[k] = v)); return o; };
  const s = newCareer('PER-LIM'); s.player = null;
  const team = s.world.teams[0];
  const bad = all(50); bad.ambition = 95; bad.discipline = 5; bad.competitiveness = 95; bad.communication = 5; bad.leadership = 5;
  team.roster.forEach(m => (m.persona = Object.assign({}, bad)));
  ok(P.harmonyDelta(s, team) === -P.LIMITS.harmony, 'P3: plantilla conflictiva no toca el suelo (' + P.harmonyDelta(s, team) + ')');
  team.roster.forEach(m => (m.persona = all(95)));
  ok(P.harmonyDelta(s, team) === P.LIMITS.harmony, 'P3: plantilla ideal no toca el techo');
  const LIM = P.LIMITS;
  ok(LIM.harmony <= 3 && LIM.signing[0] >= -2 && LIM.signing[1] <= 1 && LIM.train <= 0.05 && LIM.npcGrowth <= 0.4 && LIM.moraleLoss <= 0.15, 'P3: topes por encima de lo permitido ' + JSON.stringify(LIM));
  s.world.teams.forEach(t => { const d = P.harmonyDelta(s, t); ok(Math.abs(d) <= LIM.harmony, 'P3: química fuera de tope'); });
  ok(P.signingDelta({ id: 'a', persona: all(5) }) === LIM.signing[0] && P.signingDelta({ id: 'b', persona: all(95) }) === LIM.signing[1] && P.signingDelta({ id: 'd', persona: all(50) }) === 0, 'P3: integración de fichajes fuera de tope o no neutra en 50');
  ok(Math.abs(P.trainMod({ persona: all(95) }) - LIM.train) < 1e-9 && Math.abs(P.trainMod({ persona: all(5) }) + LIM.train) < 1e-9, 'P3: entrenamiento fuera de tope');
  ok(Math.abs(P.npcGrowth({ id: 'c', persona: all(95) }) - LIM.npcGrowth) < 1e-9, 'P3: progresión NPC fuera de tope');
  const lo = P.moraleLossMul({ persona: all(95) }), hi = P.moraleLossMul({ persona: all(5) });
  ok(Math.abs(lo - 0.85) < 1e-9 && Math.abs(hi - 1.15) < 1e-9, 'P3: moral fuera de ×0,85-1,15');
  /* motor competitivo: la química de un año (±3 como máximo) = ±0,3 de fuerza de alineación */
  const L = [70, 70, 70, 70, 70];
  const d = W.lineupStrength(L, { synergy: 58, resources: 50, quality: 70 }) - W.lineupStrength(L, { synergy: 52, resources: 50, quality: 70 });
  ok(d <= 0.6 + 1e-9, 'P3: la química de un año mueve la fuerza ' + d.toFixed(2));
}

/* P4 eventos: solo con contexto, cambian algo, dejan memoria */
const ctxFor = (s, sig, rating) => {
  const c = E.events.buildContext(s, new DCS.rng.Rng('PER-ctx', 0), s.season);
  Object.assign(c.sig, sig || {});
  if (rating != null) c.lastRating = rating;
  return c;
};
{
  const s = newCareer('PER-EV');
  DCS.game.state = s; DCS.runtime.bind(s);
  const team = s.world.teams.find(t => t.tier === 3 && t.region === 'weu');
  W.joinTeam(s, team, { years: 2, salary: 1000, signedYear: s.year });
  const mates = team.roster.filter(m => !m.isPlayer);
  const all = v => { const o = {}; P.KEYS.forEach(k => (o[k] = v)); return o; };
  mates.forEach(m => (m.persona = all(50)));
  s.player.persona = all(50);
  const calm = { streak: 3, streakKind: 'W', recentWins: 6, recentLosses: 0, winRate: 1, earlyExit: false };
  const lose = { streak: 3, streakKind: 'L', recentWins: 1, recentLosses: 5, winRate: 0.17, earlyExit: true };
  /* perfiles neutros: nada de vestuario sale, gane o pierda (salvo confianza, que mira solo al jugador) */
  PERSONA_EVENTS.forEach(id => ok(!EV(id).when(ctxFor(s, calm, 70)), 'P4: ' + id + ' sale sin contexto'));
  ['persona_clash', 'persona_support', 'persona_lead_defeat', 'persona_newcomer', 'persona_pressure'].forEach(id =>
    ok(!EV(id).when(ctxFor(s, lose, 40)), 'P4: ' + id + ' sale sin perfil que lo justifique'));
  ok(!EV('internal_conflict').when(ctxFor(s, calm, 70)) || team.synergy < 55, 'P4: conflicto interno sin contexto');
  /* bronca: compañero conflictivo + mala racha */
  const hot = mates[0];
  hot.persona = Object.assign(all(50), { ambition: 90, discipline: 20 });
  ok(!EV('persona_clash').when(ctxFor(s, calm, 70)), 'P4: bronca sin mala racha');
  let c = ctxFor(s, lose, 45);
  ok(EV('persona_clash').when(c), 'P4: bronca no sale con contexto');
  const syn0 = team.synergy, built = EV('persona_clash').build(c);
  ok(built.options.length === 3 && built.vars.who === hot.nick && team.synergy === syn0, 'P4: la bronca aplica efectos antes de decidir o elige mal');
  built.options.forEach((o, i) => {
    const before = JSON.stringify([team.synergy, s.player.morale, s.player.reputation, (s.career.bonds[hot.id] || {}).trust]);
    const out = o.apply(ctxFor(s, lose, 45));
    ok(out && out.key && out.key.indexOf('events.persona_clash.out.') === 0, 'P4: opción ' + i + ' sin resultado traducible');
    ok(JSON.stringify([team.synergy, s.player.morale, s.player.reputation, (s.career.bonds[hot.id] || {}).trust]) !== before, 'P4: opción ' + i + ' no cambia nada');
  });
  ok(s.career.bonds[hot.id].log.length === 3 && P.remembers(s, hot, 'clash'), 'P4: la bronca no queda en la memoria');
  /* decisión pendiente que se resuelve cuando el compañero ya no encaja (o se fue): no rompe */
  const savedP = hot.persona; hot.persona = all(50);
  const late = EV('persona_clash').build(ctxFor(s, lose, 45));
  ok(late.options.length === 3 && late.options[2].apply(ctxFor(s, lose, 45)).key, 'P4: resolver tarde la bronca rompe');
  hot.persona = savedP;
  /* exigencia tras malos resultados: la memoria de bronca sube su peso */
  hot.persona.ambition = 90;
  c = ctxFor(s, lose, 45);
  ok(EV('persona_pressure').when(c) && EV('persona_pressure').weight(c) === 8, 'P4: la exigencia no recuerda la bronca previa');
  /* apoyo: compañero líder con confianza */
  const lead = mates[1]; lead.persona = Object.assign(all(50), { leadership: 85 });
  c = ctxFor(s, lose, 45);
  const m0 = s.player.morale; EV('persona_support').build(c);
  ok(s.player.morale > m0 && s.career.bonds[lead.id].trust === 1, 'P4: el apoyo no sube moral ni confianza');
  /* sin confianza no te sostiene */
  s.career.bonds[lead.id].trust = -3;
  ok(!EV('persona_support').when(ctxFor(s, lose, 45)), 'P4: te apoya alguien que no confía en ti');
  /* liderazgo propio en la derrota */
  s.player.persona.leadership = 80;
  ok(EV('persona_lead_defeat').when(ctxFor(s, lose, 45)) && !EV('persona_lead_defeat').when(ctxFor(s, calm, 70)), 'P4: liderazgo en la derrota sin contexto correcto');
  /* confianza: solo con baja resiliencia y mal año */
  s.player.persona.resilience = 30;
  ok(EV('persona_confidence').when(ctxFor(s, lose, 45)) && !EV('persona_confidence').when(ctxFor(s, lose, 70)), 'P4: pérdida de confianza sin contexto correcto');
  /* fichaje: solo si llegó este verano y con adaptación extrema; una sola vez */
  const nw = mates[2]; nw.persona = Object.assign(all(50), { adaptability: 90 });
  ok(!EV('persona_newcomer').when(ctxFor(s, calm, 70)), 'P4: fichaje sin traspaso registrado');
  s.world.transfers = (s.world.transfers || []).concat([{ year: s.year - 1, teamId: team.id, role: nw.role, out: null, in: nw.id, nick: nw.nick, reason: 'freeAgent', salary: 1000 }]);
  c = ctxFor(s, calm, 70);
  ok(EV('persona_newcomer').when(c), 'P4: el fichaje con contexto no sale');
  const s0 = team.synergy; EV('persona_newcomer').build(c);
  ok(team.synergy === Math.min(96, s0 + 3) && P.remembers(s, nw, 'arrival'), 'P4: fichaje que encaja sin efecto o sin memoria');
  ok(!EV('persona_newcomer').when(ctxFor(s, calm, 70)), 'P4: el mismo fichaje se repite');
}

/* P5 memoria acotada */
{
  const s = newCareer('PER-MEM');
  for (let i = 0; i < 40; i++) for (let j = 0; j < 9; j++) P.bond(s, { id: 'm' + i, nick: 'm' + i }, j % 2 ? 4 : -4, 'support');
  checkProfiles(s, 'P5');
  ok(Object.keys(s.career.bonds).length === P.BONDS_MAX, 'P5: no conserva los más recientes');
}

/* P6 carreras de varias temporadas: perfiles, plantillas y memoria íntegros */
function step(x) {
  if (x.pending) {
    const t = x.pending.type;
    if (t === 'event') E.season.resolvePendingEvent(x, 0);
    else if (t === 'wealth') E.finance.resolveSpecial(x, false);
    else if (t === 'tournament') { E.season.playLive(x, true); x.pending = null; if (x.season.liveTour && x.season.liveTour.done) E.season.continueCompetition(x); }
    else { x.pending = null; x.career.lastRetirementPrompt = x.year; }
    return;
  }
  const o = E.season.advance(x);
  if (o && o.blocked && o.reason === 'offers' && x.offers.length) { E.market.acceptOffer(x, x.offers.slice().sort((p, q) => q.salary - p.salary)[0]); x.offers = []; }
}
const fired = {};
['PER-C1', 'PER-C2', 'PER-C3'].forEach((seed, i) => {
  const s = newCareer(seed, ['weu', 'cn', 'sea'][i], ['mid', 'carry', 'pos5'][i]);
  DCS.game.state = s; DCS.runtime.bind(s);
  const y0 = s.year; let y = s.year, g = 0;
  while (s.year < y0 + 6 && !s.finished && g++ < 6000) {
    step(s);
    if (s.year !== y) {
      checkProfiles(s, seed + '@' + s.year);
      s.world.teams.forEach(t => ok(t.roster.length === 5 && new Set(t.roster.map(m => m.role)).size === 5 && t.synergy >= 10 && t.synergy <= 96, seed + ': plantilla inválida ' + t.id));
      y = s.year;
    }
  }
  (s.eventLog || []).forEach(e => { if (/^persona_/.test(e.key)) fired[e.key] = (fired[e.key] || 0) + 1; });
  ok(s.year >= y0 + 6 || s.finished, seed + ': la carrera no avanza');
});

/* P7 i18n ES/EN y pantallas */
{
  const keys = [];
  PERSONA_EVENTS.forEach(id => keys.push('events.' + id + '.title'));
  ['persona.title', 'persona.lockerTitle', 'persona.trust', 'persona.harmony', 'persona.noMemory'].forEach(k => keys.push(k));
  P.KEYS.forEach(k => keys.push('persona.k.' + k));
  MEM_KEYS.forEach(k => keys.push('persona.mem.' + k));
  ['mediateOk', 'mediateBad', 'confrontOk', 'confrontBad', 'ignore'].forEach(k => keys.push('events.persona_clash.out.' + k));
  const es = {};
  DCS.i18n.setLang('es', { render: false });
  keys.forEach(k => { es[k] = DCS.i18n.peek(k); ok(es[k], 'P7: falta ES ' + k); });
  DCS.i18n.setLang('en', { render: false });
  keys.forEach(k => { const v = DCS.i18n.peek(k); ok(v && (v !== es[k] || /^(events\.persona_newcomer)/.test(k)), 'P7: falta EN ' + k); });
  const s = newCareer('PER-UI');
  DCS.game.state = s; DCS.runtime.bind(s);
  const team = s.world.teams.find(t => t.tier === 3 && t.region === 'weu');
  W.joinTeam(s, team, { years: 2, salary: 1000, signedYear: s.year });
  P.bond(s, team.roster.find(m => !m.isPlayer), 2, 'support');
  ['es', 'en'].forEach(lang => {
    DCS.i18n.setLang(lang, { render: false });
    const th = DCS.ui.screens.team(s), ph = DCS.ui.screens.profile(s, 'attrs');
    ok(th.indexOf(DCS.i18n.t('persona.lockerTitle')) >= 0 && th.indexOf(DCS.i18n.t('persona.mem.support')) >= 0 && !/persona\./.test(th), 'P7: vestuario ' + lang + ' ausente o sin traducir');
    ok(ph.indexOf(DCS.i18n.t('persona.title')) >= 0 && ph.indexOf(DCS.i18n.t('persona.k.resilience')) >= 0 && !/persona\./.test(ph), 'P7: perfil ' + lang + ' sin personalidad');
  });
  DCS.i18n.setLang('es', { render: false });
}

console.log('OK: persona — 7 rasgos válidos y deterministas (jugador, plantillas, agentes libres), migración idempotente, impacto con tope ' + JSON.stringify(P.LIMITS) + ', eventos de vestuario solo con contexto y con memoria acotada, 3 carreras × 6 temporadas íntegras, ES/EN y pantallas. Eventos en carreras: ' + JSON.stringify(fired));
